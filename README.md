# LifeOS — Personal Command Center

One place to organize your day, prepare for exams, manage your career, build better habits, and achieve your goals.

LifeOS is a **mobile-first installable PWA** backed by a **FastAPI + SQLAlchemy + SQLite/PostgreSQL** API. It is a real, working application: every page talks to authenticated, user-scoped backend endpoints; there are no hardcoded dashboard numbers.

---

## Feature overview

| Module | What you can do |
| --- | --- |
| Home | Daily command center: real progress %, today's tasks, habits, study minutes, upcoming exams/interviews, follow-ups, reminders, weekly goals, quick actions |
| Tasks | Full CRUD, subtasks, priorities, categories, recurrence, reminders, views (Today/Upcoming/Overdue/Done/All), search/filter, complete/reopen/postpone/duplicate, reorder, bulk update, task history |
| Exams | SSC CGL and other exams, syllabus subjects/topics, topic status/progress/revision, study timer sessions, mock tests with subject scores, exam analytics |
| Career | Job applications with 10 statuses, follow-up dates, career summary stats, interview tracker with rounds/notes/prep |
| Habits | Custom habits, daily/weekly targets, completed/skipped/missed logs, streaks, pause windows, 12-month history heatmap; routines with time-slotted activities and today's timeline |
| Calendar | Unified agenda/month view combining tasks, exams, interviews, study sessions, reminders, custom events; reminders with due polling, lead time and snooze |
| Timeline | Follow YouTube job-update channels (keyword filtered) plus manual updates; read/save, convert to tasks |
| Goals | Categories, milestones, progress from completed milestones, statuses |
| Notes | Markdown notes with pin/search/categories/tags/links + private daily journal |
| Analytics | Real task completion, study hours, subject performance, habit trends, application activity, task distribution charts |
| Review | Weekly/monthly reviews with target tracking, period-over-period comparison, per-habit consistency and highlights |
| AI Coach | Gemini / OpenRouter / local Ollama (optional) with a deterministic offline fallback; every mutating action is proposed and only executes after explicit confirmation; autonomous agent proposes plans, exam revision notes, follow-ups and reschedules |
| Settings | Profile, theme, study targets, notification prefs, AI provider, data export, password change, account deletion |
| PWA | Manifest, icons, service worker shell cache, offline queue with sync status, install prompt |

Backend authorization enforces `user_id` ownership on every query — the client never supplies a user id.

---

## Tech stack

- **Frontend:** React 18, TypeScript, Vite, Tailwind CSS, React Router, Vitest + Testing Library.
- **Backend:** FastAPI, SQLAlchemy 2, Pydantic v2, Alembic, passlib/bcrypt, PyJWT.
- **Database:** SQLite for development (`backend/lifeos.db`); PostgreSQL supported via `DATABASE_URL`.
- **Auth:** bcrypt password hashing, JWT in an HttpOnly `SameSite=Lax` cookie, CSRF double-submit cookie for mutations. Bearer tokens are supported for tests/tools.

---

## Project structure

```
To Do Tracker/
├─ backend/
│  ├─ app/
│  │  ├─ main.py            # FastAPI app, CSRF middleware, SPA serving
│  │  ├─ config.py          # settings / env
│  │  ├─ database.py        # engine, session, SQLite pragmas
│  │  ├─ models.py          # ~30 tables (users, tasks, exams, career, AI...)
│  │  ├─ schemas.py         # request/response models
│  │  ├─ serializers.py     # dict payloads
│  │  ├─ security.py        # hashing + JWT
│  │  ├─ deps.py            # auth dependencies / ownership
│  │  ├─ constants.py       # enum option lists
│  │  ├─ services/ai.py     # provider abstraction + fallback + action executor
│  │  └─ routers/           # auth, settings, tasks, habits, routines, calendar,
│  │                        # exams, career, goals, notes, analytics, dashboard, ai
│  ├─ alembic/              # migrations
│  ├─ tests/                # 31 pytest tests
│  ├─ requirements.txt
│  └─ .env.example
├─ frontend/
│  ├─ src/
│  │  ├─ main.tsx           # providers + router bootstrap, SW registration
│  │  ├─ App.tsx            # routes + auth guard
│  │  ├─ components/        # Layout, ui, charts, Icon, Markdown
│  │  ├─ context/           # Theme, Toast, Auth
│  │  ├─ lib/               # api, offline queue, types, utils, hooks
│  │  ├─ pages/             # Home, Tasks, Exams, Career, Habits, Calendar,
│  │  │                     # Goals, Notes, Analytics, AI, Settings, Login
│  │  └─ test/setup.ts
│  ├─ public/               # manifest.webmanifest, sw.js, icons/
│  ├─ index.html
│  └─ vite.config.ts
├─ docs/
│  ├─ PROJECT_AUDIT.md
│  ├─ IMPLEMENTATION_PLAN.md
│  ├─ DATABASE_DESIGN.md
│  ├─ TESTING_PLAN.md
│  ├─ BUG_TRACKER.md
│  ├─ API.md
│  └─ DEPLOYMENT.md
└─ README.md
```

