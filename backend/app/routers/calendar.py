from __future__ import annotations

from datetime import date, datetime, time, timedelta, timezone
from typing import Optional
from zoneinfo import ZoneInfo
import hashlib
import hmac

from fastapi import APIRouter, Depends, HTTPException, Query, Request, Response
from pydantic import BaseModel, Field
from sqlalchemy import or_
from sqlalchemy.orm import Session

from ..config import settings
from ..constants import EVENT_CATEGORIES, check_choice
from ..database import get_db
from ..deps import get_current_user, owned_or_404, to_wall, user_today
from ..models import (
    CalendarEvent,
    Exam,
    Habit,
    Interview,
    JobApplication,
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
    tz = _user_tz(user)
    payload = data.model_dump()
    for field in ("start_at", "end_at", "reminder_at"):
        payload[field] = to_wall(payload.get(field), tz)
    event = CalendarEvent(user_id=user.id, **payload)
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
    tz = _user_tz(user)
    for field in ("start_at", "end_at", "reminder_at"):
        if field in changes:
            changes[field] = to_wall(changes[field], tz)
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
    reminder.remind_at = to_wall(reminder.remind_at, _user_tz(user))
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
    changes = data.model_dump(exclude_unset=True)
    if "remind_at" in changes:
        changes["remind_at"] = to_wall(changes["remind_at"], _user_tz(user))
    for field, value in changes.items():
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
    """Reminders that should alert the user now.

    Datetimes are treated as the user's wall-clock time so a 9pm reminder fires
    at 9pm IST even though the database stores UTC-typed values.
    """
    tz = _user_tz(user)
    now_wall = datetime.now(tz).replace(tzinfo=None)
    prefs = user.preferences
    lead = prefs.reminder_lead_minutes if prefs and prefs.reminder_lead_minutes is not None else 15
    lead = max(0, min(240, lead))
    grace = timedelta(minutes=120)
    horizon = now_wall + timedelta(minutes=lead)
    floor = now_wall - grace

    def wall(value: datetime) -> datetime:
        return value.replace(tzinfo=None)

    def in_window(value: datetime) -> bool:
        return floor <= value <= horizon

    items: list[dict] = []

    def add(
        *,
        key: str,
        item_id: int,
        title: str,
        remind_at: datetime,
        source: str,
        related_type: str | None = None,
        related_id: int | None = None,
        subtitle: str = "",
    ) -> None:
        items.append(
            {
                "key": key,
                "id": item_id,
                "title": title,
                "subtitle": subtitle,
                "remind_at": remind_at,
                "is_done": False,
                "source": source,
                "related_type": related_type,
                "related_id": related_id,
                "overdue": remind_at < now_wall,
            }
        )

    reminders = (
        db.query(Reminder)
        .filter(Reminder.user_id == user.id, Reminder.is_done.is_(False))
        .order_by(Reminder.remind_at.asc())
        .limit(300)
        .all()
    )
    for row in reminders:
        when = wall(row.remind_at)
        if in_window(when):
            add(
                key=f"reminder-{row.id}",
                item_id=row.id,
                title=row.title,
                remind_at=when,
                source="reminder",
                related_type=row.related_type or "reminder",
                related_id=row.related_id,
            )

    tasks = (
        db.query(Task)
        .filter(
            Task.user_id == user.id,
            Task.reminder_at.isnot(None),
            Task.status.notin_(["Completed", "Cancelled"]),
        )
        .order_by(Task.reminder_at.asc())
        .limit(200)
        .all()
    )
    for task in tasks:
        when = wall(task.reminder_at)
        if in_window(when):
            add(
                key=f"task-{task.id}",
                item_id=task.id,
                title=f"Task: {task.title}",
                remind_at=when,
                source="task",
                related_type="task",
                related_id=task.id,
            )

    today = now_wall.date()
    due_tasks = (
        db.query(Task)
        .filter(
            Task.user_id == user.id,
            Task.due_date.isnot(None),
            Task.due_date <= today,
            Task.reminder_at.is_(None),
            Task.status.notin_(["Completed", "Cancelled"]),
        )
        .order_by(Task.due_date.asc())
        .limit(15)
        .all()
    )
    for task in due_tasks:
        is_overdue = task.due_date < today
        add(
            key=f"task-due-{task.id}",
            item_id=task.id,
            title=f"{'Overdue' if is_overdue else 'Due today'}: {task.title}",
            remind_at=now_wall,
            source="task",
            related_type="task",
            related_id=task.id,
        )
    habits = (
        db.query(Habit)
        .filter(Habit.user_id == user.id, Habit.is_active.is_(True), Habit.reminder_at.isnot(None))
        .all()
    )
    for habit in habits:
        if habit.paused_until and habit.paused_until >= today:
            continue
        logged_today = any(lg.date == today and lg.status in ("completed", "skipped") for lg in habit.logs)
        if logged_today:
            continue
        stored = wall(habit.reminder_at)
        when = datetime.combine(today, stored.time()) if habit.frequency == "daily" else stored
        if in_window(when):
            add(
                key=f"habit-{habit.id}",
                item_id=habit.id,
                title=f"Habit: {habit.name}",
                remind_at=when,
                source="habit",
                related_type="habit",
                related_id=habit.id,
            )

    events = (
        db.query(CalendarEvent)
        .filter(CalendarEvent.user_id == user.id, CalendarEvent.reminder_at.isnot(None))
        .all()
    )
    for event in events:
        when = wall(event.reminder_at)
        if in_window(when):
            add(
                key=f"event-{event.id}",
                item_id=event.id,
                title=f"Event: {event.title}",
                remind_at=when,
                source="event",
                related_type="event",
                related_id=event.id,
            )

    interviews = (
        db.query(Interview)
        .filter(Interview.user_id == user.id, Interview.interview_date >= today, Interview.interview_date <= today + timedelta(days=2))
        .all()
    )
    for interview in interviews:
        try:
            hour, minute = [int(x) for x in (interview.interview_time or "").split(":")]
            when = datetime.combine(interview.interview_date, time(hour, minute))
        except (ValueError, AttributeError):
            when = datetime.combine(interview.interview_date, time(9, 0))
        if in_window(when):
            add(
                key=f"interview-{interview.id}",
                item_id=interview.id,
                title=f"Interview: {interview.company} — {interview.round}",
                remind_at=when,
                source="interview",
                related_type="interview",
                related_id=interview.id,
            )

    exams = (
        db.query(Exam)
        .filter(Exam.user_id == user.id, Exam.exam_date.isnot(None))
        .all()
    )
    for exam in exams:
        for label, value in [
            ("Exam date", exam.exam_date),
            ("Application deadline", exam.application_deadline),
            ("Notification", exam.notification_date),
            ("Admit card", exam.admit_card_date),
        ]:
            if not value or value != today:
                continue
            # A milestone alerts through the whole day it falls on.
            add(
                key=f"exam-{exam.id}-{label}",
                item_id=exam.id,
                title=f"{exam.name}: {label} today",
                remind_at=now_wall,
                source="exam",
                related_type="exam",
                related_id=exam.id,
            )

    jobs = (
        db.query(JobApplication)
        .filter(
            JobApplication.user_id == user.id,
            JobApplication.application_date.isnot(None),
            JobApplication.status.in_(
                ["Interested", "Applied", "Assessment", "Interview Scheduled", "Preparing Application"]
            ),
        )
        .all()
    )
    for job in jobs:
        delta = (today - job.application_date).days
        if delta in (0, 3, 7, 14, 21, 30):
            title = (
                f"Apply today: {job.company} — {job.job_title}"
                if delta == 0
                else f"Follow up ({delta}d): {job.company} — {job.job_title}"
            )
            add(
                key=f"job-followup-{job.id}-{delta}",
                item_id=job.id,
                title=title,
                remind_at=now_wall,
                source="job",
                related_type="job",
                related_id=job.id,
            )

    items.sort(key=lambda x: x["remind_at"])
    return {"now": now_wall, "items": items}


class SnoozeIn(BaseModel):
    source: str
    id: int
    minutes: int = Field(default=10, ge=1, le=1440)


@router.post("/reminders/snooze")
def snooze_reminder(
    data: SnoozeIn,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    tz = _user_tz(user)
    target = datetime.now(tz).replace(tzinfo=None) + timedelta(minutes=data.minutes)
    if data.source == "reminder":
        row = owned_or_404(db, Reminder, data.id, user, "Reminder")
        row.is_done = False
        row.remind_at = target
    elif data.source == "task":
        task = owned_or_404(db, Task, data.id, user, "Task")
        task.reminder_at = target
    elif data.source == "habit":
        habit = owned_or_404(db, Habit, data.id, user, "Habit")
        habit.reminder_at = target
    elif data.source == "event":
        event = owned_or_404(db, CalendarEvent, data.id, user, "Event")
        event.reminder_at = target
    elif data.source == "exam":
        exam = owned_or_404(db, Exam, data.id, user, "Exam")
        db.add(
            Reminder(
                user_id=user.id,
                title=f"{exam.name}: reminder",
                remind_at=target,
                related_type="exam",
                related_id=exam.id,
            )
        )
    else:
        raise HTTPException(status_code=422, detail="Unsupported reminder source")
    db.commit()
    return {"ok": True, "remind_at": target}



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


def _feed_token(user_id: int) -> str:
    signature = hmac.new(
        settings.secret_key.encode(), f"calendar-feed:{user_id}".encode(), hashlib.sha256
    ).hexdigest()[:32]
    return f"{user_id}.{signature}"


def _valid_feed_token(token: str) -> int | None:
    try:
        raw_id, signature = token.split(".", 1)
        user_id = int(raw_id)
    except (ValueError, AttributeError):
        return None
    expected = _feed_token(user_id).split(".", 1)[1]
    return user_id if hmac.compare_digest(signature, expected) else None


def _ics_escape(value: str) -> str:
    return (
        (value or "")
        .replace("\\", "\\\\")
        .replace(";", "\\;")
        .replace(",", "\\,")
        .replace("\n", "\\n")
    )


def _ics_stamp(value: datetime) -> str:
    return value.strftime("%Y%m%dT%H%M%S")


@router.get("/feed-link")
def feed_link(
    request: Request,
    user: User = Depends(get_current_user),
):
    base = str(request.base_url).rstrip("/")
    token = _feed_token(user.id)
    return {"url": f"{base}/api/calendar/feed/{token}.ics", "token": token}


@router.get("/feed/{token}.ics")
def calendar_feed(token: str, db: Session = Depends(get_db)):
    user_id = _valid_feed_token(token)
    if user_id is None:
        raise HTTPException(status_code=404, detail="Feed not found")
    user = db.get(User, user_id)
    if not user:
        raise HTTPException(status_code=404, detail="Feed not found")
    today = user_today(user)
    data = calendar_range(
        start=today - timedelta(days=30),
        end=today + timedelta(days=180),
        user=user,
        db=db,
    )
    stamp = datetime.now(timezone.utc).strftime("%Y%m%dT%H%M%SZ")
    lines = [
        "BEGIN:VCALENDAR",
        "VERSION:2.0",
        "PRODID:-//LifeOS//Calendar Feed//EN",
        "CALSCALE:GREGORIAN",
        "X-WR-CALNAME:LifeOS",
    ]
    for item in data.get("items", []):
        day = item.get("date")
        if not day:
            continue
        start_value = item.get("start")
        uid = f"{item.get('source', 'item')}-{item.get('id')}-{item.get('key', '')}@lifeos"
        lines.append("BEGIN:VEVENT")
        lines.append(f"UID:{uid}")
        lines.append(f"DTSTAMP:{stamp}")
        lines.append(f"SUMMARY:{_ics_escape(str(item.get('title', '')))}")
        if item.get("all_day") or not start_value:
            lines.append(f"DTSTART;VALUE=DATE:{day.replace('-', '')}")
            next_day = (date.fromisoformat(day) + timedelta(days=1)).isoformat()
            lines.append(f"DTEND;VALUE=DATE:{next_day.replace('-', '')}")
        else:
            try:
                start_dt = datetime.fromisoformat(str(start_value))
            except ValueError:
                start_dt = datetime.combine(date.fromisoformat(day), time(9, 0))
            end_value = item.get("end")
            try:
                end_dt = (
                    datetime.fromisoformat(str(end_value))
                    if end_value
                    else start_dt + timedelta(minutes=30)
                )
            except ValueError:
                end_dt = start_dt + timedelta(minutes=30)
            lines.append(f"DTSTART:{_ics_stamp(start_dt)}")
            lines.append(f"DTEND:{_ics_stamp(end_dt)}")
        if item.get("category"):
            lines.append(f"CATEGORIES:{_ics_escape(str(item.get('category')))}")
        lines.append("END:VEVENT")
    lines.append("END:VCALENDAR")
    return Response(
        content="\r\n".join(lines) + "\r\n",
        media_type="text/calendar",
        headers={"Content-Disposition": "attachment; filename=lifeos.ics"},
    )
