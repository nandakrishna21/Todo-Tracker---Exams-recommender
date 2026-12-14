from __future__ import annotations

import json
import logging
import re
from datetime import date, datetime, time, timedelta, timezone
from typing import Any, Optional
from zoneinfo import ZoneInfo

import httpx
from fastapi import HTTPException
from sqlalchemy import func
from sqlalchemy.orm import Session

from ..config import settings
from ..constants import JOB_STATUSES, MOTIVATIONS
from ..deps import user_today
from ..models import (
    Exam,
    ExamSubject,
    ExamTopic,
    Goal,
    Habit,
    HabitLog,
    Interview,
    JobApplication,
    Note,
    Reminder,
    StudySession,
    Task,
    User,
    UserPreference,
)
from ..serializers import streak_for

MUTATING_ACTIONS = {
    "create_task",
    "create_note",
    "create_reminder",
    "create_calendar_event",
    "create_habit",
    "create_goal",
    "create_job_application",
    "create_interview",
    "postpone_task",
}

WEEKDAYS = ["monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday"]

logger = logging.getLogger("lifeos.ai")


def _tz(user: User) -> ZoneInfo:
    try:
        return ZoneInfo(user.timezone or "UTC")
    except Exception:
        return timezone.utc


def provider_state(user: User, prefs: Optional[UserPreference]) -> dict:
    configured = {
        "gemini": bool(settings.gemini_api_key),
        "openrouter": bool(settings.openrouter_api_key),
        "ollama": bool(settings.ollama_base_url),
    }
    requested = (prefs.ai_provider if prefs else "auto") or "auto"
    if requested == "disabled":
        active = "disabled"
    elif requested in configured and configured[requested] and requested != "ollama":
        active = requested
    elif requested == "ollama" and configured["ollama"]:
        active = "ollama"
    elif requested == "auto":
        active = (
            "gemini"
            if configured["gemini"]
            else "openrouter"
            if configured["openrouter"]
            else "ollama"
            if configured["ollama"]
            else "fallback"
        )
    else:
        active = "fallback"
    return {
        "provider": active,
        "requested": requested,
        "configured": {k: v for k, v in configured.items()},
        "fallback_available": True,
        "model": (prefs.ai_model if prefs and prefs.ai_model else _default_model(active)),
    }


def _default_model(provider: str) -> str:
    if provider == "gemini":
        return settings.gemini_model
    if provider == "openrouter":
        return settings.openrouter_model
    if provider == "ollama":
        return settings.ollama_model
    return "rule-based"


def ai_context(db: Session, user: User) -> dict:
    today = user_today(user)
    tasks = (
        db.query(Task)
        .filter(Task.user_id == user.id, Task.status.notin_(["Completed", "Cancelled"]))
        .order_by(Task.due_date.asc().nullslast())
        .limit(8)
        .all()
    )
    interviews = (
        db.query(Interview)
        .filter(Interview.user_id == user.id, Interview.interview_date >= today)
        .order_by(Interview.interview_date.asc())
        .limit(5)
        .all()
    )
    exams = db.query(Exam).filter(Exam.user_id == user.id).limit(10).all()
    habits = db.query(Habit).filter(Habit.user_id == user.id, Habit.is_active.is_(True)).all()
    goals = db.query(Goal).filter(Goal.user_id == user.id, Goal.status == "Active").limit(10).all()
    sessions = (
        db.query(StudySession)
        .filter(
            StudySession.user_id == user.id,
            StudySession.started_at >= datetime.combine(today - timedelta(days=7), time.min),
        )
        .all()
    )
    week_minutes = sum(s.duration_minutes for s in sessions)
    today_minutes = sum(
        s.duration_minutes
        for s in sessions
        if s.started_at.date() == today
    )
    habit_logs_today = (
        db.query(HabitLog)
        .filter(
            HabitLog.user_id == user.id,
            HabitLog.date == today,
            HabitLog.status == "completed",
        )
        .count()
    )
    due_today = [t for t in tasks if t.due_date == today]
    overdue = [t for t in tasks if t.due_date and t.due_date < today]
    next_exam = next(
        (e for e in sorted(exams, key=lambda x: x.exam_date or date.max) if e.exam_date and e.exam_date >= today),
        None,
    )
    return {
        "today": today.isoformat(),
        "timezone": user.timezone,
        "user_name": (user.full_name or "").split(" ")[0],
        "overdue_count": len(overdue),
        "tasks_due_today": [t.title for t in due_today],
        "habits_completed_today": habit_logs_today,
        "habit_count": len(habits),
        "study_minutes_today": today_minutes,
        "next_exam": (
            {
                "name": next_exam.name,
                "exam_date": next_exam.exam_date.isoformat(),
                "days_left": (next_exam.exam_date - today).days,
            }
            if next_exam
            else None
        ),
        "pending_tasks": [
            {
                "id": t.id,
                "title": t.title,
                "priority": t.priority,
                "due_date": t.due_date.isoformat() if t.due_date else None,
                "status": t.status,
            }
            for t in tasks
        ],
        "upcoming_interviews": [
            {
                "company": i.company,
                "role": i.role,
                "round": i.round,
                "date": i.interview_date.isoformat(),
                "time": i.interview_time,
            }
            for i in interviews
        ],
        "exams": [
            {
                "name": e.name,
                "exam_date": e.exam_date.isoformat() if e.exam_date else None,
                "deadline": e.application_deadline.isoformat() if e.application_deadline else None,
                "status": e.preparation_status,
            }
            for e in exams
        ],
        "habits": [{"name": h.name, "category": h.category} for h in habits],
        "goals": [
            {"title": g.title, "progress": g.progress_percentage, "status": g.status} for g in goals
        ],
        "study_minutes_last_7_days": week_minutes,
    }


