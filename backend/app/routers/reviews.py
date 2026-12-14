from __future__ import annotations

from datetime import datetime, time, timedelta
from typing import Literal

from fastapi import APIRouter, Depends
from sqlalchemy import func
from sqlalchemy.orm import Session

from ..database import get_db
from ..deps import get_current_user, user_today
from ..models import (
    Goal,
    Habit,
    HabitLog,
    Interview,
    JobApplication,
    StudySession,
    Task,
    User,
    UserPreference,
)
from ..serializers import streak_for

router = APIRouter(prefix="/reviews", tags=["reviews"])

DONE = {"Completed", "Cancelled"}


def _prefs(db: Session, user: User) -> UserPreference:
    prefs = db.get(UserPreference, user.id)
    if not prefs:
        prefs = UserPreference(user_id=user.id)
        db.add(prefs)
        db.commit()
        db.refresh(prefs)
    return prefs


def _window(period: str, today):
    if period == "month":
        return today - timedelta(days=29), today
    return today - timedelta(days=6), today


def _study_minutes(db: Session, user: User, start, end) -> int:
    rows = (
        db.query(StudySession)
        .filter(
            StudySession.user_id == user.id,
            StudySession.started_at >= datetime.combine(start, time.min),
            StudySession.started_at <= datetime.combine(end, time.max),
        )
        .all()
    )
    return sum(row.duration_minutes for row in rows)


def _tasks_completed(db: Session, user: User, start, end) -> int:
    return (
        db.query(func.count(Task.id))
        .filter(
            Task.user_id == user.id,
            Task.status == "Completed",
            Task.completed_at.isnot(None),
            Task.completed_at >= datetime.combine(start, time.min),
            Task.completed_at <= datetime.combine(end, time.max),
        )
        .scalar()
        or 0
    )


def _habit_percent(db: Session, user: User, start, end) -> int:
    habits = db.query(Habit).filter(Habit.user_id == user.id, Habit.is_active.is_(True)).all()
    if not habits:
        return 0
    logs = (
        db.query(HabitLog)
        .filter(
            HabitLog.user_id == user.id,
            HabitLog.date >= start,
            HabitLog.date <= end,
            HabitLog.status == "completed",
        )
        .all()
    )
    days = (end - start).days + 1
    eligible = 0
    for habit in habits:
        habit_start = max(start, habit.start_date) if habit.start_date else start
        eligible += max(0, (end - habit_start).days + 1)
    return round(len(logs) / max(1, min(eligible, len(habits) * days)) * 100)


