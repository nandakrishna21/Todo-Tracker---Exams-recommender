from tests.conftest import register_user, today_iso, use_token


def test_goal_milestone_progress(client):
    register_user(client)
    goal = client.post(
        "/api/goals",
        json={
            "title": "Become a Python Backend Developer",
            "category": "Technical Skills",
            "milestones": [
                {"title": "Learn Python fundamentals"},
                {"title": "Build FastAPI applications"},
            ],
        },
    )
    assert goal.status_code == 201
    data = goal.json()
    assert data["progress_percentage"] == 0
    first, second = data["milestones"]

    toggled = client.post(f"/api/goals/milestones/{first['id']}/toggle")
    assert toggled.json()["is_done"] is True
    detail = client.get(f"/api/goals/{data['id']}").json()
    assert detail["progress_percentage"] == 50

    client.post(f"/api/goals/milestones/{second['id']}/toggle")
    detail = client.get(f"/api/goals/{data['id']}").json()
    assert detail["progress_percentage"] == 100
    assert detail["status"] == "Completed"

    added = client.post(
        f"/api/goals/{data['id']}/milestones", json={"title": "Prepare for interviews"}
    )
    assert added.status_code == 201
    detail = client.get(f"/api/goals/{data['id']}").json()
    assert detail["progress_percentage"] == 67


def test_notes_search_pin_and_journal(client):
    register_user(client)
    note = client.post(
        "/api/notes",
        json={
            "title": "FastAPI notes",
            "content": "## Dependency injection\nUse Depends.",
            "category": "Learning",
            "tags": ["python", "fastapi"],
        },
    )
    assert note.status_code == 201
    note_id = note.json()["id"]

    found = client.get("/api/notes", params={"search": "Dependency"}).json()
    assert len(found["items"]) == 1
    tagged = client.get("/api/notes", params={"tag": "fastapi"}).json()
    assert len(tagged["items"]) == 1

    pinned = client.post(f"/api/notes/{note_id}/pin")
    assert pinned.json()["is_pinned"] is True

    today = today_iso(client)
    journal = client.put(
        "/api/notes/journal",
        json={
            "entry_date": today,
            "achievements": "Finished two tasks",
            "challenges": "Low focus",
            "lessons": "Start earlier",
            "tomorrow_priorities": "Mock test",
        },
    )
    assert journal.status_code == 200
    fetched = client.get("/api/notes/journal", params={"entry_date": today}).json()
    assert fetched["achievements"] == "Finished two tasks"
    history = client.get("/api/notes/journal/history").json()
    assert len(history["items"]) == 1


def test_notes_ownership(client):
    register_user(client)
    note = client.post("/api/notes", json={"title": "Private"}).json()
    _, token_b = register_user(client, email="b@example.com", name="B")
    use_token(client, token_b)
    assert client.get(f"/api/notes/{note['id']}").status_code == 404
    assert client.get("/api/notes").json()["items"] == []
    assert client.get("/api/notes/journal").json()["achievements"] == ""