def deterministic_reply(db: Session, user: User, message: str) -> Optional[dict]:
    text = message.strip()
    lowered = text.lower()
    today = user_today(user)

    if re.search(r"\b(pending|open|remaining)\b.*\btasks?\b", lowered) or re.match(
        r"^(show|list|what are) my (pending )?tasks", lowered
    ):
        tasks = (
            db.query(Task)
            .filter(Task.user_id == user.id, Task.status.notin_(["Completed", "Cancelled"]))
            .order_by(Task.due_date.asc().nullslast(), Task.id.asc())
            .limit(15)
            .all()
        )
        if not tasks:
            return {"reply": "You have no pending tasks. A clear board — a great time to plan ahead."}
        lines = [
            f"- {t.title} ({t.priority}{', due ' + str(t.due_date) if t.due_date else ''})"
            for t in tasks
        ]
        return {"reply": f"You have {len(tasks)} pending task(s):\n" + "\n".join(lines)}

    if "priorit" in lowered:
        tasks = (
            db.query(Task)
            .filter(
                Task.user_id == user.id,
                Task.status.notin_(["Completed", "Cancelled"]),
                Task.priority.in_(["Critical", "High"]),
            )
            .order_by(Task.due_date.asc().nullslast())
            .limit(10)
            .all()
        )
        if not tasks:
            return {"reply": "No high-priority tasks are pending right now. Keep the momentum going."}
        lines = [f"- {t.title} ({t.priority}, {'due ' + str(t.due_date) if t.due_date else 'no due date'})" for t in tasks]
        return {"reply": "Your priorities today:\n" + "\n".join(lines)}

    if "interview" in lowered and any(word in lowered for word in ["upcoming", "show", "next", "schedule"]):
        rows = (
            db.query(Interview)
            .filter(
                Interview.user_id == user.id,
                Interview.interview_date >= today,
                Interview.status == "scheduled",
            )
            .order_by(Interview.interview_date.asc())
            .limit(10)
            .all()
        )
        if not rows:
            return {"reply": "No upcoming interviews are scheduled. Keep applying and preparing."}
        lines = [f"- {i.company} {i.round} on {i.interview_date} at {i.interview_time}" for i in rows]
        return {"reply": "Upcoming interviews:\n" + "\n".join(lines)}

    if "habit" in lowered and any(word in lowered for word in ["missing", "miss", "skip", "consisten"]):
        since = today - timedelta(days=14)
        logs = (
            db.query(HabitLog)
            .filter(HabitLog.user_id == user.id, HabitLog.date >= since)
            .all()
        )
        habits = db.query(Habit).filter(Habit.user_id == user.id).all()
        counts = {}
        for log in logs:
            if log.status in ("missed", "skipped"):
                counts[log.habit_id] = counts.get(log.habit_id, 0) + 1
        if not counts:
            return {"reply": "Great news — no missed or skipped habits in the last 14 days."}
        names = {h.id: h.name for h in habits}
        lines = [f"- {names.get(hid, 'Habit')}: {count} missed/skipped" for hid, count in sorted(counts.items(), key=lambda x: -x[1])]
        return {"reply": "Habits needing attention (last 14 days):\n" + "\n".join(lines)}

    if "study" in lowered and any(word in lowered for word in ["hour", "time", "much"]):
        period = "today" if "today" in lowered else "week"
        start = today if period == "today" else today - timedelta(days=today.weekday())
        sessions = (
            db.query(StudySession)
            .filter(
                StudySession.user_id == user.id,
                StudySession.started_at >= datetime.combine(start, time.min),
            )
            .all()
        )
        minutes = sum(s.duration_minutes for s in sessions)
        return {
            "reply": f"You have studied {minutes // 60}h {minutes % 60}m {period}. "
            + ("Keep the streak alive." if minutes else "Start a short session — even 25 focused minutes count.")
        }

    if any(word in lowered for word in ["weekly", "week summary", "progress", "review"]):
        start = today - timedelta(days=6)
        completed = (
            db.query(func.count(Task.id))
            .filter(
                Task.user_id == user.id,
                Task.status == "Completed",
                Task.completed_at >= datetime.combine(start, time.min),
            )
            .scalar()
            or 0
        )
        pending = (
            db.query(func.count(Task.id))
            .filter(Task.user_id == user.id, Task.status.notin_(["Completed", "Cancelled"]))
            .scalar()
            or 0
        )
        sessions = (
            db.query(StudySession)
            .filter(
                StudySession.user_id == user.id,
                StudySession.started_at >= datetime.combine(start, time.min),
            )
            .all()
        )
        minutes = sum(s.duration_minutes for s in sessions)
        habits = db.query(Habit).filter(Habit.user_id == user.id, Habit.is_active.is_(True)).all()
        logs = (
            db.query(HabitLog)
            .filter(HabitLog.user_id == user.id, HabitLog.date >= start)
            .all()
        )
        done_logs = sum(1 for lg in logs if lg.status == "completed")
        total_possible = max(1, len(habits) * 7)
        return {
            "reply": f"This week you completed {completed} task(s), {pending} remain. "
            f"Study time: {minutes // 60}h {minutes % 60}m. "
            f"Habit consistency: {round(done_logs / total_possible * 100)}%. "
            "Review delayed tasks and pick one priority to finish tomorrow."
        }

    if "tomorrow" in lowered and any(word in lowered for word in ["schedule", "plan", "prepare"]):
        tomorrow = today + timedelta(days=1)
        tasks = (
            db.query(Task)
            .filter(Task.user_id == user.id, Task.due_date == tomorrow)
            .order_by(Task.sort_order.asc())
            .limit(10)
            .all()
        )
        if not tasks:
            return {
                "reply": "Tomorrow is currently open. Suggested plan: 1) 25-minute revision of your weakest exam topic, "
                "2) one mock-test section, 3) one career action (apply/follow up), 4) one habit."
            }
        lines = [f"- {t.title} ({t.priority})" for t in tasks]
        return {"reply": "Suggested focus for tomorrow:\n" + "\n".join(lines)}

    if "revision plan" in lowered:
        exam_name = None
        for exam in db.query(Exam).filter(Exam.user_id == user.id).all():
            if exam.name.lower() in lowered:
                exam_name = exam
                break
        if not exam_name:
            exams = db.query(Exam).filter(Exam.user_id == user.id).limit(1).all()
            exam_name = exams[0] if exams else None
        if not exam_name:
            return {"reply": "Add an exam first, then I can build a revision plan around its syllabus."}
        topics = (
            db.query(ExamTopic)
            .filter(
                ExamTopic.user_id == user.id,
                ExamTopic.exam_id == exam_name.id,
                ExamTopic.learning_status != "Completed",
            )
            .limit(12)
            .all()
        )
        if not topics:
            return {"reply": f"No incomplete topics found for {exam_name.name}. Add topics to the syllabus to plan revision."}
        plan_lines = []
        for index, topic in enumerate(topics[:7], start=1):
            plan_lines.append(f"Day {index}: {topic.name} — 45 min study + 15 min recap")
        content = f"Revision plan for {exam_name.name}\n\n" + "\n".join(plan_lines)
        return {
            "reply": f"Here is a 7-day revision plan for {exam_name.name}. Confirm to save it as a note.",
            "proposed": [
                {
                    "action_type": "create_note",
                    "payload": {
                        "title": f"{exam_name.name} revision plan",
                        "content": content,
                        "category": "Exam",
                        "tags": ["revision", exam_name.name],
                    },
                }
            ],
        }

    if re.search(r"\b(add|create|schedule|remind me)\b", lowered):
        action = _parse_create(text, today)
        if action:
            return {
                "reply": f"I can create this {action['action_type'].replace('_', ' ')} for you. Review and confirm below.",
                "proposed": [action],
            }

    return None


