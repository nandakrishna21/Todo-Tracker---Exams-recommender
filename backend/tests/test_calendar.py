from datetime import datetime, timedelta, timezone

from tests.conftest import create_task, register_user, today_iso, use_token


def test_calendar_aggregates_all_sources(client):
    register_user(client)
    today = today_iso(client)
    create_task(client, title="Calendar task", due_date=today)
    event = client.post(
        "/api/calendar/events",
        json={
            "title": "Dentist",
            "category": "Personal",
            "start_at": f"{today}T10:00:00",
            "end_at": f"{today}T11:00:00",
        },
    )
    assert event.status_code == 201
    reminder = client.post(
        "/api/calendar/reminders",
        json={"title": "Pay bill", "remind_at": f"{today}T09:00:00"},
    )
    assert reminder.status_code == 201

    range_data = client.get("/api/calendar", params={"start": today, "end": today}).json()
    sources = {item["source"] for item in range_data["items"]}
    assert {"task", "event", "reminder"} <= sources

    patched = client.patch(
        f"/api/calendar/events/{event.json()['id']}", json={"title": "Dentist appointment"}
    )
    assert patched.json()["title"] == "Dentist appointment"
    deleted = client.delete(f"/api/calendar/events/{event.json()['id']}")
    assert deleted.status_code == 200


def test_due_reminders_and_completion(client):
    register_user(client)
    past = (datetime.now(timezone.utc) - timedelta(minutes=5)).isoformat()
    reminder = client.post(
        "/api/calendar/reminders", json={"title": "Due now", "remind_at": past}
    ).json()
    due = client.get("/api/calendar/reminders/due").json()
    assert any(item["id"] == reminder["id"] for item in due["items"])
    done = client.post(f"/api/calendar/reminders/{reminder['id']}/done")
    assert done.json()["is_done"] is True
    due_after = client.get("/api/calendar/reminders/due").json()
    assert all(item["id"] != reminder["id"] for item in due_after["items"])


def test_calendar_ownership(client):
    register_user(client)
    today = today_iso(client)
    event = client.post(
        "/api/calendar/events",
        json={"title": "Private event", "start_at": f"{today}T10:00:00"},
    ).json()
    _, token_b = register_user(client, email="b@example.com", name="B")
    use_token(client, token_b)
    assert client.patch(f"/api/calendar/events/{event['id']}", json={"title": "X"}).status_code == 404
    assert client.get("/api/calendar", params={"start": today, "end": today}).json()["items"] == []
