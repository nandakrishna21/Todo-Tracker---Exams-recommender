from __future__ import annotations

from datetime import datetime, time, timedelta
from typing import Optional

from sqlalchemy.orm import Session

from ..deps import user_today, user_tz
from ..models import (
    AIActionLog,
    Exam,
    ExamTopic,
    Habit,
    HabitLog,
    Interview,
    Task,
    User,
)
from . import ai as ai_service

DEDUPE_HOURS = 20


def _recent_duplicate(db: Session, user: User, trigger_key: str) -> bool:
    since = datetime.utcnow() - timedelta(hours=DEDUPE_HOURS)
    return (
        db.query(AIActionLog.id)
        .filter(
            AIActionLog.user_id == user.id,
            AIActionLog.trigger_key == trigger_key,
            AIActionLog.created_at >= since,
        )
        .first()
        is not None
    )


def _pending_tasks(db: Session, user: User, limit: int = 10):
    return (
        db.query(Task)
        .filter(Task.user_id == user.id, Task.status.notin_(["Completed", "Cancelled"]))
        .order_by(Task.due_date.asc().nullslast(), Task.id.asc())
        .limit(limit)
        .all()
    )


def candidates(db: Session, user: User, now: Optional[datetime] = None) -> list[dict]:
    tz = user_tz(user)
    local_now = now.astimezone(tz) if now and now.tzinfo else (now or datetime.now(tz))
    today = local_now.date()
    found: list[dict] = []

    pending = _pending_tasks(db, user)
    upcoming_exams = (
        db.query(Exam)
        .filter(Exam.user_id == user.id, Exam.exam_date.isnot(None))
        .order_by(Exam.exam_date.asc())
        .all()
    )
    next_exams = [exam for exam in upcoming_exams if today <= exam.exam_date <= today + timedelta(days=7)]
    interviews = (
        db.query(Interview)
        .filter(Interview.user_id == user.id, Interview.status == "scheduled")
        .order_by(Interview.interview_date.asc())
        .all()
    )
    overdue = [task for task in pending if task.due_date and task.due_date < today]
    habits = db.query(Habit).filter(Habit.user_id == user.id, Habit.is_active.is_(True)).all()
    logged = {
        row.habit_id
        for row in db.query(HabitLog)
        .filter(HabitLog.user_id == user.id, HabitLog.date == today)
        .all()
    }
    missing_habits = [
        habit
        for habit in habits
        if habit.id not in logged and not (habit.paused_until and today <= habit.paused_until)
    ]

    if pending or next_exams or interviews:
        lines = []
        if pending:
            lines.append("Tasks:")
            lines.extend(
                f"- {task.title} ({task.priority}{', due ' + str(task.due_date) if task.due_date else ''})"
                for task in pending[:5]
            )
        if next_exams:
            lines.append("Exams:")
            lines.extend(
                f"- {exam.name} on {exam.exam_date} ({(exam.exam_date - today).days} days left)"
                for exam in next_exams
            )
        upcoming_interviews = [i for i in interviews if i.interview_date >= today]
        if upcoming_interviews:
            lines.append("Interviews:")
            lines.extend(
                f"- {interview.company} {interview.round} on {interview.interview_date} at {interview.interview_time}"
                for interview in upcoming_interviews[:3]
            )
        if missing_habits:
            lines.append("Habits to complete: " + ", ".join(h.name for h in missing_habits[:5]))
        found.append(
            {
                "trigger_key": f"daily-plan-{today.isoformat()}",
                "action_type": "create_note",
                "payload": {
                    "title": f"Daily plan — {today.isoformat()}",
                    "content": "\n".join(lines) or "Plan your day: one task, one study block, one habit.",
                    "category": "Personal",
                    "tags": ["agent", "daily-plan"],
                },
            }
        )

    for exam in next_exams:
        topics = (
            db.query(ExamTopic)
            .filter(
                ExamTopic.user_id == user.id,
                ExamTopic.exam_id == exam.id,
                ExamTopic.learning_status != "Completed",
            )
            .limit(7)
            .all()
        )
        if topics:
            plan = "\n".join(
                f"Day {index}: {topic.name} — 45 min study + 15 min recap"
                for index, topic in enumerate(topics, start=1)
            )
            content = f"Revision plan for {exam.name} (exam on {exam.exam_date})\n\n{plan}"
        else:
            content = f"Revision plan for {exam.name} (exam on {exam.exam_date})\n\n- Full syllabus revision\n- One mock test\n- Review mistakes"
        found.append(
            {
                "trigger_key": f"exam-{exam.id}-{today.isoformat()}",
                "action_type": "create_note",
                "payload": {
                    "title": f"{exam.name} — {max(0, (exam.exam_date - today).days)}-day plan",
                    "content": content,
                    "category": "Exam",
                    "tags": ["agent", "exam-plan", exam.name],
                },
            }
        )

    for task in overdue[:3]:
        found.append(
            {
                "trigger_key": f"postpone-{task.id}-{today.isoformat()}",
                "action_type": "postpone_task",
                "payload": {
                    "task_id": task.id,
                    "days": 1,
                    "title": task.title,
                },
            }
        )

    for interview in interviews:
        if interview.interview_date >= today:
            continue
        found.append(
            {
                "trigger_key": f"followup-{interview.id}",
                "action_type": "create_task",
                "payload": {
                    "title": f"Follow up with {interview.company} ({interview.round})",
                    "description": (
                        f"Send a thank-you/follow-up note for the {interview.round} on "
                        f"{interview.interview_date}."
                    ),
                    "category": "IT Career",
                    "priority": "High",
                    "due_date": today.isoformat(),
                },
            }
        )

    if local_now.weekday() == 6:
        monday = today - timedelta(days=6)
        found.append(
            {
                "trigger_key": f"weekly-note-{monday.isoformat()}",
                "action_type": "create_note",
                "payload": {
                    "title": f"Weekly review — {monday.isoformat()}",
                    "content": ai_service.weekly_review(db, user),
                    "category": "Journal",
                    "tags": ["agent", "weekly-review"],
                },
            }
        )

    if local_now.hour >= 18 and missing_habits:
        remind_at = datetime.combine(today, time(21, 0)).isoformat()
        found.append(
            {
                "trigger_key": f"habit-checkin-{today.isoformat()}",
                "action_type": "create_reminder",
                "payload": {
                    "title": "Log today's habits: " + ", ".join(h.name for h in missing_habits[:4]),
                    "remind_at": remind_at,
                },
            }
        )

    return found


def run(db: Session, user: User) -> dict:
    proposed = []
    skipped = 0
    for candidate in candidates(db, user):
        trigger_key = candidate["trigger_key"]
        if _recent_duplicate(db, user, trigger_key):
            skipped += 1
            continue
        valid = ai_service.validate_action(candidate)
        if not valid:
            continue
        log = AIActionLog(
            user_id=user.id,
            conversation_id=None,
            action_type=valid["action_type"],
            payload=valid["payload"],
            status="proposed",
            source="agent",
            trigger_key=trigger_key,
        )
        db.add(log)
        db.flush()
        proposed.append(
            {
                "id": log.id,
                "action_type": log.action_type,
                "payload": log.payload,
                "status": log.status,
                "source": log.source,
                "trigger_key": log.trigger_key,
            }
        )
    db.commit()
    return {"proposed": proposed, "count": len(proposed), "skipped": skipped}