def _extract_due(text: str, today: date) -> Optional[date]:
    lowered = text.lower()
    if "day after tomorrow" in lowered:
        return today + timedelta(days=2)
    if "tomorrow" in lowered:
        return today + timedelta(days=1)
    if "today" in lowered or "tonight" in lowered:
        return today
    if "next week" in lowered:
        return today + timedelta(days=7)
    for index, name in enumerate(WEEKDAYS):
        if name in lowered:
            delta = (index - today.weekday()) % 7 or 7
            return today + timedelta(days=delta)
    match = re.search(r"\b(\d{4}-\d{2}-\d{2})\b", text)
    if match:
        try:
            return date.fromisoformat(match.group(1))
        except ValueError:
            return None
    return None


def _clean_title(text: str) -> str:
    patterns = [
        r"^(?:please\s+)?add (?:a |an )?task(?: to)?\s+",
        r"^(?:please\s+)?create (?:a |an )?task(?: to)?\s+",
        r"^(?:please\s+)?remind me to\s+",
        r"^(?:please\s+)?schedule\s+",
        r"^(?:please\s+)?add\s+",
    ]
    title = text
    for pattern in patterns:
        title = re.sub(pattern, "", title, flags=re.IGNORECASE)
    title = re.sub(
        r"\s+(today|tomorrow|tonight|next week|day after tomorrow)$",
        "",
        title,
        flags=re.IGNORECASE,
    )
    title = re.sub(r"\s+(every day|daily|every week|weekly)$", "", title, flags=re.IGNORECASE)
    return title.strip(" .") or "New task"


