from tests.conftest import register_user, today_iso, use_token


def test_habit_creation_logging_and_streak(client):
    register_user(client)
    today = today_iso(client)
    created = client.post(
        "/api/habits",
        json={"name": "Meditation", "category": "Health", "frequency": "daily"},
    )
    assert created.status_code == 201
    habit_id = created.json()["id"]

    log = client.post(
        f"/api/habits/{habit_id}/logs", json={"date": today, "status": "completed"}
    )
    assert log.status_code == 200, log.text
    assert log.json()["status"] == "completed"

    listing = client.get("/api/habits").json()
    item = next(h for h in listing["items"] if h["id"] == habit_id)
    assert item["stats"]["today_status"] == "completed"
    assert item["stats"]["current_streak"] >= 1
    assert listing["summary"]["completed_today"] == 1

    again = client.post(
        f"/api/habits/{habit_id}/logs", json={"date": today, "status": "skipped"}
    )
    assert again.status_code == 200
    item = next(h for h in client.get("/api/habits").json()["items"] if h["id"] == habit_id)
    assert item["stats"]["today_status"] == "skipped"
    assert len([lg for lg in item["logs"] if lg["date"] == today]) == 1


def test_habit_future_log_rejected_and_ownership(client):
    register_user(client)
    habit = client.post("/api/habits", json={"name": "Read"}).json()
    future = (__import__("datetime").date.fromisoformat(today_iso(client)) + __import__("datetime").timedelta(days=1)).isoformat()
    rejected = client.post(
        f"/api/habits/{habit['id']}/logs", json={"date": future, "status": "completed"}
    )
    assert rejected.status_code == 422

    _, token_b = register_user(client, email="b@example.com", name="B")
    use_token(client, token_b)
    assert client.patch(f"/api/habits/{habit['id']}", json={"name": "X"}).status_code == 404
    assert client.delete(f"/api/habits/{habit['id']}").status_code == 404


def test_routines_today_and_toggle(client):
    register_user(client)
    today = today_iso(client)
    import datetime as dt

    weekday = dt.date.fromisoformat(today).weekday()
    created = client.post(
        "/api/routines",
        json={
            "name": "Weekday routine",
            "weekdays": [weekday],
            "activities": [
                {"title": "Wake up", "start_time": "06:00", "end_time": "06:15"},
                {"title": "Study", "start_time": "08:00", "end_time": "10:00"},
            ],
        },
    )
    assert created.status_code == 201
    routine = created.json()
    assert len(routine["activities"]) == 2

    timeline = client.get("/api/routines/today").json()
    assert len(timeline["items"]) == 2
    activity_id = timeline["items"][0]["id"]
    toggled = client.post(
        f"/api/routines/activities/{activity_id}/toggle", json={"completed": True}
    )
    assert toggled.status_code == 200
    timeline = client.get("/api/routines/today").json()
    assert timeline["summary"]["completed"] == 1

    updated = client.patch(
        f"/api/routines/{routine['id']}",
        json={"activities": [{"id": routine["activities"][0]["id"], "title": "Wake up early", "start_time": "05:45", "end_time": "06:15"}]},
    )
    assert updated.status_code == 200
    assert len(updated.json()["activities"]) == 1


def test_habit_history_autofills_missed_and_respects_pause(client):
    from datetime import date, timedelta

    register_user(client)
    today = date.fromisoformat(today_iso(client))
    start = (today - timedelta(days=9)).isoformat()
    habit = client.post(
        "/api/habits",
        json={"name": "Walk", "frequency": "daily", "start_date": start},
    ).json()

    paused_until = (today - timedelta(days=7)).isoformat()
    patched = client.patch(
        f"/api/habits/{habit['id']}", json={"paused_until": paused_until}
    )
    assert patched.status_code == 200
    assert patched.json()["paused_until"] == paused_until

    history = client.get(
        f"/api/habits/{habit['id']}/history", params={"days": 30}
    ).json()
    statuses = {log["date"]: log["status"] for log in history["logs"]}

    assert (today - timedelta(days=7)).isoformat() not in statuses
    assert (today - timedelta(days=9)).isoformat() == start
    assert statuses.get(start) is None
    missed_day = (today - timedelta(days=4)).isoformat()
    assert statuses.get(missed_day) == "missed"

    client.post(
        f"/api/habits/{habit['id']}/logs",
        json={"date": missed_day, "status": "completed"},
    )
    client.post(
        f"/api/habits/{habit['id']}/logs",
        json={"date": today.isoformat(), "status": "completed"},
    )
    refreshed = client.get(
        f"/api/habits/{habit['id']}/history", params={"days": 30}
    ).json()
    refreshed_statuses = {log["date"]: log["status"] for log in refreshed["logs"]}
    assert refreshed_statuses[missed_day] == "completed"
    assert refreshed["stats"]["current_streak"] >= 1
