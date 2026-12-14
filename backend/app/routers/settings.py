from __future__ import annotations

from datetime import date, datetime, time, timezone

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from ..constants import check_choice
from ..database import get_db
from ..deps import get_current_user
from ..models import (
    CalendarEvent,
    Exam,
    ExamSubject,
    ExamTopic,
    Goal,
    GoalMilestone,
    Habit,
    HabitLog,
    Interview,
    JobApplication,
    JournalEntry,
    MockTest,
    MockTestSubjectScore,
    Note,
    Reminder,
    Routine,
    RoutineActivity,
    RoutineLog,
    StudySession,
    Subtask,
    Task,
    TaskActivity,
    User,
    UserPreference,
)
from ..schemas import DeleteAccountIn, PreferencesOut, PreferencesUpdate
from ..security import verify_password
from ..serializers import (
    event_dict,
    exam_dict,
    goal_dict,
    habit_dict,
    interview_dict,
    job_dict,
    mock_dict,
    note_dict,
    reminder_dict,
    routine_dict,
    study_dict,
    task_dict,
)

router = APIRouter(prefix="/settings", tags=["settings"])

THEMES = ["light", "dark", "system"]
AI_PROVIDERS = ["auto", "gemini", "openrouter", "ollama", "disabled"]


def get_or_create_preferences(db: Session, user: User) -> UserPreference:
    prefs = db.get(UserPreference, user.id)
    if not prefs:
        prefs = UserPreference(user_id=user.id)
        db.add(prefs)
        db.commit()
        db.refresh(prefs)
    return prefs


@router.get("/preferences", response_model=PreferencesOut)
def read_preferences(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    return get_or_create_preferences(db, user)


@router.patch("/preferences", response_model=PreferencesOut)
def update_preferences(
    data: PreferencesUpdate,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    prefs = get_or_create_preferences(db, user)
    changes = data.model_dump(exclude_unset=True)
    if "theme" in changes:
        check_choice(changes["theme"], THEMES, "theme")
    if "ai_provider" in changes:
        check_choice(changes["ai_provider"], AI_PROVIDERS, "ai_provider")
    for field, value in changes.items():
        if value is not None:
            setattr(prefs, field, value)
    db.commit()
    db.refresh(prefs)
    return prefs


@router.get("/export")
def export_data(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    def owned(model):
        return db.query(model).filter(model.user_id == user.id).all()

    tasks = owned(Task)
    exams = owned(Exam)
    jobs = owned(JobApplication)
    data = {
        "preferences": PreferencesOut.model_validate(
            get_or_create_preferences(db, user)
        ).model_dump(),
        "tasks": [task_dict(t) for t in tasks],
        "subtasks": [
            {"id": s.id, "task_id": s.task_id, "title": s.title, "is_done": s.is_done}
            for s in owned(Subtask)
        ],
        "habits": [habit_dict(h) for h in owned(Habit)],
        "habit_logs": [
            {"id": lg.id, "habit_id": lg.habit_id, "date": lg.date, "status": lg.status}
            for lg in owned(HabitLog)
        ],
        "routines": [routine_dict(r) for r in owned(Routine)],
        "exams": [exam_dict(e) for e in exams],
        "study_sessions": [study_dict(s) for s in owned(StudySession)],
        "mock_tests": [mock_dict(m) for m in owned(MockTest)],
        "job_applications": [job_dict(j) for j in jobs],
        "interviews": [interview_dict(i) for i in owned(Interview)],
        "goals": [goal_dict(g) for g in owned(Goal)],
        "notes": [note_dict(n) for n in owned(Note)],
        "calendar_events": [event_dict(e) for e in owned(CalendarEvent)],
        "reminders": [reminder_dict(r) for r in owned(Reminder)],
        "journal_entries": [
            {
                "entry_date": j.entry_date,
                "achievements": j.achievements,
                "challenges": j.challenges,
                "lessons": j.lessons,
                "tomorrow_priorities": j.tomorrow_priorities,
            }
            for j in owned(JournalEntry)
        ],
    }
    return {
        "exported_at": datetime.now(timezone.utc),
        "user": {"email": user.email, "full_name": user.full_name, "timezone": user.timezone},
        "data": data,
    }


class ImportIn(BaseModel):
    tasks: list[dict] = Field(default_factory=list)
    habits: list[dict] = Field(default_factory=list)


@router.post("/import")
def import_data(
    data: ImportIn,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    categories = {
        "Personal", "Work", "Government Exams", "IT Career", "Learning",
        "Health", "Fitness", "Finance", "Family", "Other",
    }
    priorities = {"Critical", "High", "Medium", "Low"}
    statuses = {"Not Started", "In Progress", "Completed", "Cancelled", "Deferred"}
    recurrences = {"none", "daily", "weekly", "monthly"}

    def parse_date(value) -> date | None:
        if not value:
            return None
        try:
            return date.fromisoformat(str(value)[:10])
        except ValueError:
            return None

    created_tasks = 0
    skipped_tasks = 0
    for raw in data.tasks[:500]:
        title = str(raw.get("title") or "").strip()
        if not title:
            skipped_tasks += 1
            continue
        category = str(raw.get("category") or "Personal")
        priority = str(raw.get("priority") or "Medium")
        status = str(raw.get("status") or "Not Started")
        recurrence = str(raw.get("recurrence") or "none")
        db.add(
            Task(
                user_id=user.id,
                title=title[:300],
                description=str(raw.get("description") or ""),
                category=category if category in categories else "Personal",
                priority=priority if priority in priorities else "Medium",
                status=status if status in statuses else "Not Started",
                due_date=parse_date(raw.get("due_date")),
                recurrence=recurrence if recurrence in recurrences else "none",
                tags=[str(tag) for tag in (raw.get("tags") or []) if str(tag).strip()][:20],
            )
        )
        created_tasks += 1

    created_habits = 0
    skipped_habits = 0
    habit_categories = {"Personal", "Health", "Fitness", "Learning", "Career", "Finance", "Other"}
    for raw in data.habits[:200]:
        name = str(raw.get("name") or "").strip()
        if not name:
            skipped_habits += 1
            continue
        category = str(raw.get("category") or "Personal")
        frequency = str(raw.get("frequency") or "daily")
        preferred = str(raw.get("preferred_time") or "")[:5]
        preferred_time = None
        if preferred:
            try:
                hour, minute = [int(part) for part in preferred.split(":")]
                preferred_time = time(hour % 24, minute % 60)
            except (ValueError, TypeError):
                preferred_time = None
        db.add(
            Habit(
                user_id=user.id,
                name=name[:160],
                category=category if category in habit_categories else "Personal",
                frequency=frequency if frequency in ("daily", "weekly") else "daily",
                target_per_week=int(raw.get("target_per_week") or 7),
                preferred_time=preferred_time,
                start_date=parse_date(raw.get("start_date")) or date.today(),
            )
        )
        created_habits += 1

    db.commit()
    return {
        "created_tasks": created_tasks,
        "skipped_tasks": skipped_tasks,
        "created_habits": created_habits,
        "skipped_habits": skipped_habits,
    }


@router.delete("/account")
def delete_account(
    data: DeleteAccountIn,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    if not verify_password(data.password, user.password_hash):
        raise HTTPException(status_code=400, detail="Password is incorrect")
    db.delete(user)
    db.commit()
    return {"ok": True}
