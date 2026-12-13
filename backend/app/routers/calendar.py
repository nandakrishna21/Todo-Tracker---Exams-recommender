from __future__ import annotations

from datetime import date, datetime, time, timedelta, timezone
from typing import Optional
from zoneinfo import ZoneInfo

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy import or_
from sqlalchemy.orm import Session

from ..constants import EVENT_CATEGORIES, check_choice
from ..database import get_db
from ..deps import get_current_user, owned_or_404, user_today, utcnow
from ..models import (
    CalendarEvent,
    Exam,
    Interview,
    Reminder,
    StudySession,
    Task,
    User,
)
from ..schemas import EventCreate, EventUpdate, ReminderCreate, ReminderUpdate
from ..serializers import event_dict, reminder_dict

router = APIRouter(prefix="/calendar", tags=["calendar"])


def _user_tz(user: User) -> ZoneInfo:
    try:
        return ZoneInfo(user.timezone or "UTC")
    except Exception:
        return timezone.utc


def _local_date(value: datetime, tz: ZoneInfo) -> date:
    if value.tzinfo is None:
        value = value.replace(tzinfo=timezone.utc)
    return value.astimezone(tz).date()


@router.get("")
def calendar_range(
    start: date = Query(...),
    end: date = Query(...),
    category: str = "",
    search: str = "",
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    if end < start:
        raise HTTPException(status_code=422, detail="end must be on or after start")
    if (end - start).days > 400:
        raise HTTPException(status_code=422, detail="Range too large")
    tz = _user_tz(user)
    events: list[dict] = []

    tasks = (
        db.query(Task)
        .filter(Task.user_id == user.id, Task.due_date >= start, Task.due_date <= end)
        .all()
    )
    for task in tasks:
        events.append(
            {
                "key": f"task-{task.id}",
                "id": task.id,
                "source": "task",
                "title": task.title,
                "date": task.due_date.isoformat(),
                "start": task.start_at,
                "end": task.end_at,
                "all_day": True,
                "category": task.category,
                "status": task.status,
                "priority": task.priority,
            }
        )

    exams = (
        db.query(Exam)
        .filter(
            Exam.user_id == user.id,
            or_(
                Exam.notification_date.between(start, end),
                Exam.application_deadline.between(start, end),
                Exam.exam_date.between(start, end),
                Exam.admit_card_date.between(start, end),
            ),
        )
        .all()
    )
    for exam in exams:
        for label, value in [
            ("Notification", exam.notification_date),
            ("Application deadline", exam.application_deadline),
            ("Exam date", exam.exam_date),
            ("Admit card", exam.admit_card_date),
        ]:
            if value and start <= value <= end:
                events.append(
                    {
                        "key": f"exam-{exam.id}-{label}",
                        "id": exam.id,
                        "source": "exam",
                        "title": f"{exam.name}: {label}",
                        "date": value.isoformat(),
                        "start": None,
                        "end": None,
                        "all_day": True,
                        "category": "Government Exams",
                    }
                )

    interviews = (
        db.query(Interview)
        .filter(
            Interview.user_id == user.id,
            Interview.interview_date >= start,
            Interview.interview_date <= end,
        )
        .all()
    )
    for interview in interviews:
        try:
            hour, minute = [int(x) for x in interview.interview_time.split(":")]
            start_dt = datetime.combine(interview.interview_date, time(hour, minute))
        except (ValueError, AttributeError):
            start_dt = None
        events.append(
            {
                "key": f"interview-{interview.id}",
                "id": interview.id,
                "source": "interview",
                "title": f"{interview.company} — {interview.round}",
                "date": interview.interview_date.isoformat(),
                "start": start_dt,
                "end": None,
                "all_day": False,
                "category": "IT Career",
                "status": interview.status,
            }
        )

    sessions = (
        db.query(StudySession)
        .filter(
            StudySession.user_id == user.id,
            StudySession.started_at >= datetime.combine(start - timedelta(days=1), time.min),
            StudySession.started_at <= datetime.combine(end + timedelta(days=1), time.max),
        )
        .all()
    )
    for session in sessions:
        local_day = _local_date(session.started_at, tz)
        if start <= local_day <= end:
            events.append(
                {
                    "key": f"study-{session.id}",
                    "id": session.id,
                    "source": "study",
                    "title": f"Study session ({session.duration_minutes} min)",
                    "date": local_day.isoformat(),
                    "start": session.started_at,
                    "end": session.ended_at,
                    "all_day": False,
                    "category": "Study",
                }
            )

    personal = db.query(CalendarEvent).filter(CalendarEvent.user_id == user.id).all()
    for event in personal:
        local_day = _local_date(event.start_at, tz)
        if start <= local_day <= end:
            if category and event.category != category:
                continue
            if search and search.lower() not in f"{event.title} {event.description}".lower():
                continue
            item = event_dict(event)
            item["key"] = f"event-{event.id}"
            item["date"] = local_day.isoformat()
            events.append(item)

    reminders = (
        db.query(Reminder)
        .filter(Reminder.user_id == user.id, Reminder.is_done.is_(False))
        .all()
    )
    for reminder in reminders:
        local_day = _local_date(reminder.remind_at, tz)
        if start <= local_day <= end:
            events.append(
                {
                    "key": f"reminder-{reminder.id}",
                    "id": reminder.id,
                    "source": "reminder",
                    "title": reminder.title,
                    "date": local_day.isoformat(),
                    "start": reminder.remind_at,
                    "end": None,
                    "all_day": False,
                    "category": "Reminder",
                }
            )

    events.sort(key=lambda e: (e["date"], str(e.get("start") or "")))
    return {"start": start, "end": end, "items": events}


@router.get("/events")
def list_events(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    rows = (
        db.query(CalendarEvent)
        .filter(CalendarEvent.user_id == user.id)
        .order_by(CalendarEvent.start_at.desc())
        .limit(500)
        .all()
    )
    return {"items": [event_dict(e) for e in rows]}


@router.post("/events", status_code=201)
def create_event(
    data: EventCreate,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    check_choice(data.category, EVENT_CATEGORIES, "category")
    event = CalendarEvent(user_id=user.id, **data.model_dump())
    db.add(event)
    db.commit()
    db.refresh(event)
    return event_dict(event)


@router.patch("/events/{event_id}")
def update_event(
    event_id: int,
    data: EventUpdate,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    event = owned_or_404(db, CalendarEvent, event_id, user, "Event")
    changes = data.model_dump(exclude_unset=True)
    if "category" in changes and changes["category"]:
        check_choice(changes["category"], EVENT_CATEGORIES, "category")
    for field, value in changes.items():
        setattr(event, field, value)
    db.commit()
    return event_dict(event)


@router.delete("/events/{event_id}")
def delete_event(
    event_id: int,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    event = owned_or_404(db, CalendarEvent, event_id, user, "Event")
    db.delete(event)
    db.commit()
    return {"ok": True}


@router.get("/reminders")
def list_reminders(
    include_done: bool = False,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    query = db.query(Reminder).filter(Reminder.user_id == user.id)
    if not include_done:
        query = query.filter(Reminder.is_done.is_(False))
    rows = query.order_by(Reminder.remind_at.asc()).limit(300).all()
    return {"items": [reminder_dict(r) for r in rows]}


@router.post("/reminders", status_code=201)
def create_reminder(
    data: ReminderCreate,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    reminder = Reminder(user_id=user.id, **data.model_dump())
    db.add(reminder)
    db.commit()
    db.refresh(reminder)
    return reminder_dict(reminder)


@router.patch("/reminders/{reminder_id}")
def update_reminder(
    reminder_id: int,
    data: ReminderUpdate,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    reminder = owned_or_404(db, Reminder, reminder_id, user, "Reminder")
    for field, value in data.model_dump(exclude_unset=True).items():
        setattr(reminder, field, value)
    db.commit()
    return reminder_dict(reminder)


@router.delete("/reminders/{reminder_id}")
def delete_reminder(
    reminder_id: int,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    reminder = owned_or_404(db, Reminder, reminder_id, user, "Reminder")
    db.delete(reminder)
    db.commit()
    return {"ok": True}


@router.get("/reminders/due")
def due_reminders(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    now = utcnow()
    horizon = now + timedelta(minutes=60)
    items: list[dict] = []
    rows = (
        db.query(Reminder)
        .filter(
            Reminder.user_id == user.id,
            Reminder.is_done.is_(False),
            Reminder.remind_at <= horizon,
        )
        .order_by(Reminder.remind_at.asc())
        .limit(50)
        .all()
    )
    for row in rows:
        item = reminder_dict(row)
        item["source"] = "reminder"
        item["overdue"] = row.remind_at.replace(tzinfo=None) < now.replace(tzinfo=None)
        items.append(item)

    tasks = (
        db.query(Task)
        .filter(
            Task.user_id == user.id,
            Task.reminder_at.isnot(None),
            Task.reminder_at <= horizon,
            Task.status.notin_(["Completed", "Cancelled"]),
        )
        .order_by(Task.reminder_at.asc())
        .limit(50)
        .all()
    )
    for task in tasks:
        items.append(
            {
                "id": task.id,
                "title": f"Task reminder: {task.title}",
                "remind_at": task.reminder_at,
                "is_done": False,
                "source": "task",
                "related_type": "task",
                "related_id": task.id,
                "overdue": task.reminder_at.replace(tzinfo=None) < now.replace(tzinfo=None),
            }
        )
    items.sort(key=lambda x: str(x["remind_at"]))
    return {"now": now, "items": items}


@router.post("/reminders/{reminder_id}/done")
def complete_reminder(
    reminder_id: int,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    reminder = owned_or_404(db, Reminder, reminder_id, user, "Reminder")
    reminder.is_done = True
    db.commit()
    return reminder_dict(reminder)
