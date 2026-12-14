from tests.conftest import create_task, register_user, today_iso

from datetime import date, timedelta


def test_weekly_and_monthly_reviews(client):
    register_user(client)
    today = date.fromisoformat(today_iso(client))
    task = create_task(client, title="Finish mock test", due_date=today.isoformat())
    assert client.post(f"/api/tasks/{task['id']}/complete").status_code == 200

    habit = client.post(
        "/api/habits", json={"name": "Revision", "category": "Learning", "frequency": "daily"}
    ).json()
    assert (
        client.post(
            f"/api/habits/{habit['id']}/logs", json={"date": today.isoformat(), "status": "completed"}
        ).status_code
        == 200
    )

    for period in ("week", "month"):
        response = client.get(f"/api/reviews/{period}")
        assert response.status_code == 200, response.text
        body = response.json()
        assert body["period"] == period
        assert body["tasks"]["completed"] >= 1
        assert body["habit_percent"] >= 0
        assert any(row["id"] == habit["id"] for row in body["habits"])
        assert isinstance(body["highlights"], list) and body["highlights"]
        assert body["start"] <= body["end"]


def test_month_review_window_is_30_days(client):
    register_user(client)
    body = client.get("/api/reviews/month").json()
    start = date.fromisoformat(body["start"])
    end = date.fromisoformat(body["end"])
    assert (end - start).days == 29
    assert body["study"]["target_minutes"] >= 0


def test_invalid_review_period_rejected(client):
    register_user(client)
    assert client.get("/api/reviews/year").status_code == 422
