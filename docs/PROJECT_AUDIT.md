# LifeOS — Project Audit

Date: 2026-12-12
Workspace: `F:\To Do Tracker`

## 1. What already existed

| Check | Result |
| --- | --- |
| Existing application code | None. The workspace contained no source files, no `package.json`, no README. |
| Existing reusable components | None. |
| Existing backend services | None. |
| Git state | Repository initialised, branch `master`, **zero commits**. |
| Destructive changes required | None (green-field build). |

The workspace is effectively empty, so LifeOS is built from scratch. Nothing was deleted or overwritten.

## 2. Development environment detected

| Tool | Version |
| --- | --- |
| OS | Windows (win32) |
| Node.js | v24.18.0 |
| npm | 11.16.0 |
| Python | 3.11.5 |
| Git | 2.54.0 |

Constraints honoured: modular monolith, SQLite for local development, no Redis/Celery/Docker/Kubernetes, no mandatory local LLM, lazy-loaded frontend routes, indexed tables.

## 3. Product requirement summary

LifeOS is a mobile-first personal operating system combining:

1. Tasks (advanced to-do, subtasks, recurrence, Kanban, calendar view)
2. Government exam preparation (SSC CGL first-class, syllabus, study timer, mock tests)
3. Career tracking (job applications, interviews, follow-ups)
4. Habits and reusable daily routines
5. Unified calendar and reminders
6. Goals and milestones
7. Notes, journal, markdown support
8. Analytics computed only from stored data
9. AI assistant with provider abstraction and confirmation-gated actions
10. Installable PWA with offline shell caching and a safe offline mutation queue

## 4. Mobile application decision

The master prompt explicitly asks for an installable **Progressive Web App**, not a separate native app. The user also asked for "a mobile application".

**Decision:** deliver a mobile-first PWA that installs to the Android home screen and runs full-screen like an app. This works on Android Chrome, desktop Chrome/Edge and tablets without an app store or a paid build pipeline.

A Capacitor wrapper project for producing an Android APK is documented in `docs/DEPLOYMENT.md`, but is intentionally **not** added as a dependency because the user's laptop has 16 GB RAM and no Android SDK is present. The PWA satisfies "mobile application" with zero extra toolchain and can be upgraded to an APK later without rewriting the app.

## 5. Architectural decisions

- **Frontend:** React 18 + TypeScript + Vite + Tailwind CSS. Custom lightweight SVG charts and inline icon set avoid heavy UI dependencies.
- **Backend:** FastAPI + SQLAlchemy 2 + Pydantic v2. Single deployable service serves `/api/*` and the built SPA in production.
- **Database:** SQLite by default (`lifeos.db`) for local use, PostgreSQL via `DATABASE_URL` for production. Alembic migrations included.
- **Auth:** email + password, bcrypt hashing, JWT stored in an HttpOnly `SameSite=Lax` cookie. Mutating cookie-authenticated requests also require a double-submit CSRF token. Bearer tokens remain supported for API clients/tests.
- **Ownership:** every private query is filtered by the authenticated `user_id`. Client-supplied user IDs are never trusted.
- **AI:** provider abstraction (Gemini / OpenRouter / Ollama) via `httpx`. Model output is parsed into validated action objects. Mutating actions are stored as `proposed` and only executed after explicit confirmation. Without a key, a deterministic rule-based assistant provides a working non-AI workflow.
- **PWA:** hand-written service worker (app-shell cache), manifest, install prompt, offline banner, and a small IndexedDB-free localStorage queue for selected task/habit operations. Stale offline writes are rejected by the server using client timestamps rather than silently overwriting newer data.

## 6. Risks and mitigations

| Risk | Mitigation |
| --- | --- |
| Scope is very large for one repository | Strict modular boundaries, shared CRUD patterns, comprehensive automated tests on critical flows. |
| Browser reminders are not guaranteed in background | UI states clearly that reminders fire while the app is open or when the browser allows notification delivery; no false push promises. |
| AI providers cost money / need keys | AI is optional; provider keys are server-side env vars only, never shipped to the browser. |
| SQLite concurrency limits | Intended for single-user local use; PostgreSQL documented for production. |
| Recurring tasks creating duplicates | Next occurrence generated atomically on completion with recurrence dedupe key. |
| Offline overwrite conflicts | Client sends `updated_at`; server returns `409` when the server copy is newer. |

## 7. Existing functionality preserved

None existed. This audit is the baseline for all future changes.
