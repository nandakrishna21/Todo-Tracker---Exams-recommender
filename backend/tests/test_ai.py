from tests.conftest import register_user, use_token


def test_ai_status_and_fallback_commands(client):
    register_user(client)
    status = client.get("/api/ai/status").json()
    assert status["fallback_available"] is True
    assert status["provider"] in ("fallback", "disabled", "gemini", "openrouter", "ollama")

    pending = client.post("/api/ai/chat", json={"message": "Show my pending tasks"})
    assert pending.status_code == 200
    assert pending.json()["actions"] == []
    assert "pending task" in pending.json()["reply"].lower()


def test_ai_proposes_and_confirms_task(client):
    register_user(client)
    response = client.post(
        "/api/ai/chat", json={"message": "Add a task to revise reasoning tomorrow"}
    )
    data = response.json()
    assert data["actions"], data
    action = data["actions"][0]
    assert action["action_type"] == "create_task"
    assert action["status"] == "proposed"
    assert client.get("/api/tasks").json()["total"] == 0

    confirmed = client.post(f"/api/ai/actions/{action['id']}/confirm")
    assert confirmed.status_code == 200
    assert confirmed.json()["action"]["status"] == "executed"
    tasks = client.get("/api/tasks").json()
    assert tasks["total"] == 1
    assert "revise reasoning" in tasks["items"][0]["title"].lower()


def test_ai_reject_does_not_create(client):
    register_user(client)
    chat = client.post("/api/ai/chat", json={"message": "Add a task to call the bank tomorrow"}).json()
    action = chat["actions"][0]
    rejected = client.post(f"/api/ai/actions/{action['id']}/reject")
    assert rejected.status_code == 200
    assert rejected.json()["action"]["status"] == "rejected"
    assert client.get("/api/tasks").json()["total"] == 0


def test_ai_action_ownership(client):
    register_user(client)
    action = client.post(
        "/api/ai/chat", json={"message": "Add a task to finish the report tomorrow"}
    ).json()["actions"][0]

    _, token_b = register_user(client, email="b@example.com", name="B")
    use_token(client, token_b)
    assert client.post(f"/api/ai/actions/{action['id']}/confirm").status_code == 404
    assert client.post("/api/ai/chat", json={"message": "Show my pending tasks"}).status_code == 200


def test_ai_briefing_and_weekly_review(client):
    register_user(client)
    briefing = client.post("/api/ai/briefing")
    assert briefing.status_code == 200
    assert "briefing" in briefing.json()
    review = client.post("/api/ai/weekly-review")
    assert review.status_code == 200
    assert "review" in review.json()


def test_ai_revision_plan_proposal(client):
    register_user(client)
    header = client.get("/api/ai/status")
    assert header.status_code == 200
    exam = client.post("/api/exams", json={"name": "SSC CGL", "organization": "SSC"}).json()
    subject = client.post(
        f"/api/exams/{exam['id']}/subjects", json={"name": "Reasoning"}
    ).json()
    client.post(
        f"/api/exams/subjects/{subject['id']}/topics",
        json={"name": "Analogies", "learning_status": "Learning"},
    )
    chat = client.post(
        "/api/ai/chat", json={"message": "Create a revision plan for SSC CGL"}
    ).json()
    assert chat["actions"]
    assert chat["actions"][0]["action_type"] == "create_note"
    client.post(f"/api/ai/actions/{chat['actions'][0]['id']}/confirm")
    notes = client.get("/api/notes").json()
    assert any("revision plan" in n["title"].lower() for n in notes["items"])
def test_ai_checkin(client):
    register_user(client)
    response = client.post("/api/ai/checkin")
    assert response.status_code == 200
    data = response.json()
    assert data["message"]
    assert data["provider"] in ("rules", "gemini", "openrouter", "ollama", "fallback")
    assert isinstance(data["suggestions"], list)
    assert data["suggestions"]