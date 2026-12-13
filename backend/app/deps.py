from __future__ import annotations

from datetime import date, datetime, timezone
from typing import Optional
from zoneinfo import ZoneInfo

from fastapi import Depends, HTTPException, Request
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy.orm import Session

from .config import settings
from .database import get_db
from .models import User
from .security import decode_access_token

bearer_scheme = HTTPBearer(auto_error=False)


def get_current_user(
    request: Request,
    credentials: Optional[HTTPAuthorizationCredentials] = Depends(bearer_scheme),
    db: Session = Depends(get_db),
) -> User:
    token: Optional[str] = None
    if credentials and credentials.scheme.lower() == "bearer":
        token = credentials.credentials
    if not token:
        token = request.cookies.get(settings.cookie_name)
    if not token:
        raise HTTPException(status_code=401, detail="Not authenticated")

    user_id = decode_access_token(token)
    if not user_id:
        raise HTTPException(status_code=401, detail="Invalid or expired session")

    user = db.get(User, user_id)
    if not user or not user.is_active:
        raise HTTPException(status_code=401, detail="Account unavailable")
    return user


def user_today(user: User) -> date:
    try:
        tz = ZoneInfo(user.timezone or "UTC")
    except Exception:
        tz = timezone.utc
    return datetime.now(tz).date()


def utcnow() -> datetime:
    return datetime.now(timezone.utc)


def owned_or_404(db: Session, model, obj_id: int, user: User, label: str = "Item"):
    obj = db.get(model, obj_id)
    if not obj or getattr(obj, "user_id", None) != user.id:
        raise HTTPException(status_code=404, detail=f"{label} not found")
    return obj
