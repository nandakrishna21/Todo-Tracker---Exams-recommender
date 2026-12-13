from datetime import timedelta

from tests.conftest import create_task, register_user, today_iso, use_token


def test_task_crud_and_views(client):
    register_user(client)
    today = today_iso(client)
    task = create_task(client, title="Finish reasoning set", due_date=today)
    assert task["status"] == "Not Started"

    today_view = client.get("/api/tasks", params={"view": "today"}).json()
    assert any(t["id"] == task["id"] for t in today_view["items"])

    completed = client.post(f"/api/tasks/{task['id']}/complete")
    assert completed.status_code == 200
    body = completed.json()["task"]
    assert body["status"] == "Completed"
    assert body["completed_at"] is not None

    completed_view = client.get("/api/tasks", params={"view": "completed"}).json()
    assert completed_view["total"] == 1

    reopened = client.post(f"/api/tasks/{task['id']}/reopen")
    assert reopened.json()["status"] == "Not Started"


def test_overdue_and_search_filters(client):
    register_user(client)
    today = today_iso(client)
    overdue_date = (__import__("datetime").date.fromisoformat(today) - timedelta(days=2)).isoformat()
    create_task(client, title="Overdue report", due_date=overdue_date, category="Work")
    create_task(client, title="Read chapter", due_date=today, category="Learning")

    overdue = client.get("/api/tasks", params={"view": "overdue"}).json()
    assert overdue["total"] == 1
    assert overdue["items"][0]["title"] == "Overdue report"

    found = client.get("/api/tasks", params={"search": "chapter"}).json()
    assert found["total"] == 1
    filtered = client.get("/api/tasks", params={"category": "Work"}).json()
    assert filtered["total"] == 1


def test_subtasks_postpone_duplicate_bulk(client):
    register_user(client)
    today = today_iso(client)
    task = create_task(client, title="Prepare application", due_date=today)

    sub = client.post(
        f"/api/tasks/{task['id']}/subtasks", json={"title": "Update resume"}
    )
    assert sub.status_code == 201
    sid = sub.json()["id"]
    done = client.patch(f"/api/tasks/subtasks/{sid}", json={"is_done": True})
    assert done.json()["is_done"] is True

    detail = client.get(f"/api/tasks/{task['id']}").json()
    assert len(detail["subtasks"]) == 1

    postponed = client.post(f"/api/tasks/{task['id']}/postpone", json={"days": 2})
    assert postponed.json()["due_date"] != today

    clone = client.post(f"/api/tasks/{task['id']}/duplicate")
    assert clone.status_code == 201
    assert clone.json()["title"].endswith("(copy)")

    bulk = client.post(
        "/api/tasks/bulk",
        json={"ids": [task["id"], clone.json()["id"]], "action": "complete"},
    )
    assert bulk.status_code == 200
    history = client.get(f"/api/tasks/{task['id']}/history").json()
    assert any(row["action"] == "completed" for row in history)


def test_recurring_task_creates_next_occurrence(client):
    register_user(client)
    today = today_iso(client)
    task = create_task(client, title="Daily revision", due_date=today, recurrence="daily")
    result = client.post(f"/api/tasks/{task['id']}/complete").json()
    assert result["next_task"] is not None
    expected = (__import__("datetime").date.fromisoformat(today) + timedelta(days=1)).isoformat()
    assert result["next_task"]["due_date"] == expected
    assert result["next_task"]["status"] == "Not Started"


def test_task_validation_and_ownership(client):
    user_a, token_a = register_user(client)
    use_token(client, token_a)
    task = create_task(client, title="Private A")
    empty = client.post("/api/tasks", json={"title": "   "})
    assert empty.status_code == 422
    bad_priority = client.post("/api/tasks", json={"title": "X", "priority": "Urgent"})
    assert bad_priority.status_code == 422

    _, token_b = register_user(client, email="b@example.com", name="User B")
    use_token(client, token_b)
    assert client.get(f"/api/tasks/{task['id']}").status_code == 404
    assert client.patch(f"/api/tasks/{task['id']}", json={"title": "Hack"}).status_code == 404
    assert client.delete(f"/api/tasks/{task['id']}").status_code == 404
    assert client.get("/api/tasks").json()["total"] == 0