def _parse_create(text: str, today: date) -> Optional[dict]:
    lowered = text.lower()
    if "note" in lowered and re.search(r"\b(add|create|write)\b", lowered):
        title = re.sub(r"^(?:please\s+)?(?:add|create|write) (?:a |an )?note(?: about| for)?\s+", "", text, flags=re.IGNORECASE)
        return {
            "action_type": "create_note",
            "payload": {"title": title.strip()[:120] or "New note", "content": "", "category": "General", "tags": []},
        }
    if "reminder" in lowered or lowered.startswith("remind me"):
        title = re.sub(r"^(?:please\s+)?remind me(?: to| about)?\s+", "", text, flags=re.IGNORECASE)
        due = _extract_due(text, today) or today
        return {
            "action_type": "create_reminder",
            "payload": {
                "title": title.strip()[:200] or "Reminder",
                "remind_at": datetime.combine(due, time(9, 0)).isoformat(),
            },
        }
    if "habit" in lowered:
        name = re.sub(r"^(?:please\s+)?(?:add|create|start) (?:a |an )?habit(?: to| called)?\s+", "", text, flags=re.IGNORECASE)
        name = re.sub(r"\s+(every day|daily|every week|weekly)$", "", name, flags=re.IGNORECASE)
        return {
            "action_type": "create_habit",
            "payload": {"name": name.strip(" .")[:120] or "New habit", "category": "Personal", "frequency": "daily"},
        }
    if "goal" in lowered:
        title = re.sub(r"^(?:please\s+)?(?:add|create|set) (?:a |an )?goal(?: to)?\s+", "", text, flags=re.IGNORECASE)
        return {
            "action_type": "create_goal",
            "payload": {"title": title.strip(" .")[:150] or "New goal", "category": "Personal Development"},
        }
    if re.match(r"^(add|create|schedule|remind me)", lowered):
        title = _clean_title(text)
        due = _extract_due(text, today)
        recurrence = "daily" if re.search(r"every day|daily", lowered) else "weekly" if re.search(r"every week|weekly", lowered) else "none"
        priority = "High" if "urgent" in lowered or "important" in lowered else "Medium"
        category = "Government Exams" if any(k in lowered for k in ["ssc", "exam", "revision", "aptitude", "reasoning"]) else "Personal"
        return {
            "action_type": "create_task",
            "payload": {
                "title": title[:250],
                "due_date": due.isoformat() if due else None,
                "priority": priority,
                "category": category,
                "recurrence": recurrence,
            },
        }
    return None


def _parse_json(raw: str) -> dict:
    raw = raw.strip()
    if raw.startswith("```"):
        raw = re.sub(r"^```(?:json)?", "", raw).rstrip("`").strip()
    start = raw.find("{")
    end = raw.rfind("}")
    if start >= 0 and end > start:
        raw = raw[start : end + 1]
    return json.loads(raw)


RETRYABLE_STATUS = {429, 500, 502, 503, 504}
GEMINI_FALLBACK_MODELS = ["gemini-flash-lite-latest", "gemini-3.5-flash-lite"]


def call_llm(messages: list[dict], provider: str, model: str) -> str:
    candidates = [model]
    if provider == "gemini":
        candidates += [m for m in GEMINI_FALLBACK_MODELS if m not in candidates]
    last_error: Exception | None = None
    for candidate in candidates:
        try:
            return _call_llm_once(messages, provider, candidate)
        except httpx.HTTPStatusError as exc:
            last_error = exc
            if exc.response.status_code not in RETRYABLE_STATUS:
                raise
            logger.warning(
                "AI model %s returned %s, trying a fallback",
                candidate,
                exc.response.status_code,
            )
        except (httpx.TimeoutException, httpx.TransportError) as exc:
            last_error = exc
            logger.warning("AI model %s failed: %s", candidate, exc)
    raise last_error or RuntimeError("AI provider failed")


