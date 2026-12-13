# LifeOS — Testing Plan

Tests are executed, not merely written. Commands:

```powershell
# Backend
cd backend
.venv\Scripts\python -m pytest -q

# Frontend
cd frontend
npm test -- --run
npm run build
```

## Backend automated tests (`backend/tests`)
- **Auth**: register, duplicate email rejection, login, wrong password, cookie + bearer auth, `/me`, update profile, change password, logout, CSRF requirement for cookie mutations.
- **Authorization/ownership**: User B cannot read, update, delete or complete User A's task/exam/note; list endpoints never leak other users' rows.
- **Tasks**: create with all fields, filter views (today/overdue/completed), search/filter, subtasks, complete sets timestamp and history, reopen, postpone, duplicate, bulk complete, reorder, recurrence generates exactly one next occurrence, validation errors (empty title, bad priority).
- **Habits**: create, log completed/skipped, upsert same-day log, streak calculation, delete cascades logs.
- **Routines**: create with activities, today timeline respects weekdays, toggle activity log.
- **Calendar/reminders**: event CRUD, range aggregation includes tasks/exams/interviews/study sessions, reminder done toggle, due reminders.
- **Exams**: CRUD, subjects/topics, topic progress, study session create, mock test with subject scores and trend, exam dashboard aggregates.
- **Career**: application CRUD/status, summary counts, interview CRUD, linking prep task via `interview_id`, result only changes on explicit update.
- **Goals**: milestone toggle recomputes progress, status validation.
- **Notes/Journal**: CRUD, pin/search, journal upsert per date, markdown content stored untouched.
- **AI**: status without provider, fallback assistant proposes a task action, confirmation creates the task, rejection does not, read-only query executes immediately, action ownership enforced.
- **Settings**: preferences update, export contains only the current user's data, account deletion requires correct password and removes data.

## Frontend tests
- Utility functions (date formatting, grouping, progress math).
- Login form validation shows inline errors.
- Task form validation prevents empty titles.
- Production TypeScript build must succeed.

## Manual end-to-end checklist (performed against running app)
1. Register → auto-login → dashboard shows real zeros/empty states.
2. Create task with due dates/priority; toggle complete; verify dashboard counts, analytics and calendar update.
3. Create habit; mark complete; verify streak and heatmap.
4. Create routine; verify today timeline and activity toggles.
5. Create exam; add subject/topic; run study timer; save session; verify hours.
6. Record mock test; verify score trend.
7. Add job application; update status; schedule interview; verify upcoming interview list and follow-up reminders.
8. Create goal + milestones; toggle milestone; progress updates.
9. Create note with markdown; pin; search. Save journal entry.
10. Use AI fallback: "Add a task to revise reasoning tomorrow" → proposed action → confirm → task exists. Reject flow leaves DB unchanged.
11. Reload/log out/in → data persists; second account cannot see first account's data.
12. Install PWA, enable notifications, verify reminder poll and offline banner; queue a task offline and confirm sync on reconnect.

## Executed results (latest run)

| Suite | Command | Result |
| --- | --- | --- |
| Backend | `.venv\Scripts\python.exe -m pytest -q` | **31 passed** |
| Frontend | `npm test -- --run` | **20 passed** (3 files: utils, api, ui) |
| Types | `npx tsc --noEmit` | **passed** |
| Build | `npm run build` | **passed** (dist written, PWA assets copied) |
| Live smoke | uvicorn + PowerShell HTTP | health 200 · SPA 200 · manifest 200 · sw.js 200 · icon 200 · deep-link `/tasks` 200 · register 200 · CSRF enforced · task create 200 · complete → dashboard `tasks_completed=1` · `/auth/me` 200 |

Live smoke ran against a throwaway SQLite database that was removed afterwards, so the shipped dev database starts empty.

## Bug policy
Critical/High defects must be fixed before the phase is considered complete and are logged in `docs/BUG_TRACKER.md`.
