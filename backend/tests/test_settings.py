from tests.conftest import create_task, register_user, today_iso, use_token


def test_preferences_export_and_delete(client):
    register_user(client)
    prefs = client.patch(
        "/api/settings/preferences",
        json={"theme": "dark", "daily_study_target_minutes": 180},
    )
    assert prefs.status_code == 200
    assert prefs.json()["theme"] == "dark"
    assert client.get("/api/settings/preferences").json()["daily_study_target_minutes"] == 180

    create_task(client, title="Export me", due_date=today_iso(client))
    export = client.get("/api/settings/export").json()
    assert export["user"]["email"] == "user@example.com"
    assert len(export["data"]["tasks"]) == 1

    bad = client.request("DELETE", "/api/settings/account", json={"password": "wrong"})
    assert bad.status_code == 400
    good = client.request("DELETE", "/api/settings/account", json={"password": "Password123"})
    assert good.status_code == 200
    assert client.get("/api/auth/me").status_code == 401


def test_preferences_ownership(client):
    register_user(client)
    _, token_b = register_user(client, email="b@example.com", name="B")
    use_token(client, token_b)
    prefs = client.get("/api/settings/preferences").json()
    assert prefs["theme"] == "system"
    client.patch("/api/settings/preferences", json={"theme": "light"})
    client.headers["Authorization"] = f"Bearer {client.cookies.get('lifeos_token')}"
