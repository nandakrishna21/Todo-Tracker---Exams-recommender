from __future__ import annotations

from datetime import date, timedelta

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session

from ..constants import HABIT_CATEGORIES, HABIT_STATUSES, check_choice
from ..database import get_db
from ..deps import get_current_user, owned_or_404, user_today
from ..models import Habit, HabitLog, User
from ..schemas import HabitCreate, HabitLogIn, HabitLogOut, HabitUpdate
from ..serializers import habit_dict, streak_for

router = APIRouter(prefix="/habits", tags=["habits"])


def _stats(habit: Habit, today: date) -> dict:
    logs = list(habit.logs)
    current, longest = streak_for(logs, today)
    completed_dates = {lg.date for lg in logs if lg.status == "completed"}
    window_start = today - timedelta(days=29)
    completed_window = sum(1 for d in completed_dates if window_start <= d <= today)
    percent = round(completed_window / 30 * 100)
    monday = today - timedelta(days=today.weekday())
    week_completed = sum(1 for d in completed_dates if monday <= d <= today)
    target = habit.target_per_week if habit.frequency == "weekly" else 7
    weekly_percent = min(100, round(week_completed / target * 100)) if target else 0
    today_log = next((lg for lg in logs if lg.date == today), None)
    return {
        "current_streak": current,
        "longest_streak": longest,
        "completion_percent_30d": percent,
        "weekly_completed": week_completed,
        "weekly_percent": weekly_percent,
        "today_status": today_log.status if today_log else None,
    }


def _with_stats(habit: Habit, today: date) -> dict:
    data = habit_dict(habit)
    data["stats"] = _stats(habit, today)
    data["logs"] = [lg for lg in data["logs"] if lg["date"] >= today - timedelta(days=120)]
    return data


@router.get("")
def list_habits(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    today = user_today(user)
    habits = (
        db.query(Habit)
        .filter(Habit.user_id == user.id)
        .order_by(Habit.is_active.desc(), Habit.id.asc())
        .all()
    )
    items = [_with_stats(h, today) for h in habits]
    active = [h for h in items if h["is_active"]]
    completed = sum(1 for h in active if h["stats"]["today_status"] == "completed")
    return {
        "items": items,
        "today": today,
        "summary": {
            "active": len(active),
            "completed_today": completed,
            "percent": round(completed / len(active) * 100) if active else 0,
        },
    }


@router.post("", status_code=201)
def create_habit(
    data: HabitCreate,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    check_choice(data.category, HABIT_CATEGORIES, "category")
    if data.frequency not in ("daily", "weekly"):
        raise HTTPException(status_code=422, detail="frequency must be daily or weekly")
    habit = Habit(
        user_id=user.id,
        name=data.name,
        description=data.description,
        category=data.category,
        icon=data.icon,
        frequency=data.frequency,
        target_per_week=data.target_per_week,
        preferred_time=data.preferred_time,
        reminder_at=data.reminder_at,
        start_date=data.start_date or user_today(user),
        is_active=data.is_active,
    )
    db.add(habit)
    db.commit()
    db.refresh(habit)
    return _with_stats(habit, user_today(user))


@router.patch("/{habit_id}")
def update_habit(
    habit_id: int,
    data: HabitUpdate,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    habit = owned_or_404(db, Habit, habit_id, user, "Habit")
    changes = data.model_dump(exclude_unset=True)
    if "category" in changes and changes["category"] is not None:
        check_choice(changes["category"], HABIT_CATEGORIES, "category")
    if "frequency" in changes and changes["frequency"] not in ("daily", "weekly", None):
        raise HTTPException(status_code=422, detail="frequency must be daily or weekly")
    for field, value in changes.items():
        setattr(habit, field, value)
    db.commit()
    db.refresh(habit)
    return _with_stats(habit, user_today(user))


@router.delete("/{habit_id}")
def delete_habit(
    habit_id: int,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    habit = owned_or_404(db, Habit, habit_id, user, "Habit")
    db.delete(habit)
    db.commit()
    return {"ok": True}


@router.post("/{habit_id}/logs", response_model=HabitLogOut)
def log_habit(
    habit_id: int,
    data: HabitLogIn,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    habit = owned_or_404(db, Habit, habit_id, user, "Habit")
    check_choice(data.status, HABIT_STATUSES, "status")
    target_date = data.date or user_today(user)
    if target_date > user_today(user):
        raise HTTPException(status_code=422, detail="Cannot log a future date")
    log = (
        db.query(HabitLog)
        .filter(HabitLog.habit_id == habit.id, HabitLog.date == target_date)
        .first()
    )
    if log:
        log.status = data.status
        log.note = data.note
    else:
        log = HabitLog(
            user_id=user.id,
            habit_id=habit.id,
            date=target_date,
            status=data.status,
            note=data.note,
        )
        db.add(log)
    db.commit()
    db.refresh(log)
    return log
