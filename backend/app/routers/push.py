from __future__ import annotations

from datetime import datetime

from fastapi import APIRouter, Depends, Header, HTTPException
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from ..config import settings
from ..database import get_db
from ..deps import get_current_user, user_today
from ..models import PushSubscription, User
from ..services import push as push_service
from ..routers import calendar as calendar_router

router = APIRouter(prefix="/push", tags=["push"])


class SubscriptionIn(BaseModel):
    endpoint: str = Field(min_length=1, max_length=600)
    keys: dict = Field(default_factory=dict)
    expirationTime: int | None = None


class UnsubscribeIn(BaseModel):
    endpoint: str


@router.get("/vapid-key")
def vapid_key():
    return {
        "public_key": settings.push_vapid_public_key,
        "configured": push_service.configured(),
    }


@router.get("/status")
def status(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    count = (
        db.query(PushSubscription)
        .filter(PushSubscription.user_id == user.id)
        .count()
    )
    return {"subscribed": count > 0, "count": count, "configured": push_service.configured()}


@router.post("/subscribe")
def subscribe(
    payload: SubscriptionIn,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    existing = (
        db.query(PushSubscription)
        .filter(
            PushSubscription.user_id == user.id,
            PushSubscription.endpoint == payload.endpoint,
        )
        .first()
    )
    data = {"endpoint": payload.endpoint, "keys": payload.keys}
    if payload.expirationTime is not None:
        data["expirationTime"] = payload.expirationTime
    if existing:
        existing.data = data
    else:
        db.add(PushSubscription(user_id=user.id, endpoint=payload.endpoint, data=data))
    db.commit()
    return {"ok": True}


@router.post("/unsubscribe")
def unsubscribe(
    payload: UnsubscribeIn,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    db.query(PushSubscription).filter(
        PushSubscription.user_id == user.id,
        PushSubscription.endpoint == payload.endpoint,
    ).delete(synchronize_session=False)
    db.commit()
    return {"ok": True}


@router.post("/cron")
def cron(
    x_cron_secret: str = Header(default=""),
    db: Session = Depends(get_db),
):
    if not settings.push_cron_secret or x_cron_secret != settings.push_cron_secret:
        raise HTTPException(status_code=403, detail="Invalid cron secret")
    if not push_service.configured():
        return {"sent": 0, "users": 0, "detail": "Push is not configured"}

    user_ids = [
        row[0]
        for row in db.query(PushSubscription.user_id).distinct().all()
    ]
    total_sent = 0
    users_touched = 0
    for user_id in user_ids:
        user = db.get(User, user_id)
        if not user:
            continue
        due = calendar_router.due_reminders(user=user, db=db)
        result = push_service.notify_due_items(
            db, user, due.get("items", []), user_today(user)
        )
        if result["sent"]:
            users_touched += 1
            total_sent += result["sent"]
    return {"sent": total_sent, "users": users_touched, "checked_at": datetime.utcnow().isoformat()}
