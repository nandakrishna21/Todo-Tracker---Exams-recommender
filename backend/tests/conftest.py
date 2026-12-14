from __future__ import annotations

import os
from datetime import date, timedelta

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

os.environ.setdefault("SECRET_KEY", "test-secret-key-for-lifeos-tests-0123456789")
os.environ.setdefault("DATABASE_URL", "sqlite:///./.lifeos_test_startup.db")
os.environ["GEMINI_API_KEY"] = ""
os.environ["OPENROUTER_API_KEY"] = ""
os.environ["OLLAMA_BASE_URL"] = ""
os.environ["PUSH_VAPID_PUBLIC_KEY"] = ""
os.environ["PUSH_VAPID_PRIVATE_KEY"] = ""
os.environ["PUSH_CRON_SECRET"] = ""

from app.database import get_db  # noqa: E402
from app.main import app  # noqa: E402
from app.models import Base  # noqa: E402
from app.routers import auth as auth_router  # noqa: E402

engine = create_engine(
    "sqlite://",
    connect_args={"check_same_thread": False},
    poolclass=StaticPool,
)
TestingSession = sessionmaker(bind=engine, autocommit=False, autoflush=False)


def override_get_db():
    db = TestingSession()
    try:
        yield db
    finally:
        db.close()


app.dependency_overrides[get_db] = override_get_db


@pytest.fixture()
def client():
    Base.metadata.drop_all(bind=engine)
    Base.metadata.create_all(bind=engine)
    auth_router._attempts.clear()
    test_client = TestClient(app)
    yield test_client
    test_client.close()


def register_user(client: TestClient, email: str = "user@example.com", name: str = "Test User"):
    response = client.post(
        "/api/auth/register",
        json={
            "email": email,
            "full_name": name,
            "password": "Password123",
            "timezone": "Asia/Kolkata",
        },
    )
    assert response.status_code == 201, response.text
    token = response.cookies.get("lifeos_token") or client.cookies.get("lifeos_token")
    use_token(client, token)
    return response.json()["user"], token


def use_token(client: TestClient, token: str):
    client.headers["Authorization"] = f"Bearer {token}"


def today_iso(client: TestClient) -> str:
    return client.get("/api/dashboard").json()["date"]


def create_task(client: TestClient, **overrides):
    payload = {"title": "Sample task", "priority": "High", "category": "Personal"}
    payload.update(overrides)
    response = client.post("/api/tasks", json=payload)
    assert response.status_code == 201, response.text
    return response.json()