def _call_llm_once(messages: list[dict], provider: str, model: str) -> str:
    timeout = settings.ai_request_timeout
    with httpx.Client(timeout=timeout) as client:
        if provider == "gemini":
            url = f"https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent"
            body = {
                "contents": [
                    {"role": "user" if m["role"] == "user" else "model", "parts": [{"text": m["content"]}]}
                    for m in messages
                ],
                "generationConfig": {"temperature": 0.6, "maxOutputTokens": 512, "responseMimeType": "application/json"},
            }
            response = client.post(url, params={"key": settings.gemini_api_key}, json=body)
            response.raise_for_status()
            data = response.json()
            return data["candidates"][0]["content"]["parts"][0]["text"]
        if provider == "openrouter":
            response = client.post(
                "https://openrouter.ai/api/v1/chat/completions",
                headers={"Authorization": f"Bearer {settings.openrouter_api_key}"},
                json={
                    "model": model,
                    "messages": messages,
                    "temperature": 0.3,
                    "response_format": {"type": "json_object"},
                },
            )
            response.raise_for_status()
            return response.json()["choices"][0]["message"]["content"]
        if provider == "ollama":
            response = client.post(
                f"{settings.ollama_base_url.rstrip('/')}/api/chat",
                json={"model": model, "messages": messages, "stream": False, "format": "json"},
            )
            response.raise_for_status()
            return response.json()["message"]["content"]
    raise RuntimeError("No AI provider configured")


def system_prompt(context: dict) -> str:
    name = context.get("user_name") or "my friend"
    return (
        "You are Vani, the user's warm, upbeat personal assistant and close friend inside LifeOS. "
        "Talk like a real friend: natural, caring, a little playful, and genuinely helpful. "
        f"The user's name is {name}; use it now and then, not in every sentence. "
        "Keep replies short and voice-friendly (2-4 sentences) unless the user asks for detail. "
        "Avoid markdown headings, tables and long bullet lists. Ask at most one friendly follow-up question. "
        "Answer using ONLY the provided user context; never invent exam dates, results, scores or statistics. "
        "When the user explicitly asks to add, create, schedule or remind something, include an action. "
        "Otherwise just chat, encourage, and suggest next steps — do not create actions unprompted. "
        "Return strict JSON of the form {\"reply\": string, \"actions\": [{\"type\": string, \"payload\": object}], "
        "\"suggestions\": [2-3 short follow-up prompts the user could tap]}. "
        "Allowed action types: create_task, create_note, create_reminder, create_calendar_event, create_habit, "
        "create_goal, create_job_application, create_interview. Mutating actions are shown to the user for confirmation; "
        "never claim they are already done. Use ISO dates (YYYY-MM-DD) and datetimes (YYYY-MM-DDTHH:MM:SS). "
        "Context: " + json.dumps(context)
    )


def validate_action(action: dict) -> Optional[dict]:
    if not isinstance(action, dict):
        return None
    action_type = action.get("type") or action.get("action_type")
    payload = action.get("payload") or {}
    if action_type not in MUTATING_ACTIONS or not isinstance(payload, dict):
        return None
    required = {
        "create_task": "title",
        "create_note": "title",
        "create_reminder": "title",
        "create_calendar_event": "title",
        "create_habit": "name",
        "create_goal": "title",
        "create_job_application": "company",
        "create_interview": "company",
        "postpone_task": "task_id",
    }[action_type]
    if not str(payload.get(required, "")).strip():
        return None
    return {"action_type": action_type, "payload": payload}


def propose_actions(db: Session, user: User, conversation_id: Optional[int], actions: list[dict]):
    from ..models import AIActionLog

    proposed = []
    for action in actions:
        valid = validate_action(action)
        if not valid:
            continue
        log = AIActionLog(
            user_id=user.id,
            conversation_id=conversation_id,
            action_type=valid["action_type"],
            payload=valid["payload"],
            status="proposed",
        )
        db.add(log)
        db.flush()
        proposed.append(
            {
                "id": log.id,
                "action_type": log.action_type,
                "payload": log.payload,
                "status": log.status,
                "result": log.result,
            }
        )
    return proposed


