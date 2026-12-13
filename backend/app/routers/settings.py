from __future__ import annotations

from datetime import datetime, timezone

from fastapi import APIRouter, Depends, HTTPException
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
