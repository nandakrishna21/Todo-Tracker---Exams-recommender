from datetime import date, timedelta

from tests.conftest import create_task, register_user, today_iso


def test_agent_proposes_and_dedupes(client):
    register_user(client)
    today = date.fromisoformat(today_iso(client))
    overdue = create_task(
        client, title="Old overdue task", due_date=(today - timedelta(days=2)).isoformat()
    )

    first = client.post("/api/ai/agent/run")
    assert first.status_code == 200, first.text
    body = first.json()
    assert body["count"] >= 1
    postpone = next(
        (item for item in body["proposed"] if item["action_type"] == "postpone_task"), None
    )
    assert postpone is not None
    assert postpone["source"] == "agent"
    assert postpone["payload"]["task_id"] == overdue["id"]
    assert any(item["action_type"] == "create_note" for item in body["proposed"])

    second = client.post("/api/ai/agent/run")
    assert second.status_code == 200
    assert second.json()["count"] == 0
    assert second.json()["skipped"] >= 1

    confirm = client.post(f"/api/ai/actions/{postpone['id']}/confirm")
    assert confirm.status_code == 200, confirm.text
    tasks = client.get("/api/tasks?view=all").json()
    updated = next(item for item in tasks["items"] if item["id"] == overdue["id"])
    assert updated["due_date"] == (today + timedelta(days=1)).isoformat()

    third = client.post("/api/ai/agent/run")
    assert third.json()["count"] == 0


def test_agent_rejected_action_is_not_reproposed(client):
    register_user(client)
    today = date.fromisoformat(today_iso(client))
    create_task(client, title="Overdue", due_date=(today - timedelta(days=1)).isoformat())
    proposed = client.post("/api/ai/agent/run").json()["proposed"]
    postpone = next(item for item in proposed if item["action_type"] == "postpone_task")
    assert client.post(f"/api/ai/actions/{postpone['id']}/reject").status_code == 200
    assert client.post("/api/ai/agent/run").json()["count"] == 0