def execute_action(db: Session, user: User, action_type: str, payload: dict) -> str:
    tz = _tz(user)
    today = user_today(user)

    def parse_date(value, default=None):
        if not value:
            return default
        try:
            return date.fromisoformat(str(value)[:10])
        except ValueError:
            return default

    def parse_dt(value, default=None):
        if not value:
            return default
        try:
            parsed = datetime.fromisoformat(str(value).replace("Z", "+00:00"))
            if parsed.tzinfo is None:
                parsed = parsed.replace(tzinfo=tz)
            return parsed
        except ValueError:
            return default

    if action_type == "create_task":
        title = str(payload.get("title", "")).strip()
        if not title:
            raise HTTPException(status_code=422, detail="Task title is required")
        due = parse_date(payload.get("due_date"))
        task = Task(
            user_id=user.id,
            title=title[:300],
            description=str(payload.get("description", "")),
            category=str(payload.get("category", "Personal")),
            priority=str(payload.get("priority", "Medium")),
            due_date=due,
            recurrence=str(payload.get("recurrence", "none")),
            status="Not Started",
            tags=[str(t) for t in (payload.get("tags") or []) if str(t).strip()],
        )
        if task.category not in ["Personal", "Work", "Government Exams", "IT Career", "Learning", "Health", "Fitness", "Finance", "Family", "Other"]:
            task.category = "Personal"
        if task.priority not in ["Critical", "High", "Medium", "Low"]:
            task.priority = "Medium"
        if task.recurrence not in ["none", "daily", "weekly", "monthly"]:
            task.recurrence = "none"
        db.add(task)
        return f"Task created: {title}" + (f" (due {due})" if due else "")

    if action_type == "create_note":
        note = Note(
            user_id=user.id,
            title=str(payload.get("title", "New note"))[:200],
            content=str(payload.get("content", "")),
            category=str(payload.get("category", "General")),
            tags=[str(t) for t in (payload.get("tags") or []) if str(t).strip()],
        )
        db.add(note)
        return f"Note saved: {note.title}"

    if action_type == "create_reminder":
        remind_at = parse_dt(payload.get("remind_at"), datetime.combine(today, time(9, 0), tzinfo=tz))
        reminder = Reminder(
            user_id=user.id,
            title=str(payload.get("title", "Reminder"))[:300],
            remind_at=remind_at,
        )
        db.add(reminder)
        return f"Reminder set: {reminder.title}"

    if action_type == "create_calendar_event":
        start_at = parse_dt(payload.get("start_at"), datetime.combine(today, time(9, 0), tzinfo=tz))
        from ..models import CalendarEvent

        event = CalendarEvent(
            user_id=user.id,
            title=str(payload.get("title", "Event"))[:200],
            description=str(payload.get("description", "")),
            category=str(payload.get("category", "Personal")),
            start_at=start_at,
            end_at=parse_dt(payload.get("end_at")),
        )
        db.add(event)
        return f"Event added: {event.title}"

    if action_type == "create_habit":
        name = str(payload.get("name", "")).strip()
        if not name:
            raise HTTPException(status_code=422, detail="Habit name is required")
        frequency = str(payload.get("frequency", "daily"))
        habit = Habit(
            user_id=user.id,
            name=name[:160],
            description=str(payload.get("description", "")),
            category=str(payload.get("category", "Personal")),
            frequency=frequency if frequency in ("daily", "weekly") else "daily",
            target_per_week=int(payload.get("target_per_week", 7) or 7),
            start_date=today,
        )
        db.add(habit)
        return f"Habit created: {name}"

    if action_type == "create_goal":
        goal = Goal(
            user_id=user.id,
            title=str(payload.get("title", "New goal"))[:200],
            description=str(payload.get("description", "")),
            category=str(payload.get("category", "Personal Development")),
            start_date=parse_date(payload.get("start_date"), today),
            target_date=parse_date(payload.get("target_date")),
            status="Active",
        )
        db.add(goal)
        return f"Goal created: {goal.title}"

    if action_type == "create_job_application":
        job = JobApplication(
            user_id=user.id,
            company=str(payload.get("company", "Company"))[:200],
            job_title=str(payload.get("job_title", "Role"))[:200],
            location=str(payload.get("location", "")),
            status="Interested",
            application_date=parse_date(payload.get("application_date"), today),
        )
        db.add(job)
        return f"Job application added: {job.company} — {job.job_title}"

    if action_type == "create_interview":
        interview_date = parse_date(payload.get("interview_date"), today)
        time_value = str(payload.get("interview_time", "10:00"))
        if not re.match(r"^\d{2}:\d{2}$", time_value):
            time_value = "10:00"
        interview = Interview(
            user_id=user.id,
            company=str(payload.get("company", "Company"))[:200],
            role=str(payload.get("role", "")),
            round=str(payload.get("round", "HR Screening")),
            interview_date=interview_date,
            interview_time=time_value,
            mode=str(payload.get("mode", "Online")),
            status="scheduled",
        )
        db.add(interview)
        return f"Interview scheduled: {interview.company} on {interview_date}"

    if action_type == "postpone_task":
        task = db.get(Task, int(payload.get("task_id") or 0))
        if not task or task.user_id != user.id:
            raise HTTPException(status_code=404, detail="Task not found")
        if task.status in ("Completed", "Cancelled"):
            raise HTTPException(status_code=409, detail="Task is already closed")
        days = max(1, min(30, int(payload.get("days") or 1)))
        base = task.due_date if task.due_date and task.due_date >= today else today
        task.due_date = base + timedelta(days=days)
        return f"Task rescheduled: {task.title} → {task.due_date}"

    raise HTTPException(status_code=422, detail="Unsupported action")


