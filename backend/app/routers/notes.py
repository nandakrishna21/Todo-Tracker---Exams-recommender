from __future__ import annotations

from datetime import date

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy import or_
from sqlalchemy.orm import Session

from ..constants import NOTE_CATEGORIES, check_choice
from ..database import get_db
from ..deps import get_current_user, owned_or_404, user_today
from ..models import JournalEntry, Note, User
from ..schemas import JournalIn, NoteCreate, NoteUpdate
from ..serializers import note_dict

router = APIRouter(prefix="/notes", tags=["notes"])


def _journal_dict(entry: JournalEntry) -> dict:
    return {
        "id": entry.id,
        "entry_date": entry.entry_date,
        "achievements": entry.achievements,
        "challenges": entry.challenges,
        "lessons": entry.lessons,
        "tomorrow_priorities": entry.tomorrow_priorities,
        "updated_at": entry.updated_at,
    }


@router.get("")
def list_notes(
    search: str = "",
    category: str = "",
    tag: str = "",
    pinned: bool | None = None,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    query = db.query(Note).filter(Note.user_id == user.id)
    if search:
        needle = f"%{search.strip()}%"
        query = query.filter(or_(Note.title.ilike(needle), Note.content.ilike(needle)))
    if category:
        query = query.filter(Note.category == category)
    if pinned is not None:
        query = query.filter(Note.is_pinned.is_(pinned))
    rows = query.order_by(Note.is_pinned.desc(), Note.updated_at.desc()).limit(500).all()
    items = [note_dict(n) for n in rows]
    if tag:
        items = [n for n in items if tag in n["tags"]]
    return {"items": items}


@router.post("", status_code=201)
def create_note(
    data: NoteCreate,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    check_choice(data.category, NOTE_CATEGORIES, "category")
    note = Note(user_id=user.id, **data.model_dump())
    db.add(note)
    db.commit()
    db.refresh(note)
    return note_dict(note)


# --------------------------------------------------------------------- journal
@router.get("/journal")
def get_journal(
    entry_date: date | None = None,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    target = entry_date or user_today(user)
    entry = (
        db.query(JournalEntry)
        .filter(JournalEntry.user_id == user.id, JournalEntry.entry_date == target)
        .first()
    )
    if not entry:
        return {
            "entry_date": target,
            "achievements": "",
            "challenges": "",
            "lessons": "",
            "tomorrow_priorities": "",
            "id": None,
        }
    return _journal_dict(entry)


@router.put("/journal")
def upsert_journal(
    data: JournalIn,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    target = data.entry_date or user_today(user)
    entry = (
        db.query(JournalEntry)
        .filter(JournalEntry.user_id == user.id, JournalEntry.entry_date == target)
        .first()
    )
    if not entry:
        entry = JournalEntry(user_id=user.id, entry_date=target)
        db.add(entry)
    entry.achievements = data.achievements
    entry.challenges = data.challenges
    entry.lessons = data.lessons
    entry.tomorrow_priorities = data.tomorrow_priorities
    db.commit()
    db.refresh(entry)
    return _journal_dict(entry)


@router.get("/journal/history")
def journal_history(
    limit: int = Query(default=30, ge=1, le=180),
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    rows = (
        db.query(JournalEntry)
        .filter(JournalEntry.user_id == user.id)
        .order_by(JournalEntry.entry_date.desc())
        .limit(limit)
        .all()
    )
    return {"items": [_journal_dict(e) for e in rows]}


@router.get("/{note_id}")
def get_note(
    note_id: int,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    note = owned_or_404(db, Note, note_id, user, "Note")
    return note_dict(note)


@router.patch("/{note_id}")
def update_note(
    note_id: int,
    data: NoteUpdate,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    note = owned_or_404(db, Note, note_id, user, "Note")
    changes = data.model_dump(exclude_unset=True)
    if "category" in changes and changes["category"]:
        check_choice(changes["category"], NOTE_CATEGORIES, "category")
    for field, value in changes.items():
        setattr(note, field, value)
    db.commit()
    db.refresh(note)
    return note_dict(note)


@router.post("/{note_id}/pin")
def toggle_pin(
    note_id: int,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    note = owned_or_404(db, Note, note_id, user, "Note")
    note.is_pinned = not note.is_pinned
    db.commit()
    return {"ok": True, "is_pinned": note.is_pinned}


@router.delete("/{note_id}")
def delete_note(
    note_id: int,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    note = owned_or_404(db, Note, note_id, user, "Note")
    db.delete(note)
    db.commit()
    return {"ok": True}
