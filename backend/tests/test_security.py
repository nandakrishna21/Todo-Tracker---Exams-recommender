from __future__ import annotations

from app import main


def test_safe_static_allows_bundle_files(tmp_path, monkeypatch):
    dist = tmp_path / "dist"
    dist.mkdir()
    (dist / "index.html").write_text("<html>ok</html>", encoding="utf-8")
    (dist / "app.js").write_text("console.log(1)", encoding="utf-8")
    monkeypatch.setattr(main, "FRONTEND_DIST", dist)

    assert main._safe_static_file("app.js") == (dist / "app.js").resolve()
    assert main._safe_static_file("") is None


def test_safe_static_rejects_traversal(tmp_path, monkeypatch):
    dist = tmp_path / "dist"
    dist.mkdir()
    (dist / "index.html").write_text("<html>ok</html>", encoding="utf-8")
    (tmp_path / "secret.env").write_text("GEMINI_API_KEY=leak", encoding="utf-8")
    monkeypatch.setattr(main, "FRONTEND_DIST", dist)

    assert main._safe_static_file("../secret.env") is None
    assert main._safe_static_file("..\\secret.env") is None
    assert main._safe_static_file("/etc/passwd") is None
    assert main._safe_static_file("nested/../../secret.env") is None


def test_security_headers_present(client):
    response = client.get("/api/health")
    assert response.status_code == 200
    assert response.headers["x-content-type-options"] == "nosniff"
    assert response.headers["x-frame-options"] == "DENY"
    assert response.headers["referrer-policy"] == "no-referrer"
