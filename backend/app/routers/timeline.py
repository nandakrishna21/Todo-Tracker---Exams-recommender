from __future__ import annotations

from datetime import date, datetime, timedelta, timezone
from typing import Literal, Optional

from fastapi import APIRouter, Depends, Header, HTTPException, Query
from pydantic import BaseModel, Field
from sqlalchemy import func, or_
from sqlalchemy.orm import Session

from ..config import settings
from ..database import get_db
from ..deps import get_current_user, owned_or_404, user_today
from ..models import JobApplication, Task, TimelineChannel, TimelineEntry, User
from ..services import youtube
from ..services.youtube import DEFAULT_KEYWORDS, YouTubeError

router = APIRouter(prefix="/timeline", tags=["timeline"])

REFRESH_TTL = timedelta(minutes=30)


class ChannelIn(BaseModel):
    channel: str = Field(min_length=1, max_length=400)
    name: str = ""
    filter_mode: Literal["all", "keywords"] = "keywords"
    keywords: list[str] = Field(default_factory=list)
    is_active: bool = True


class ChannelUpdate(BaseModel):
    name: Optional[str] = None
    filter_mode: Optional[Literal["all", "keywords"]] = None
    keywords: Optional[list[str]] = None
    is_active: Optional[bool] = None


class EntryIn(BaseModel):
    title: str = Field(min_length=1, max_length=300)
    url: str = ""
    summary: str = ""
    published_at: Optional[date] = None
    tags: list[str] = Field(default_factory=list)


class EntryUpdate(BaseModel):
    title: Optional[str] = None
    summary: Optional[str] = None
    tags: Optional[list[str]] = None
    is_read: Optional[bool] = None
    is_saved: Optional[bool] = None


class EntryTaskIn(BaseModel):
    category: str = "Government Exams"
    priority: str = "Medium"


class EntryJobIn(BaseModel):
    company: str = ""
    job_title: str = ""
    location: str = ""


class PipelineIn(BaseModel):
    company: str = ""
    job_title: str = ""
    location: str = ""
    apply_by: Optional[date] = None


def _naive(value: Optional[datetime]) -> Optional[datetime]:
    if value is None or value.tzinfo is None:
        return value
    return value.astimezone(timezone.utc).replace(tzinfo=None)


def _channel_dict(channel: TimelineChannel) -> dict:
    return {
        "id": channel.id,
        "name": channel.name,
        "channel_id": channel.channel_id,
        "handle": channel.handle,
        "filter_mode": channel.filter_mode,
        "keywords": channel.keywords or [],
        "is_active": channel.is_active,
        "last_checked_at": channel.last_checked_at,
        "last_error": channel.last_error,
    }


def _entry_dict(entry: TimelineEntry) -> dict:
    return {
        "id": entry.id,
        "source": entry.source,
        "title": entry.title,
        "url": entry.url,
        "summary": entry.summary,
        "published_at": entry.published_at,
        "is_read": entry.is_read,
        "is_saved": entry.is_saved,
        "tags": entry.tags or [],
        "channel_id": entry.channel_id,
        "channel_name": entry.channel.name if entry.channel else "",
        "created_at": entry.created_at,
    }


