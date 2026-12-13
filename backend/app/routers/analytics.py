from __future__ import annotations

from collections import defaultdict
from datetime import date, datetime, time, timedelta, timezone
from zoneinfo import ZoneInfo

from fastapi import APIRouter, Depends, Query
from sqlalchemy.orm import Session

from ..database import get_db
from ..deps import get_current_user, user_today
from ..models import (
    Goal,
    Habit,
    HabitLog,
    Interview,
    JobApplication,
    MockTest,
    StudySession,
    Task,
    User,
)
from ..serializers import goal_dict

router = APIRouter(prefix="/analytics", tags=["analytics"])


def _tz(user: User) -> ZoneInfo:
    try:
        return ZoneInfo(user.timezone or "UTC")
    except Exception:
        return timezone.utc


def _local_date(value: datetime, tz: ZoneInfo) -> date:
    if value.tzinfo is None:
        value = value.replace(tzinfo=timezone.utc)
    return value.astimezone(tz).date()


@router.get("")
def analytics(
    range_days: int = Query(default=30, alias="range", ge=7, le=365),
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    tz = _tz(user)
    today = user_today(user)
    start = today - timedelta(days=range_days - 1)
    days = [start + timedelta(days=i) for i in range(range_days)]
    day_keys = [d.isoformat() for d in days]

    tasks = db.query(Task).filter(Task.user_id == user.id).all()
    completed_by_day: dict[str, int] = defaultdict(int)
    created_by_day: dict[str, int] = defaultdict(int)
    for task in tasks:
        if task.completed_at:
            day = _local_date(task.completed_at, tz).isoformat()
            completed_by_day[day] += 1
        if task.created_at:
            day = _local_date(task.created_at, tz).isoformat()
            created_by_day[day] += 1

    status_counts: dict[str, int] = defaultdict(int)
    for task in tasks:
        status_counts[task.status] += 1

    cutoff = datetime.combine(start - timedelta(days=1), time.min)
    sessions = (
        db.query(StudySession)
        .filter(StudySession.user_id == user.id, StudySession.started_at >= cutoff)
        .all()
    )
    from ..models import ExamSubject

    subject_names = {
        s.id: s.name
        for s in db.query(ExamSubject).filter(ExamSubject.user_id == user.id).all()
    }
    study_by_day: dict[str, int] = defaultdict(int)
    subject_minutes: dict[str, int] = defaultdict(int)
    for session in sessions:
        day = _local_date(session.started_at, tz)
        if day < start or day > today:
            continue
        study_by_day[day.isoformat()] += session.duration_minutes
        name = subject_names.get(session.subject_id, "Unassigned") if session.subject_id else "Unassigned"
        subject_minutes[name] += session.duration_minutes

    habit_logs = (
        db.query(HabitLog)
        .filter(
            HabitLog.user_id == user.id,
            HabitLog.date >= start - timedelta(days=56),
            HabitLog.date <= today,
        )
        .all()
    )
    active_habits = (
        db.query(Habit).filter(Habit.user_id == user.id, Habit.is_active.is_(True)).all()
    )
    habit_daily: dict[str, int] = defaultdict(int)
    for log in habit_logs:
        if log.status == "completed":
            habit_daily[log.date.isoformat()] += 1
    habit_series = []
    for day in days:
        total = len(active_habits) or 1
        habit_series.append(
            {
                "date": day.isoformat(),
                "percent": round(min(100, habit_daily.get(day.isoformat(), 0) / total * 100)),
            }
        )

    jobs = db.query(JobApplication).filter(JobApplication.user_id == user.id).all()
    monthly_apps: dict[str, int] = defaultdict(int)
    for job in jobs:
        when = job.application_date or (job.created_at.date() if job.created_at else None)
        if when:
            monthly_apps[when.strftime("%Y-%m")] += 1
    monthly_series = []
    cursor = today.replace(day=1)
    for _ in range(6):
        key = cursor.strftime("%Y-%m")
        monthly_series.append({"month": key, "count": monthly_apps.get(key, 0)})
        cursor = (cursor - timedelta(days=1)).replace(day=1)
    monthly_series.reverse()

    mocks = (
        db.query(MockTest)
        .filter(MockTest.user_id == user.id)
        .order_by(MockTest.taken_on.asc())
        .all()
    )
    mock_series = [
        {
            "date": m.taken_on.isoformat(),
            "name": m.name,
            "percent": round(m.marks_obtained / m.total_marks * 100) if m.total_marks else 0,
            "accuracy": round(m.correct / m.attempted * 100) if m.attempted else 0,
        }
        for m in mocks[-20:]
    ]

    goals = db.query(Goal).filter(Goal.user_id == user.id).all()
    goal_series = [
        {
            "id": g.id,
            "title": g.title,
            "progress": goal_dict(g)["progress_percentage"],
            "status": g.status,
        }
        for g in goals[:10]
    ]

    interviews = db.query(Interview).filter(Interview.user_id == user.id).all()
    completed_tasks_range = sum(completed_by_day.get(k, 0) for k in day_keys)
    total_tasks_range = sum(created_by_day.get(k, 0) for k in day_keys)
    completion_denominator = max(1, total_tasks_range)
    study_minutes_range = sum(study_by_day.get(k, 0) for k in day_keys)
    habit_percent = (
        round(
            sum(h["percent"] for h in habit_series) / len(habit_series)
        )
        if habit_series
        else 0
    )

    return {
        "range": range_days,
        "start": start,
        "end": today,
        "summary": {
            "tasks_completed": completed_tasks_range,
            "tasks_created": total_tasks_range,
            "task_completion_rate": min(100, round(completed_tasks_range / completion_denominator * 100)),
            "study_minutes": study_minutes_range,
            "habit_consistency": habit_percent,
            "applications": len(jobs),
            "interviews": len(interviews),
            "mock_tests": len(mocks),
            "goals": len(goals),
        },
        "productivity": [
            {"date": key, "completed": completed_by_day.get(key, 0), "created": created_by_day.get(key, 0)}
            for key in day_keys
        ],
        "study_hours": [
            {"date": key, "minutes": study_by_day.get(key, 0)} for key in day_keys
        ],
        "habit_trend": habit_series,
        "task_distribution": [
            {"status": k, "count": v} for k, v in sorted(status_counts.items())
        ],
        "applications_monthly": monthly_series,
        "mock_trend": mock_series,
        "goals": goal_series,
        "focus_subjects": [
            {"subject": k, "minutes": v}
            for k, v in sorted(subject_minutes.items(), key=lambda x: -x[1])
        ],
    }
