from datetime import datetime, timedelta, timezone

import jwt
from tests.conftest import register_user

from app.config import settings


def _expired_token(user_id: int, days_ago: int) -> str:
    now = datetime.now(timezone.utc)
    payload = {
        "sub": str(user_id),
        "iat": now - timedelta(days=days_ago + 1),
        "exp": now - timedelta(days=days_ago),
    }
    return jwt.encode(payload, settings.secret_key, algorithm="HS256")


def test_refresh_issues_new_token(client):
    user, _ = register_user(client)
    response = client.post("/api/auth/refresh")
    assert response.status_code == 200, response.text
    body = response.json()
    assert body["access_token"]
    assert body["user"]["id"] == user["id"]


def test_refresh_accepts_recently_expired_token(client):
    user, _ = register_user(client)
    client.headers["Authorization"] = f"Bearer {_expired_token(user['id'], 1)}"
    response = client.post("/api/auth/refresh")
    assert response.status_code == 200, response.text
    assert response.json()["access_token"]


def test_refresh_rejects_long_expired_token(client):
    user, _ = register_user(client)
    client.headers["Authorization"] = f"Bearer {_expired_token(user['id'], 30)}"
    response = client.post("/api/auth/refresh")
    assert response.status_code == 401


def test_refresh_rejects_garbage(client):
    register_user(client)
    client.headers["Authorization"] = "Bearer not-a-token"
    assert client.post("/api/auth/refresh").status_code == 401
