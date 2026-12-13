# LifeOS — Implementation Plan

Status legend: `[x]` done, `[~]` partial, `[ ]` planned.

## Phase 0 — Audit & design
- [x] Inspect empty workspace
- [x] Record environment and architectural decisions (`PROJECT_AUDIT.md`)
- [x] Database design (`DATABASE_DESIGN.md`)
- [x] Testing plan (`TESTING_PLAN.md`)

## Phase 1 — Foundation
- [x] FastAPI app factory, config, SQLite/PostgreSQL session management
- [x] Full SQLAlchemy schema for every module + indexes + timestamp mixins
- [x] Alembic migration scaffold
- [x] Auth: register, login, logout, me, update profile, change password
- [x] Cookie JWT + CSRF double-submit + rate limiting on auth
- [x] User preferences and ownership enforcement dependency
- [x] React/Vite/TypeScript/Tailwind shell, routing, themes, responsive layout
- [x] Mobile bottom navigation + More sheet, desktop collapsible sidebar
- [x] Live dashboard endpoint and page (no hardcoded stats)

## Phase 2 — Productivity
- [x] Tasks: CRUD, subtasks, filters, search, views, bulk update, duplicate, postpone, complete/reopen, history, reorder
- [x] Recurring tasks (daily/weekly/monthly) with next-occurrence generation
- [x] Kanban board with drag and drop, calendar view, task editor modal
- [x] Habits: CRUD, daily completed/skipped/missed logging, streaks, weekly consistency, monthly calendar
- [x] Routines: CRUD with timed activities, weekday repetition, today timeline, activity toggling
- [x] Unified calendar (day/week/month/agenda) aggregating all sources
- [x] Calendar events and reminders CRUD; in-app + browser notification polling

## Phase 3 — Exams
- [x] Exams CRUD with important dates, stages, links, notes
- [x] Syllabus subjects/topics with status, progress, study minutes, revision state
- [x] Study session tracker (Pomodoro/custom, start/pause/resume/end persisted)
- [x] Mock tests with subject-wise scores, accuracy, trends, weak subjects
- [x] Exam analytics (hours by subject, score trend)

## Phase 4 — Career
- [x] Job applications CRUD with all fields and statuses
- [x] Career dashboard stats (totals, in-progress, offers, conversion, follow-ups)
- [x] Interviews CRUD with stages, results, prep tasks linked through tasks
- [x] Interview calendar/upcoming list; status only changes when the user updates it

## Phase 5 — Personal development
- [x] Goals CRUD with categories/status
- [x] Milestones with computed progress, linked tasks
- [x] Notes CRUD, pin, categories, tags, markdown, linking
- [x] Journal by date (achievements, challenges, lessons, tomorrow priorities)

## Phase 6 — AI assistant
- [x] Deterministic fallback assistant (works with no API key)
- [x] Gemini / OpenRouter / Ollama providers (server-side keys only)
- [x] Structured, validated action proposals
- [x] Confirmation/rejection flow; read-only queries execute immediately
- [x] Daily briefing and weekly review endpoints
- [x] AI conversation/action audit log

## Phase 7 — Advanced experience
- [x] Manifest, icons, service worker, install prompt
- [x] Offline app shell + read cache + queued task/habit mutations with safe conflict handling
- [x] Sync status banner and notification permission handling
- [x] Analytics dashboard with real stored data only

## Phase 8 — Quality & deployment
- [x] Backend pytest suite (auth, ownership, all modules, AI confirmation)
- [x] Frontend component tests (utils/forms) and production build
- [x] Security review notes, rate limits, export/account deletion
- [x] README, API docs, DB docs, deployment guide, bug tracker
- [x] Run tests, fix failures, verify build

## How to run (short)
Backend: `cd backend; python -m venv .venv; .venv\Scripts\pip install -r requirements.txt; .venv\Scripts\uvicorn app.main:app --reload --port 8010`
Frontend: `cd frontend; npm install; npm run dev`
Tests: `backend\.venv\Scripts\pytest` and `frontend\npm test -- --run`