def _summary(db: Session, user: User, period: str) -> dict:
    today = user_today(user)
    start, end = _window(period, today)
    length = (end - start).days + 1
    prev_end = start - timedelta(days=1)
    prev_start = prev_end - timedelta(days=length - 1)

    completed = _tasks_completed(db, user, start, end)
    created = (
        db.query(func.count(Task.id))
        .filter(
            Task.user_id == user.id,
            Task.created_at >= datetime.combine(start, time.min),
            Task.created_at <= datetime.combine(end, time.max),
        )
        .scalar()
        or 0
    )
    overdue = (
        db.query(func.count(Task.id))
        .filter(
            Task.user_id == user.id,
            Task.due_date < today,
            Task.status.notin_(list(DONE)),
        )
        .scalar()
        or 0
    )
    study_minutes = _study_minutes(db, user, start, end)
    prefs = _prefs(db, user)
    target = (
        prefs.weekly_study_target_minutes
        if period == "week"
        else prefs.daily_study_target_minutes * length
    )

    habits = db.query(Habit).filter(Habit.user_id == user.id, Habit.is_active.is_(True)).all()
    habit_rows = []
    for habit in habits:
        habit_start = max(start, habit.start_date) if habit.start_date else start
        eligible = 0
        for offset in range(length):
            day = start + timedelta(days=offset)
            if habit.start_date and day < habit.start_date:
                continue
            if habit.paused_until and day <= habit.paused_until:
                continue
            eligible += 1
        logs = [log for log in habit.logs if start <= log.date <= end]
        done = sum(1 for log in logs if log.status == "completed")
        current, longest = streak_for(list(habit.logs), today, habit.paused_until)
        habit_rows.append(
            {
                "id": habit.id,
                "name": habit.name,
                "completed": done,
                "eligible": eligible,
                "percent": round(done / eligible * 100) if eligible else 0,
                "current_streak": current,
                "longest_streak": longest,
            }
        )
    habit_rows.sort(key=lambda row: (-row["percent"], row["name"]))
    total_eligible = sum(row["eligible"] for row in habit_rows)
    total_done = sum(row["completed"] for row in habit_rows)
    habit_percent = round(total_done / total_eligible * 100) if total_eligible else 0

    applications = (
        db.query(func.count(JobApplication.id))
        .filter(
            JobApplication.user_id == user.id,
            JobApplication.application_date >= start,
            JobApplication.application_date <= end,
        )
        .scalar()
        or 0
    )
    interviews = (
        db.query(func.count(Interview.id))
        .filter(
            Interview.user_id == user.id,
            Interview.interview_date >= start,
            Interview.interview_date <= end,
        )
        .scalar()
        or 0
    )
    followups_due = (
        db.query(func.count(Interview.id))
        .filter(
            Interview.user_id == user.id,
            Interview.interview_date < today,
            Interview.status == "scheduled",
        )
        .scalar()
        or 0
    )
    goals = (
        db.query(Goal)
        .filter(Goal.user_id == user.id, Goal.status == "Active")
        .order_by(Goal.progress_percentage.desc())
        .limit(5)
        .all()
    )

    prev_completed = _tasks_completed(db, user, prev_start, prev_end)
    prev_study = _study_minutes(db, user, prev_start, prev_end)
    prev_habit = _habit_percent(db, user, prev_start, prev_end)

    rate = round(completed / created * 100) if created else 0
    study_percent = min(100, round(study_minutes / target * 100)) if target else 0

    highlights = []
    highlights.append(f"Completed {completed} task(s) and created {created}.")
    highlights.append(
        f"Studied {study_minutes // 60}h {study_minutes % 60}m ({study_percent}% of target)."
    )
    highlights.append(f"Habit consistency: {habit_percent}%.")
    if habit_rows:
        best = habit_rows[0]
        highlights.append(f"Strongest habit: {best['name']} at {best['percent']}%.")
    if applications or interviews:
        highlights.append(f"Career: {applications} application(s), {interviews} interview(s).")
    if overdue:
        highlights.append(f"{overdue} task(s) remain overdue — consider rescheduling them.")
    if followups_due:
        highlights.append(f"{followups_due} interview follow-up(s) are waiting.")

    summary = (
        f"{period.title()}ly review for {start} to {end}: {completed} task(s) completed "
        f"({rate}% completion rate), {study_minutes // 60}h {study_minutes % 60}m of study, "
        f"and {habit_percent}% habit consistency. "
        + (
            "Nice improvement over last period — keep the rhythm going."
            if completed >= prev_completed and study_minutes >= prev_study
            else "Momentum dipped a little; pick one priority and one habit to protect next period."
        )
    )

    return {
        "period": period,
        "start": start,
        "end": end,
        "tasks": {
            "completed": completed,
            "created": created,
            "overdue": overdue,
            "completion_rate": rate,
        },
        "study": {
            "minutes": study_minutes,
            "target_minutes": target,
            "percent": study_percent,
        },
        "habits": habit_rows,
        "habit_percent": habit_percent,
        "career": {
            "applications": applications,
            "interviews": interviews,
            "followups_due": followups_due,
        },
        "goals": [
            {"id": goal.id, "title": goal.title, "progress": goal.progress_percentage}
            for goal in goals
        ],
        "previous": {
            "tasks_completed": prev_completed,
            "study_minutes": prev_study,
            "habit_percent": prev_habit,
        },
        "highlights": highlights,
        "summary": summary,
    }


@router.get("/{period}")
def review(
    period: Literal["week", "month"],
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    return _summary(db, user, period)
