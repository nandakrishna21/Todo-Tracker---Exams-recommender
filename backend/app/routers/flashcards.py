from __future__ import annotations

from datetime import timedelta
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from ..database import get_db
from ..deps import get_current_user, owned_or_404, user_today
from ..models import ExamTopic, Flashcard, User

router = APIRouter(prefix="/flashcards", tags=["flashcards"])


class FlashcardIn(BaseModel):
    front: str = Field(min_length=1, max_length=600)
    back: str = ""
    topic_id: Optional[int] = None
    tags: list[str] = Field(default_factory=list)


class FlashcardUpdate(BaseModel):
    front: Optional[str] = None
    back: Optional[str] = None
    tags: Optional[list[str]] = None


class ReviewIn(BaseModel):
    grade: int = Field(ge=0, le=5)


class FromTopicIn(BaseModel):
    topic_id: int


def _dict(card: Flashcard) -> dict:
    return {
        "id": card.id,
        "topic_id": card.topic_id,
        "exam_id": card.exam_id,
        "front": card.front,
        "back": card.back,
        "ease": card.ease,
        "interval_days": card.interval_days,
        "repetitions": card.repetitions,
        "lapses": card.lapses,
        "due_date": card.due_date,
        "tags": card.tags or [],
    }


@router.get("")
def list_cards(
    due: bool = False,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    query = db.query(Flashcard).filter(Flashcard.user_id == user.id)
    if due:
        query = query.filter(Flashcard.due_date <= user_today(user))
    rows = query.order_by(Flashcard.due_date.asc(), Flashcard.id.asc()).limit(500).all()
    due_count = (
        db.query(Flashcard)
        .filter(Flashcard.user_id == user.id, Flashcard.due_date <= user_today(user))
        .count()
    )
    return {"items": [_dict(row) for row in rows], "due_count": due_count}


@router.post("", status_code=201)
def create_card(
    payload: FlashcardIn,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    topic = None
    if payload.topic_id:
        topic = owned_or_404(db, ExamTopic, payload.topic_id, user, "Topic")
    card = Flashcard(
        user_id=user.id,
        topic_id=topic.id if topic else None,
        exam_id=topic.exam_id if topic else None,
        front=payload.front.strip(),
        back=payload.back,
        due_date=user_today(user),
        tags=[tag.strip() for tag in payload.tags if tag.strip()][:12],
    )
    db.add(card)
    db.commit()
    db.refresh(card)
    return _dict(card)


@router.post("/from-topic", status_code=201)
def card_from_topic(
    payload: FromTopicIn,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    topic = owned_or_404(db, ExamTopic, payload.topic_id, user, "Topic")
    back = topic.notes.strip() or f"Revise '{topic.name}' from your {topic.learning_status} notes."
    card = Flashcard(
        user_id=user.id,
        topic_id=topic.id,
        exam_id=topic.exam_id,
        front=f"Explain: {topic.name}",
        back=back,
        due_date=user_today(user),
        tags=["from-topic"],
    )
    db.add(card)
    db.commit()
    db.refresh(card)
    return _dict(card)


@router.patch("/{card_id}")
def update_card(
    card_id: int,
    payload: FlashcardUpdate,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    card = owned_or_404(db, Flashcard, card_id, user, "Flashcard")
    if payload.front is not None:
        card.front = payload.front.strip()[:600]
    if payload.back is not None:
        card.back = payload.back
    if payload.tags is not None:
        card.tags = [tag.strip() for tag in payload.tags if tag.strip()][:12]
    db.commit()
    db.refresh(card)
    return _dict(card)


@router.delete("/{card_id}")
def delete_card(
    card_id: int,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    card = owned_or_404(db, Flashcard, card_id, user, "Flashcard")
    db.delete(card)
    db.commit()
    return {"ok": True}


@router.post("/{card_id}/review")
def review_card(
    card_id: int,
    payload: ReviewIn,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Simplified SM-2 scheduling. Grade: 0=again, 3=hard, 4=good, 5=easy."""
    card = owned_or_404(db, Flashcard, card_id, user, "Flashcard")
    today = user_today(user)
    grade = payload.grade
    if grade < 3:
        card.repetitions = 0
        card.interval_days = 0
        card.lapses += 1
        card.due_date = today
    else:
        card.ease = max(1.3, card.ease + (0.1 - (5 - grade) * (0.08 + (5 - grade) * 0.02)))
        if card.repetitions == 0:
            card.interval_days = 1
        elif card.repetitions == 1:
            card.interval_days = 6
        else:
            card.interval_days = max(1, round(card.interval_days * card.ease))
        card.repetitions += 1
        card.due_date = today + timedelta(days=card.interval_days)
    db.commit()
    db.refresh(card)
    return _dict(card)