---

## Windows setup

Prerequisites: Python 3.11+, Node.js 20+.

### 1. Backend

```powershell
cd "F:\To Do Tracker\backend"
python -m venv .venv
.venv\Scripts\activate
pip install -r requirements.txt
Copy-Item .env.example .env      # then edit SECRET_KEY
.venv\Scripts\python.exe -m uvicorn app.main:app --reload --port 8010
```

The API runs at `http://127.0.0.1:8010` (Swagger UI at `/docs`). Tables are created automatically on startup; the SQLite file is `backend/lifeos.db`.

### 2. Frontend (development)

```powershell
cd "F:\To Do Tracker\frontend"
npm install
npm run dev
```

Open `http://localhost:5180`. Vite proxies `/api` to `http://127.0.0.1:8010`.

### 3. Single-server mode (production-style)

```powershell
cd "F:\To Do Tracker\frontend"; npm run build
cd "F:\To Do Tracker\backend"; .venv\Scripts\python.exe -m uvicorn app.main:app --port 8010
```

`backend/app/main.py` serves `frontend/dist` when it exists (SPA fallback included). Open `http://127.0.0.1:8010`.

### 4. Install as an app (PWA)

- Chrome/Edge on Android or desktop: open the app, choose **Install app** / **Add to Home screen**.
- iOS Safari: **Share → Add to Home Screen**.
- Service worker and offline shell caching are enabled in production builds (registered only when `PROD`).

### 5. Deploy

Need the app on your phone away from your PC? GitHub Pages can host the frontend, but the FastAPI backend must run somewhere else — Pages cannot execute Python.

1. Deploy the backend on Render with the included `render.yaml` blueprint (add a Neon Postgres `DATABASE_URL` and `GEMINI_API_KEY`).
2. Set the repo variable `VITE_API_URL` to the Render service URL; the included workflow publishes `frontend` to Pages.
3. Open `https://nandakrishna21.github.io/Todo-Tracker---Exams-recommender/` and use *Add to Home screen*.

Full steps: [`docs/DEPLOYMENT.md`](docs/DEPLOYMENT.md#5-frontend-only-host-github-pages--remote-api).

---

## AI configuration (optional)

LifeOS works fully without any AI key (deterministic assistant). To enable a provider, set one of these in `backend/.env` and restart:

```env
# Google Gemini
GEMINI_API_KEY=...
GEMINI_MODEL=gemini-3.8-flash

# OpenRouter
OPENROUTER_API_KEY=...
OPENROUTER_MODEL=openai/gpt-4o-mini

# Local Ollama (optional, may be slow on CPU-only machines)
OLLAMA_BASE_URL=http://localhost:11434
OLLAMA_MODEL=llama3.1
```

### Meet Vani — your AI friend

The AI page is a companion, not just a command box:

- Talks like a supportive friend, uses your first name, and keeps replies short.
- Gives a fresh **check-in** and 2–3 tappable **suggestions** every time you open it.
- **Voice**: tap the mic to speak (Web Speech API), and toggle **Voice on** to hear replies read aloud. Works on HTTPS (GitHub Pages) in Chrome/Edge/Android; Safari supports speech output.
- Still confirmation-gated: any action she proposes waits for your **Confirm**.
- If the primary Gemini model is rate-limited or down, she automatically falls back to a fast lite model, then to the offline assistant.

AI never mutates data directly: it creates a **proposed action**, which the user must confirm in **AI Coach → Pending actions**. Deletions always require explicit approval.

---

## Testing

```powershell
# Backend — 31 tests
cd "F:\To Do Tracker\backend"
.venv\Scripts\python.exe -m pytest

# Frontend — 20 tests
cd "F:\To Do Tracker\frontend"
npm test -- --run

# Type-check + production bundle
npm run build
```

See `docs/TESTING_PLAN.md` for the manual end-to-end checklist (verified against the running app).

---

## Security notes

- Passwords are hashed with bcrypt; never stored or logged in plaintext.
- JWTs live in HttpOnly cookies; CSRF token required for cookie-authenticated mutations.
- Every data query is scoped to the authenticated `user_id`.
- Data export (`/api/settings/export`) and account deletion (`DELETE /api/settings/account`) require re-authentication confirmation in the UI.
- Do not commit `.env`. Rotate `SECRET_KEY` before deploying, and set `COOKIE_SECURE=true` behind HTTPS.

---

## Documentation

- `docs/PROJECT_AUDIT.md` — what existed, environment, architectural decisions.
- `docs/IMPLEMENTATION_PLAN.md` — phased build plan and status.
- `docs/DATABASE_DESIGN.md` — tables, relationships, indexes, deletion semantics.
- `docs/TESTING_PLAN.md` — automated + manual test matrix.
- `docs/API.md` — endpoint reference.
- `docs/DEPLOYMENT.md` — production deployment guide.
- `docs/BUG_TRACKER.md` — issues found and fixed, known limitations.
