# LifeOS — Deployment Guide

LifeOS is a two-part app: a FastAPI backend and a Vite/React frontend. The backend can serve the built frontend directly, so a single process is enough for a small personal deployment.

## 1. Build the frontend

```powershell
cd "F:\To Do Tracker\frontend"
npm ci
npm run build
```

This creates `frontend/dist` (HTML, hashed assets, manifest, service worker, icons). `backend/app/main.py` automatically mounts `frontend/dist/assets` and serves the SPA fallback when `dist` exists.

## 2. Configure the backend

```powershell
cd "F:\To Do Tracker\backend"
Copy-Item .env.example .env
```

Edit `.env`:

| Variable | Production value |
| --- | --- |
| `ENVIRONMENT` | `production` |
| `SECRET_KEY` | long random string (`python -c "import secrets;print(secrets.token_urlsafe(48))"`) |
| `COOKIE_SECURE` | `true` (HTTPS only) |
| `DATABASE_URL` | `postgresql+psycopg://user:pass@host:5432/lifeos` or keep SQLite |
| `ALLOWED_ORIGINS` | your site origin(s), comma-separated |
| `ACCESS_TOKEN_EXPIRE_MINUTES` | e.g. `10080` (7 days) |
| `GEMINI_API_KEY` / `OPENROUTER_API_KEY` | optional |

Never commit `.env`. Use a different `SECRET_KEY` per environment.

## 3. Install and run

```powershell
.venv\Scripts\activate
pip install -r requirements.txt
.venv\Scripts\python.exe -m uvicorn app.main:app --host 0.0.0.0 --port 8010
```

Open `http://<host>:8010`. API docs live at `/docs`.

### PostgreSQL

1. Create the database and role.
2. Set `DATABASE_URL=postgresql+psycopg://...`.
3. Apply migrations: `alembic upgrade head` (or let startup `create_all` create tables for a fresh DB).
4. Keep `COOKIE_SECURE=true` behind HTTPS.

## 4. Reverse proxy (recommended)

Terminate TLS at nginx/Caddy and forward to `127.0.0.1:8010`.

Caddy example:

```
lifeos.example.com {
  encode gzip
  reverse_proxy 127.0.0.1:8010
}
```

Notes:
- WebSockets are not used; AI calls are regular HTTP.
- Set `ALLOWED_ORIGINS` to the public origin.
- Long AI requests may need proxy read timeouts ≥ 60s.

## 5. Service management (Windows)

Use NSSM or Task Scheduler to run uvicorn as a service:

```
Program: F:\To Do Tracker\backend\.venv\Scripts\python.exe
Args:    -m uvicorn app.main:app --host 127.0.0.1 --port 8010
Dir:     F:\To Do Tracker\backend
```

## 6. Post-deploy checklist

- [ ] `GET /api/health` returns `{"status":"ok"}`.
- [ ] Register a user, create a task, complete it, confirm dashboard updates.
- [ ] `frontend/dist/manifest.webmanifest`, `sw.js`, and icons return 200.
- [ ] PWA installs on a phone (HTTPS required for service worker).
- [ ] Login/logout works and cookies are `Secure` + `HttpOnly`.
- [ ] Data export and account deletion behave as expected.
- [ ] Backups: snapshot the database (`pg_dump` or copy `lifeos.db`).

## 7. Backups & upgrades

- SQLite: copy `backend/lifeos.db` while the app is stopped (WAL files included).
- PostgreSQL: scheduled `pg_dump`.
- Upgrade: pull code → `pip install -r requirements.txt` → `npm ci && npm run build` in `frontend` → restart backend. Migrations: `alembic upgrade head`.

## 8. Security hardening

- HTTPS only; `COOKIE_SECURE=true`.
- Strong, unique `SECRET_KEY`.
- Restrict `ALLOWED_ORIGINS`.
- Run behind a firewall; expose only the proxy port.
- Keep dependencies updated (`pip list --outdated`, `npm outdated`).
- Rotate AI keys if leaked; they are never sent to the browser.
