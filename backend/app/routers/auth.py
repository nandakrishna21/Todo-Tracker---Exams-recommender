from __future__ import annotations

import time
from collections import defaultdict, deque

from fastapi import APIRouter, Depends, HTTPException, Request, Response, status
from sqlalchemy.orm import Session

from ..database import get_db
from ..deps import get_current_user
from ..models import User, UserPreference
from ..schemas import (
    ChangePasswordIn,
    LoginIn,
    PreferencesOut,
    RegisterIn,
    UserOut,
    UserUpdate,
)
from ..security import (
    clear_auth_cookies,
    create_access_token,
    decode_access_token_payload,
    hash_password,
    new_csrf_token,
    set_auth_cookies,
    verify_password,
)
from ..config import settings

router = APIRouter(prefix="/auth", tags=["auth"])

_attempts: dict[str, deque] = defaultdict(deque)


def _rate_limit(key: str, limit: int = 10, window: int = 300) -> None:
    now = time.time()
    bucket = _attempts[key]
    while bucket and now - bucket[0] > window:
        bucket.popleft()
    if len(bucket) >= limit:
        raise HTTPException(status_code=429, detail="Too many attempts. Please wait and try again.")
    bucket.append(now)


def _auth_payload(user: User, token: str | None = None) -> dict:
    prefs = user.preferences or UserPreference(user_id=user.id)
    payload = {
        "user": UserOut.model_validate(user).model_dump(),
        "preferences": PreferencesOut.model_validate(prefs).model_dump(),
    }
    if token:
        payload["access_token"] = token
    return payload


@router.post("/register", status_code=status.HTTP_201_CREATED)
def register(data: RegisterIn, request: Request, response: Response, db: Session = Depends(get_db)):
    _rate_limit(f"register:{request.client.host if request.client else 'unknown'}", 5, 600)
    email = data.email.lower().strip()
    if db.query(User).filter(User.email == email).first():
        raise HTTPException(status_code=409, detail="An account with this email already exists")
    if len(data.password) < 8 or data.password.isdigit() or data.password.isalpha():
        raise HTTPException(
            status_code=422,
            detail="Password must be at least 8 characters and include letters and numbers",
        )
    user = User(
        email=email,
        full_name=data.full_name.strip(),
        password_hash=hash_password(data.password),
        timezone=data.timezone or "Asia/Kolkata",
    )
    db.add(user)
    db.flush()
    db.add(UserPreference(user_id=user.id))
    db.commit()
    db.refresh(user)
    token = create_access_token(user.id)
    set_auth_cookies(response, token, new_csrf_token())
    return _auth_payload(user, token)


@router.post("/login")
def login(data: LoginIn, request: Request, response: Response, db: Session = Depends(get_db)):
    _rate_limit(f"login:{request.client.host if request.client else 'unknown'}", 10, 300)
    email = data.email.lower().strip()
    user = db.query(User).filter(User.email == email).first()
    if not user or not verify_password(data.password, user.password_hash):
        raise HTTPException(status_code=401, detail="Incorrect email or password")
    if not user.is_active:
        raise HTTPException(status_code=403, detail="Account is disabled")
    token = create_access_token(user.id)
    set_auth_cookies(response, token, new_csrf_token())
    return _auth_payload(user, token)


@router.post("/logout")
def logout(response: Response):
    clear_auth_cookies(response)
    return {"ok": True}


@router.post("/refresh")
def refresh(request: Request, response: Response, db: Session = Depends(get_db)):
    """Sliding session: exchange a valid (or just-expired) token for a fresh one."""
    token = ""
    authorization = request.headers.get("authorization", "")
    if authorization.lower().startswith("bearer "):
        token = authorization[7:].strip()
    if not token:
        token = request.cookies.get(settings.cookie_name, "")
    if not token:
        raise HTTPException(status_code=401, detail="Not authenticated")
    payload = decode_access_token_payload(token, verify_exp=False)
    if not payload:
        raise HTTPException(status_code=401, detail="Invalid session")
    exp = payload.get("exp")
    if exp is not None and int(exp) < int(time.time()) - 7 * 86400:
        raise HTTPException(status_code=401, detail="Session expired. Please sign in again.")
    try:
        user_id = int(payload["sub"])
    except (KeyError, ValueError):
        raise HTTPException(status_code=401, detail="Invalid session")
    user = db.get(User, user_id)
    if not user or not user.is_active:
        raise HTTPException(status_code=401, detail="Account unavailable")
    new_token = create_access_token(user.id)
    set_auth_cookies(response, new_token, new_csrf_token())
    return _auth_payload(user, new_token)


@router.get("/me")
def me(user: User = Depends(get_current_user)):
    return _auth_payload(user)


@router.patch("/me")
def update_me(
    data: UserUpdate,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    for field, value in data.model_dump(exclude_unset=True).items():
        if value is not None:
            setattr(user, field, value)
    db.commit()
    db.refresh(user)
    return _auth_payload(user)


@router.post("/change-password")
def change_password(
    data: ChangePasswordIn,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    if not verify_password(data.current_password, user.password_hash):
        raise HTTPException(status_code=400, detail="Current password is incorrect")
    if len(data.new_password) < 8 or data.new_password.isdigit() or data.new_password.isalpha():
        raise HTTPException(
            status_code=422,
            detail="New password must be at least 8 characters and include letters and numbers",
        )
    user.password_hash = hash_password(data.new_password)
    db.commit()
    return {"ok": True}