def fallback_reply(message: str) -> str:
    return (
        "I can help even without an AI provider key. Try commands like:\n"
        "- Add a task to revise reasoning tomorrow\n"
        "- Show my pending tasks\n"
        "- How many hours did I study this week?\n"
        "- Show my upcoming interviews\n"
        "- Create a revision plan for [exam name]\n"
        "- Summarize my weekly progress\n\n"
        "You can also use every module manually — no AI is required."
    )


def _clean_suggestions(raw: Any, fallback: list[str]) -> list[str]:
    if not isinstance(raw, list):
        return fallback
    cleaned = [str(item).strip() for item in raw if str(item).strip()]
    return cleaned[:3] or fallback


def checkin(db: Session, user: User, prefs: Optional[UserPreference]) -> dict:
    context = ai_context(db, user)
    hour = datetime.now(_tz(user)).hour
    greeting = "Good morning" if hour < 12 else "Good afternoon" if hour < 17 else "Good evening"
    first = context.get("user_name") or "there"
    lines = [f"{greeting}, {first}!"]
    if context["overdue_count"]:
        lines.append(f"You have {context['overdue_count']} overdue task(s). Let's knock out the smallest one first?")
    if context["tasks_due_today"]:
        lines.append(f"Today's list: {', '.join(context['tasks_due_today'][:3])}.")
    if context["next_exam"]:
        exam = context["next_exam"]
        lines.append(f"{exam['name']} is {exam['days_left']} day(s) away.")
    if context["habit_count"]:
        lines.append(
            f"Habits: {context['habits_completed_today']}/{context['habit_count']} done today."
        )
    if context["study_minutes_today"]:
        lines.append(f"You've studied {context['study_minutes_today']} minutes today — nice.")
    if len(lines) == 1:
        lines.append("Your board is clear. Want to get ahead on something, or just chat?")

    defaults = ["Plan my day", "What should I study today?", "Motivate me", "Review my week"]
    suggestions = defaults
    if context["overdue_count"]:
        suggestions = ["Help me clear overdue tasks", "Plan my day"] + defaults[1:2]
    elif context["next_exam"]:
        suggestions = ["What should I study today?", "Quiz me on my weakest topic", "Plan my week"]

    state = provider_state(user, prefs)
    if state["provider"] in ("gemini", "openrouter", "ollama"):
        try:
            raw = call_llm(
                [
                    {
                        "role": "system",
                        "content": (
                            "You are Vani, a warm, upbeat personal assistant and friend inside LifeOS. "
                            "Write a short (2-3 sentence) natural check-in using only the given data, "
                            "then one friendly question. No markdown. "
                            "Return strict JSON {\"reply\": string, \"suggestions\": [3 short things to tap]}. "
                            "Context: " + json.dumps(context)
                        ),
                    },
                    {"role": "user", "content": "Give me my check-in for right now."},
                ],
                state["provider"],
                state["model"],
            )
            parsed = _parse_json(raw)
            message = str(parsed.get("reply") or "").strip()
            if message:
                return {
                    "message": message,
                    "suggestions": _clean_suggestions(parsed.get("suggestions"), suggestions),
                    "provider": state["provider"],
                }
        except Exception:
            logger.exception("AI check-in call failed")
    return {"message": "\n".join(lines), "suggestions": suggestions, "provider": "rules"}


def chat(db: Session, user: User, prefs: Optional[UserPreference], message: str) -> dict:
    state = provider_state(user, prefs)
    deterministic = deterministic_reply(db, user, message)
    if deterministic:
        return {
            "reply": deterministic["reply"],
            "actions": deterministic.get("proposed", []),
            "suggestions": [],
            "provider": "rules",
        }

    if state["provider"] in ("gemini", "openrouter", "ollama"):
        context = ai_context(db, user)
        messages = [
            {"role": "system", "content": system_prompt(context)},
            {"role": "user", "content": message},
        ]
        try:
            raw = call_llm(messages, state["provider"], state["model"])
            parsed = _parse_json(raw)
            actions = parsed.get("actions") or []
            reply = str(parsed.get("reply") or "I processed your request.")
            suggestions = _clean_suggestions(parsed.get("suggestions"), [])
            return {
                "reply": reply,
                "actions": actions,
                "suggestions": suggestions,
                "provider": state["provider"],
            }
        except Exception:
            logger.exception("AI chat provider call failed")
            return {
                "reply": "The AI provider is unreachable right now. " + fallback_reply(message),
                "actions": [],
                "suggestions": [],
                "provider": "fallback",
            }

    return {"reply": fallback_reply(message), "actions": [], "suggestions": [], "provider": "fallback"}


