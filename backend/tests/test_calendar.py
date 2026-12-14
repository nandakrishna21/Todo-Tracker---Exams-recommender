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


def test_due_uses_lead_time_and_covers_habits_events_exams(client):
    from zoneinfo import ZoneInfo

    register_user(client)
    today = today_iso(client)
    now_local = datetime.now(ZoneInfo("Asia/Kolkata")).replace(tzinfo=None)
    soon = (now_local + timedelta(minutes=10)).isoformat()
    far = (now_local + timedelta(hours=3)).isoformat()

    soon_reminder = client.post(
        "/api/calendar/reminders", json={"title": "Soon", "remind_at": soon}
    ).json()
    far_reminder = client.post(
        "/api/calendar/reminders", json={"title": "Far", "remind_at": far}
    ).json()
    items = client.get("/api/calendar/reminders/due").json()["items"]
    reminder_ids = {item["id"] for item in items if item["source"] == "reminder"}
    assert soon_reminder["id"] in reminder_ids
    assert far_reminder["id"] not in reminder_ids
    assert all(item["key"] for item in items)

    habit = client.post(
        "/api/habits", json={"name": "Stretch", "reminder_at": soon}
    ).json()
    items = client.get("/api/calendar/reminders/due").json()["items"]
    assert any(item["source"] == "habit" and item["id"] == habit["id"] for item in items)
    client.post(
        f"/api/habits/{habit['id']}/logs", json={"date": today, "status": "completed"}
    )
    items = client.get("/api/calendar/reminders/due").json()["items"]
    assert not any(item["source"] == "habit" and item["id"] == habit["id"] for item in items)

    event = client.post(
        "/api/calendar/events",
        json={"title": "Call", "start_at": soon, "reminder_at": soon},
    ).json()
    items = client.get("/api/calendar/reminders/due").json()["items"]
    assert any(item["source"] == "event" and item["id"] == event["id"] for item in items)

    exam = client.post("/api/exams", json={"name": "SSC CGL", "exam_date": today}).json()
    items = client.get("/api/calendar/reminders/due").json()["items"]
    assert any(item["source"] == "exam" and item["related_id"] == exam["id"] for item in items)


def test_due_alerts_tasks_without_reminder_when_deadline_reached(client):
    register_user(client)
    today = today_iso(client)
    due = create_task(client, title="Submit form", due_date=today)
    overdue = create_task(
        client, title="Missed deadline", due_date=(datetime.fromisoformat(today) - timedelta(days=1)).date().isoformat()
    )
    items = client.get("/api/calendar/reminders/due").json()["items"]
    by_key = {item["key"]: item for item in items}
    assert f"task-due-{due['id']}" in by_key
    assert by_key[f"task-due-{due['id']}"]["title"].startswith("Due today:")
    assert f"task-due-{overdue['id']}" in by_key
    assert by_key[f"task-due-{overdue['id']}"]["title"].startswith("Overdue:")

    client.post(f"/api/tasks/{due['id']}/complete")
    items = client.get("/api/calendar/reminders/due").json()["items"]
    assert not any(item["key"] == f"task-due-{due['id']}" for item in items)


def test_snooze_moves_reminder(client):
    from zoneinfo import ZoneInfo

    register_user(client)
    now_local = datetime.now(ZoneInfo("Asia/Kolkata")).replace(tzinfo=None)
    reminder = client.post(
        "/api/calendar/reminders",
        json={"title": "Snooze me", "remind_at": (now_local - timedelta(minutes=5)).isoformat()},
    ).json()

    snoozed = client.post(
        "/api/calendar/reminders/snooze",
        json={"source": "reminder", "id": reminder["id"], "minutes": 30},
    )
    assert snoozed.status_code == 200

    items = client.get("/api/calendar/reminders/due").json()["items"]
    assert not any(item["id"] == reminder["id"] for item in items if item["source"] == "reminder")

    invalid = client.post(
        "/api/calendar/reminders/snooze",
        json={"source": "nonsense", "id": reminder["id"], "minutes": 10},
    )
    assert invalid.status_code == 422
