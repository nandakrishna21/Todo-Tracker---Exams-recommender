from tests.conftest import register_user


def test_register_login_me_and_logout(client):
    user, token = register_user(client)
    assert user["email"] == "user@example.com"
    me = client.get("/api/auth/me")
    assert me.status_code == 200
    assert me.json()["user"]["full_name"] == "Test User"

    duplicate = client.post(
        "/api/auth/register",
        json={"email": "user@example.com", "full_name": "Other", "password": "Password123"},
    )
    assert duplicate.status_code == 409

    bad = client.post(
        "/api/auth/login", json={"email": "user@example.com", "password": "WrongPass1"}
    )
    assert bad.status_code == 401

    fresh = client.post(
        "/api/auth/login", json={"email": "user@example.com", "password": "Password123"}
    )
    assert fresh.status_code == 200
    assert fresh.json()["user"]["id"] == user["id"]


def test_cookie_mutations_require_csrf(client):
    register_user(client)
    client.headers.pop("Authorization", None)
    blocked = client.post("/api/tasks", json={"title": "No CSRF"})
    assert blocked.status_code == 403
    csrf = client.cookies.get("lifeos_csrf")
    client.headers["X-CSRF-Token"] = csrf
    allowed = client.post("/api/tasks", json={"title": "With CSRF"})
    assert allowed.status_code == 201
    logout = client.post("/api/auth/logout")
    assert logout.status_code == 200
    assert client.get("/api/auth/me").status_code == 401


def test_profile_and_password_change(client):
    register_user(client)
    updated = client.patch("/api/auth/me", json={"full_name": "Renamed"})
    assert updated.status_code == 200
    assert updated.json()["user"]["full_name"] == "Renamed"

    changed = client.post(
        "/api/auth/change-password",
        json={"current_password": "Password123", "new_password": "NewPassword456"},
    )
    assert changed.status_code == 200
    old = client.post(
        "/api/auth/login", json={"email": "user@example.com", "password": "Password123"}
    )
    assert old.status_code == 401
    new = client.post(
        "/api/auth/login", json={"email": "user@example.com", "password": "NewPassword456"}
    )
    assert new.status_code == 200


def test_weak_password_rejected(client):
    response = client.post(
        "/api/auth/register",
        json={"email": "weak@example.com", "full_name": "Weak", "password": "onlyletters"},
    )
    assert response.status_code == 422