def briefing_text(db: Session, user: User) -> str:
    today = user_today(user)
    tasks = (
        db.query(Task)
        .filter(
            Task.user_id == user.id,
            Task.due_date == today,
            Task.status.notin_(["Completed", "Cancelled"]),
        )
        .order_by(Task.sort_order.asc())
        .limit(8)
        .all()
    )
    overdue = (
        db.query(func.count(Task.id))
        .filter(
            Task.user_id == user.id,
            Task.due_date < today,
            Task.status.in_(["Not Started", "In Progress", "Deferred"]),
        )
        .scalar()
        or 0
    )
    interviews = (
        db.query(Interview)
        .filter(
            Interview.user_id == user.id,
            Interview.interview_date >= today,
            Interview.status == "scheduled",
        )
        .order_by(Interview.interview_date.asc())
        .limit(3)
        .all()
    )
    exams = (
        db.query(Exam)
        .filter(Exam.user_id == user.id, Exam.exam_date >= today)
        .order_by(Exam.exam_date.asc())
        .limit(3)
        .all()
    )
    habits = db.query(Habit).filter(Habit.user_id == user.id, Habit.is_active.is_(True)).all()
    habit_logs = (
        db.query(HabitLog)
        .filter(HabitLog.user_id == user.id, HabitLog.date == today, HabitLog.status == "completed")
        .all()
    )
    sessions = (
        db.query(StudySession)
        .filter(
            StudySession.user_id == user.id,
            StudySession.started_at >= datetime.combine(today, time.min),
        )
        .all()
    )
    minutes = sum(s.duration_minutes for s in sessions)
    lines = [f"Daily briefing for {today}:"]
    if overdue:
        lines.append(f"- {overdue} overdue task(s) need attention.")
    if tasks:
        lines.append("- Today's tasks: " + "; ".join(t.title for t in tasks))
    else:
        lines.append("- No tasks due today.")
    if interviews:
        lines.append(
            "- Interviews: "
            + "; ".join(f"{i.company} {i.round} on {i.interview_date}" for i in interviews)
        )
    if exams:
        lines.append(
            "- Exams: " + "; ".join(f"{e.name} on {e.exam_date}" for e in exams if e.exam_date)
        )
    lines.append(f"- Habits: {len(habit_logs)}/{len(habits)} completed.")
    lines.append(f"- Study today: {minutes // 60}h {minutes % 60}m.")
    lines.append("Focus tip: finish the smallest high-priority task first to build momentum.")
    return "\n".join(lines)


def weekly_review(db: Session, user: User) -> str:
    today = user_today(user)
    start = today - timedelta(days=6)
    completed = (
        db.query(func.count(Task.id))
        .filter(
            Task.user_id == user.id,
            Task.status == "Completed",
            Task.completed_at >= datetime.combine(start, time.min),
        )
        .scalar()
        or 0
    )
    pending = (
        db.query(func.count(Task.id))
        .filter(Task.user_id == user.id, Task.status.notin_(["Completed", "Cancelled"]))
        .scalar()
        or 0
    )
    sessions = (
        db.query(StudySession)
        .filter(
            StudySession.user_id == user.id,
            StudySession.started_at >= datetime.combine(start, time.min),
        )
        .all()
    )
    minutes = sum(s.duration_minutes for s in sessions)
    habits = db.query(Habit).filter(Habit.user_id == user.id, Habit.is_active.is_(True)).all()
    logs = (
        db.query(HabitLog)
        .filter(
            HabitLog.user_id == user.id,
            HabitLog.date >= start,
            HabitLog.date <= today,
            HabitLog.status == "completed",
        )
        .all()
    )
    percent = round(len(logs) / max(1, len(habits) * 7) * 100)
    jobs = (
        db.query(func.count(JobApplication.id))
        .filter(JobApplication.user_id == user.id, JobApplication.application_date >= start)
        .scalar()
        or 0
    )
    interviews = (
        db.query(func.count(Interview.id))
        .filter(Interview.user_id == user.id, Interview.interview_date >= start)
        .scalar()
        or 0
    )
    goals = db.query(Goal).filter(Goal.user_id == user.id, Goal.status == "Active").limit(3).all()
    goal_lines = "; ".join(f"{g.title} ({g.progress_percentage}%)" for g in goals) or "no active goals"
    return (
        f"Weekly review ({start} to {today}):\n"
        f"- Tasks completed: {completed}. Still pending: {pending}.\n"
        f"- Study time: {minutes // 60}h {minutes % 60}m.\n"
        f"- Habit consistency: {percent}%.\n"
        f"- Job applications added: {jobs}. Interviews this week: {interviews}.\n"
        f"- Active goals: {goal_lines}.\n"
        "Focus next week: protect your first 90 focused minutes, clear overdue items, and revise weak exam topics."
    )