@router.get("")
def list_entries(
    status: Literal["all", "unread", "saved"] = "all",
    q: str = "",
    channel_id: int | None = None,
    limit: int = Query(50, ge=1, le=200),
    offset: int = Query(0, ge=0),
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    query = db.query(TimelineEntry).filter(TimelineEntry.user_id == user.id)
    if channel_id:
        query = query.filter(TimelineEntry.channel_id == channel_id)
    if status == "unread":
        query = query.filter(TimelineEntry.is_read.is_(False))
    elif status == "saved":
        query = query.filter(TimelineEntry.is_saved.is_(True))
    if q.strip():
        needle = f"%{q.strip()}%"
        query = query.filter(
            or_(TimelineEntry.title.ilike(needle), TimelineEntry.summary.ilike(needle))
        )
    total = query.count()
    rows = (
        query.order_by(TimelineEntry.published_at.desc().nullslast(), TimelineEntry.id.desc())
        .offset(offset)
        .limit(limit)
        .all()
    )
    unread = (
        db.query(func.count(TimelineEntry.id))
        .filter(TimelineEntry.user_id == user.id, TimelineEntry.is_read.is_(False))
        .scalar()
        or 0
    )
    saved = (
        db.query(func.count(TimelineEntry.id))
        .filter(TimelineEntry.user_id == user.id, TimelineEntry.is_saved.is_(True))
        .scalar()
        or 0
    )
    return {"items": [_entry_dict(row) for row in rows], "total": total, "unread": unread, "saved": saved}


@router.post("")
def create_entry(
    payload: EntryIn,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    published = (
        datetime.combine(payload.published_at, datetime.min.time())
        if payload.published_at
        else datetime.combine(user_today(user), datetime.min.time())
    )
    entry = TimelineEntry(
        user_id=user.id,
        source="manual",
        title=payload.title.strip()[:300],
        url=payload.url.strip()[:600],
        summary=payload.summary.strip(),
        published_at=published,
        tags=[tag.strip() for tag in payload.tags if tag.strip()][:12],
    )
    db.add(entry)
    db.commit()
    db.refresh(entry)
    return _entry_dict(entry)


@router.get("/channels")
def list_channels(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    rows = (
        db.query(TimelineChannel)
        .filter(TimelineChannel.user_id == user.id)
        .order_by(TimelineChannel.name.asc(), TimelineChannel.id.asc())
        .all()
    )
    return {"items": [_channel_dict(row) for row in rows]}


@router.post("/channels")
def follow_channel(
    payload: ChannelIn,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    try:
        channel_id = youtube.resolve_channel_id(payload.channel)
    except YouTubeError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    existing = (
        db.query(TimelineChannel)
        .filter(TimelineChannel.user_id == user.id, TimelineChannel.channel_id == channel_id)
        .first()
    )
    if existing:
        raise HTTPException(status_code=409, detail="You already follow this channel")
    keywords = [k.strip() for k in payload.keywords if k.strip()]
    if payload.filter_mode == "keywords" and not keywords:
        keywords = list(DEFAULT_KEYWORDS)
    channel = TimelineChannel(
        user_id=user.id,
        name=payload.name.strip()[:160] or youtube.extract_handle(payload.channel) or channel_id,
        channel_id=channel_id,
        handle=youtube.extract_handle(payload.channel),
        filter_mode=payload.filter_mode,
        keywords=keywords[:30],
        is_active=payload.is_active,
    )
    db.add(channel)
    db.commit()
    db.refresh(channel)
    return _channel_dict(channel)


@router.post("/cron")
def timeline_cron(
    x_cron_secret: str = Header(default=""),
    db: Session = Depends(get_db),
):
    """Scheduled feed refresh for every user (GitHub Actions cron).

    Uses the same PUSH_CRON_SECRET as the push-reminder cron.
    """
    if not settings.push_cron_secret or x_cron_secret != settings.push_cron_secret:
        raise HTTPException(status_code=403, detail="Invalid cron secret")
    user_ids = [
        row[0]
        for row in db.query(TimelineChannel.user_id)
        .filter(TimelineChannel.is_active.is_(True))
        .distinct()
        .all()
    ]
    total_added = 0
    for user_id in user_ids:
        user = db.get(User, user_id)
        if not user:
            continue
        result = refresh_timeline(force=False, user=user, db=db)
        total_added += int(result.get("added") or 0)
    return {"added": total_added, "users": len(user_ids)}


@router.patch("/channels/{channel_row_id}")
def update_channel(
    channel_row_id: int,
    payload: ChannelUpdate,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    channel = owned_or_404(db, TimelineChannel, channel_row_id, user, "Channel")
    if payload.name is not None:
        channel.name = payload.name.strip()[:160]
    if payload.filter_mode is not None:
        channel.filter_mode = payload.filter_mode
    if payload.keywords is not None:
        channel.keywords = [k.strip() for k in payload.keywords if k.strip()][:30]
    if payload.is_active is not None:
        channel.is_active = payload.is_active
    db.commit()
    db.refresh(channel)
    return _channel_dict(channel)


@router.delete("/channels/{channel_row_id}")
def unfollow_channel(
    channel_row_id: int,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    channel = owned_or_404(db, TimelineChannel, channel_row_id, user, "Channel")
    db.query(TimelineEntry).filter(
        TimelineEntry.user_id == user.id, TimelineEntry.channel_id == channel.id
    ).delete(synchronize_session=False)
    db.delete(channel)
    db.commit()
    return {"ok": True}


@router.post("/refresh")
def refresh_timeline(
    force: bool = False,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    channels = (
        db.query(TimelineChannel)
        .filter(TimelineChannel.user_id == user.id, TimelineChannel.is_active.is_(True))
        .all()
    )
    now = youtube.utcnow()
    report = []
    added_total = 0
    for channel in channels:
        last = _naive(channel.last_checked_at)
        if not force and last and now - last < REFRESH_TTL:
            report.append({"id": channel.id, "name": channel.name, "added": 0, "skipped": "cached"})
            continue
        added = 0
        try:
            videos = youtube.fetch_channel_videos(channel.channel_id)
            known = {
                row.external_id
                for row in db.query(TimelineEntry.external_id)
                .filter(
                    TimelineEntry.user_id == user.id,
                    TimelineEntry.channel_id == channel.id,
                )
                .all()
                if row.external_id
            }
            known_urls = {
                row.url
                for row in db.query(TimelineEntry.url)
                .filter(TimelineEntry.user_id == user.id, TimelineEntry.channel_id == channel.id)
                .all()
                if row.url
            }
            for video in videos[:25]:
                if video["external_id"] and video["external_id"] in known:
                    continue
                if video["url"] and video["url"] in known_urls:
                    continue
                if channel.filter_mode == "keywords" and not youtube.matches_keywords(
                    video["title"], channel.keywords or []
                ):
                    continue
                entry = TimelineEntry(
                    user_id=user.id,
                    channel_id=channel.id,
                    source="youtube",
                    external_id=video["external_id"][:64],
                    title=video["title"],
                    url=video["url"][:600],
                    published_at=_naive(video["published_at"]),
                )
                db.add(entry)
                added += 1
                if video["external_id"]:
                    known.add(video["external_id"])
                if video["url"]:
                    known_urls.add(video["url"])
            channel.last_error = ""
            added_total += added
            report.append({"id": channel.id, "name": channel.name, "added": added})
        except YouTubeError as exc:
            channel.last_error = str(exc)[:300]
            report.append({"id": channel.id, "name": channel.name, "added": 0, "error": str(exc)})
        channel.last_checked_at = now
    db.commit()
    return {"added": added_total, "channels": report, "checked_at": now}


@router.patch("/{entry_id}")
def update_entry(
    entry_id: int,
    payload: EntryUpdate,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    entry = owned_or_404(db, TimelineEntry, entry_id, user, "Entry")
    if payload.title is not None and entry.source == "manual":
        entry.title = payload.title.strip()[:300] or entry.title
    if payload.summary is not None and entry.source == "manual":
        entry.summary = payload.summary.strip()
    if payload.tags is not None:
        entry.tags = [tag.strip() for tag in payload.tags if tag.strip()][:12]
    if payload.is_read is not None:
        entry.is_read = payload.is_read
    if payload.is_saved is not None:
        entry.is_saved = payload.is_saved
    db.commit()
    db.refresh(entry)
    return _entry_dict(entry)


@router.delete("/{entry_id}")
def delete_entry(
    entry_id: int,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    entry = owned_or_404(db, TimelineEntry, entry_id, user, "Entry")
    db.delete(entry)
    db.commit()
    return {"ok": True}


@router.post("/{entry_id}/job")
def entry_to_job(
    entry_id: int,
    payload: Optional[EntryJobIn] = None,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    entry = owned_or_404(db, TimelineEntry, entry_id, user, "Entry")
    options = payload or EntryJobIn()
    job = JobApplication(
        user_id=user.id,
        company=(options.company or entry.channel_name or "Unknown")[:200],
        job_title=(options.job_title or entry.title)[:200],
        location=options.location[:160],
        job_url=entry.url,
        application_date=user_today(user),
        status="Interested",
        notes=entry.summary,
    )
    entry.is_read = True
    db.add(job)
    db.commit()
    db.refresh(job)
    return {"ok": True, "job_id": job.id}


@router.post("/{entry_id}/pipeline")
def entry_pipeline(
    entry_id: int,
    payload: Optional[PipelineIn] = None,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """One tap: job application + apply task + reminder the day before."""
    entry = owned_or_404(db, TimelineEntry, entry_id, user, "Entry")
    options = payload or PipelineIn()
    job = JobApplication(
        user_id=user.id,
        company=(options.company or entry.channel_name or "Unknown")[:200],
        job_title=(options.job_title or entry.title)[:200],
        location=options.location[:160],
        job_url=entry.url,
        application_date=user_today(user),
        status="Interested",
        notes=entry.summary,
    )
    db.add(job)
    db.flush()
    remind_at = None
    if options.apply_by:
        remind_at = datetime.combine(
            options.apply_by - timedelta(days=1), datetime.min.time()
        ).replace(hour=9)
    task = Task(
        user_id=user.id,
        title=f"Apply: {job.company} — {job.job_title}"[:300],
        description="\n".join(
            part
            for part in [
                entry.summary,
                entry.url,
                f"Apply by: {options.apply_by.isoformat()}" if options.apply_by else "",
            ]
            if part
        ),
        category="IT Career",
        priority="High",
        due_date=options.apply_by,
        reminder_at=remind_at,
        job_application_id=job.id,
        status="Not Started",
    )
    entry.is_read = True
    entry.is_saved = True
    db.add(task)
    db.commit()
    db.refresh(job)
    db.refresh(task)
    return {"ok": True, "job_id": job.id, "task_id": task.id}


@router.post("/{entry_id}/task")
def entry_to_task(
    entry_id: int,
    payload: Optional[EntryTaskIn] = None,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    entry = owned_or_404(db, TimelineEntry, entry_id, user, "Entry")
    options = payload or EntryTaskIn()
    category = options.category if options.category in {
        "Personal",
        "Work",
        "Government Exams",
        "IT Career",
        "Learning",
        "Health",
        "Fitness",
        "Finance",
        "Family",
        "Other",
    } else "Government Exams"
    priority = options.priority if options.priority in {"Critical", "High", "Medium", "Low"} else "Medium"
    task = Task(
        user_id=user.id,
        title=entry.title[:300],
        description="\n".join(part for part in [entry.summary, entry.url] if part),
        category=category,
        priority=priority,
        status="Not Started",
    )
    entry.is_read = True
    db.add(task)
    db.commit()
    db.refresh(task)
    return {"ok": True, "task_id": task.id}
