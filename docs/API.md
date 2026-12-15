# LifeOS — API Reference

Base URL: `http://127.0.0.1:8010/api`

Interactive docs: `http://127.0.0.1:8010/docs` (Swagger UI) and `/redoc`.

## Authentication

| Method | Path | Notes |
| --- | --- | --- |
| POST | `/auth/register` | `{email, full_name, password, timezone?}` → sets auth + CSRF cookies |
| POST | `/auth/login` | `{email, password}` → sets auth + CSRF cookies |
| POST | `/auth/logout` | Clears cookies |
| GET | `/auth/me` | Current user + preferences |
| PATCH | `/auth/me` | Update `full_name` / `timezone` |
| POST | `/auth/change-password` | `{current_password, new_password}` |

**CSRF:** cookie-authenticated mutations must send `X-CSRF-Token` equal to the `lifeos_csrf` cookie. Login/register are exempt. Bearer auth (for scripts/tests) is exempt.

All other endpoints require authentication. Ownership is enforced server-side; user ids are never accepted from the client body.

## Dashboard

| GET | `/dashboard` | Greeting, progress %, today's tasks/habits/study, upcoming exams/interviews, follow-ups, reminders, goals, routines, priorities |

## Tasks

| Method | Path |
| --- | --- |
| GET | `/tasks` (`view=today\|upcoming\|overdue\|completed\|all`, `search`, `category`, `priority`, `status`, `limit`, `offset`) |
| POST | `/tasks` |
| GET / PATCH / DELETE | `/tasks/{task_id}` |
| POST | `/tasks/{task_id}/complete`, `/reopen`, `/postpone`, `/duplicate` |
| POST | `/tasks/reorder` |
| POST | `/tasks/bulk` |
| GET | `/tasks/{task_id}/history` |
| POST | `/tasks/{task_id}/subtasks` |
| PATCH / DELETE | `/tasks/subtasks/{subtask_id}` |

## Habits & routines

| Method | Path |
| --- | --- |
| GET / POST | `/habits` |
| PATCH / DELETE | `/habits/{habit_id}` |
| GET | `/habits/{habit_id}/history?days=365` (long-term logs, pause info; past daily gaps auto-marked missed for the last 60 days) |
| POST | `/habits/{habit_id}/logs` |
| GET / POST | `/routines` |
| GET | `/routines/today` |
| PATCH / DELETE | `/routines/{routine_id}` |
| POST | `/routines/activities/{activity_id}/toggle` |

## Calendar & reminders

| Method | Path |
| --- | --- |
| GET | `/calendar?start=&end=` (unified agenda) |
| GET / POST | `/calendar/events` |
| PATCH / DELETE | `/calendar/events/{event_id}` |
| GET / POST | `/calendar/reminders` |
| PATCH / DELETE | `/calendar/reminders/{reminder_id}` |
| GET | `/calendar/reminders/due` |
| POST | `/calendar/reminders/{reminder_id}/done` |
| POST | `/calendar/reminders/snooze` (`{source, id, minutes}`) |

## Exams

| Method | Path |
| --- | --- |
| GET / POST | `/exams` |
| GET / PATCH / DELETE | `/exams/{exam_id}` |
| POST | `/exams/{exam_id}/subjects` |
| PATCH / DELETE | `/exams/subjects/{subject_id}` |
| POST | `/exams/subjects/{subject_id}/topics` |
| PATCH / DELETE | `/exams/topics/{topic_id}` |
| GET / POST | `/exams/sessions` |
| PATCH / DELETE | `/exams/sessions/{session_id}` |
| GET / POST | `/exams/mocks` |
| PATCH / DELETE | `/exams/mocks/{mock_id}` |
| GET | `/exams/analytics` |

## Career

| Method | Path |
| --- | --- |
| GET / POST | `/career/jobs` |
| GET / PATCH / DELETE | `/career/jobs/{job_id}` |
| GET | `/career/summary` |
| GET / POST | `/career/interviews` |
| PATCH / DELETE | `/career/interviews/{interview_id}` |
| POST | `/career/interviews/{interview_id}/notes` |

## Goals

| Method | Path |
| --- | --- |
| GET / POST | `/goals` |
| GET / PATCH / DELETE | `/goals/{goal_id}` |
| POST | `/goals/{goal_id}/milestones` |
| PATCH / DELETE | `/goals/milestones/{milestone_id}` |
| POST | `/goals/milestones/{milestone_id}/toggle` |

## Notes & journal

| Method | Path |
| --- | --- |
| GET / POST | `/notes` (`search`, `category`, `pinned`) |
| GET / PATCH / DELETE | `/notes/{note_id}` |
| POST | `/notes/{note_id}/pin` |
| GET / PUT | `/notes/journal` |
| GET | `/notes/journal/history` |

## Analytics & reviews

| Method | Path |
| --- | --- |
| GET | `/analytics?range=7\|30\|90` — task completion series, study hours, subject performance, habit consistency, application activity, task distribution |
| GET | `/reviews/week` (`?period` implicit) |
| GET | `/reviews/month` |

Reviews return period totals plus a comparison window: tasks (completed/created/overdue/rate), study (minutes/target/percent), per-habit consistency with streaks, career activity, active goals, highlights and a generated summary. Monthly windows cover the last 30 days.

## Timeline

| Method | Path |
| --- | --- |
| GET | `/timeline?status=all\|unread\|saved&q=&limit=&offset=` |
| POST | `/timeline` (manual entry) |
| PATCH / DELETE | `/timeline/{entry_id}` |
| POST | `/timeline/{entry_id}/task` (convert to task) |
| POST | `/timeline/{entry_id}/job` (convert to job application) |
| GET / POST | `/timeline/channels` |
| PATCH / DELETE | `/timeline/channels/{channel_row_id}` |
| POST | `/timeline/refresh?force=` |
| POST | `/timeline/cron` (`x-cron-secret` header; scheduled server-side refresh for all users) |

Follow YouTube job-update channels by URL, `@handle` or channel ID. Channels default to keyword filtering (job, vacancy, notification, result, admit card, syllabus, …) and can switch to every video. Refresh pulls each channel's RSS feed (`youtube.com/feeds/videos.xml`) and caches results for 30 minutes unless `force=true`; identical videos are never duplicated. The web UI also auto-refreshes once per visit (server-side cache still applies) and shows unread counts in the navigation.

## Push notifications

| Method | Path |
| --- | --- |
| GET | `/push/vapid-key` |
| GET | `/push/status` |
| POST | `/push/subscribe` |
| POST | `/push/unsubscribe` |
| POST | `/push/cron` (`x-cron-secret` header) |

Server-side Web Push (VAPID). Generate keys with `backend/scripts/generate_vapid.py`, set `PUSH_VAPID_PUBLIC_KEY`, `PUSH_VAPID_PRIVATE_KEY` and `PUSH_CRON_SECRET` on the server, and add `PUSH_CRON_SECRET` as a GitHub Actions secret. The scheduled workflow (`.github/workflows/push-reminders.yml`) posts to `/push/cron` every 15 minutes; deliveries are deduplicated per reminder per day. Without VAPID keys the endpoints report `configured: false` and nothing is sent.

## Calendar feed

| Method | Path |
| --- | --- |
| GET | `/calendar/feed-link` (authenticated; returns a signed ICS URL) |
| GET | `/calendar/feed/{token}.ics` (public, token-authenticated) |

Returns the next 180 days (plus the last 30) of tasks, exams, interviews and events as an iCalendar feed for Google/Apple Calendar subscriptions.

## Career extras

| Method | Path |
| --- | --- |
| GET / POST | `/career/resumes` |
| PATCH / DELETE | `/career/resumes/{resume_id}` |
| GET / POST | `/career/offers` |
| PATCH / DELETE | `/career/offers/{offer_id}` |

Resume versions (one can be the default) and offer/CTC tracking (Pending → Accepted/Declined/Negotiating).

## Exams extras

| Method | Path |
| --- | --- |
| GET | `/exams/revision-queue?limit=10` |

Incomplete topics ranked weakest first (Needs Revision → Learning → Practiced → Not Started, then priority and completion), with exam countdowns — the spaced-repetition queue shown on the Exams page. Exam subjects also expose `coverage_percentage`, `completed_topics` and `total_topics`.

| Method | Path |
| --- | --- |
| GET | `/exams/study-calendar?days=180` (per-day study minutes, streak, totals) |
| GET | `/exams/analytics?exam_id=` (extended with `mocks_v2`, `subjects_v2`, `weak_areas`) |

`mocks_v2` adds per-mock accuracy and seconds-per-question; `subjects_v2` adds per-subject average/trend sparklines; `weak_areas` names the weakest subjects with advice.

## Flashcards (spaced repetition)

| Method | Path |
| --- | --- |
| GET | `/flashcards?due=true` |
| POST | `/flashcards` |
| POST | `/flashcards/from-topic` (`{topic_id}`) |
| PATCH / DELETE | `/flashcards/{card_id}` |
| POST | `/flashcards/{card_id}/review` (`{grade: 0..5}`, simplified SM-2) |

Grades below 3 repeat the card today and count a lapse; higher grades schedule 1 → 6 → `interval × ease` days out with ease clamped at 1.3.

## Career matching & import

| Method | Path |
| --- | --- |
| POST | `/career/match` (`{jd_text, resume_text?, resume_id?}` → score, matched/missing keywords, tip) |
| POST | `/settings/import` (`{tasks[], habits[]}` → created/skipped counts) |
| GET | `/push/devices` / `DELETE /push/devices/{id}` |

Timeline entries gain `POST /timeline/{id}/pipeline` (job + apply task + day-before reminder). Application follow-ups are nudged automatically on days 0/3/7/14/21/30 after applying via `/calendar/reminders/due` (`source: "job"`). The agent also proposes a saved weekly-review note on Sundays.

## AI

| Method | Path |
| --- | --- |
| GET | `/ai/status` |
| GET | `/ai/conversations` |
| GET / DELETE | `/ai/conversations/{conversation_id}` |
| POST | `/ai/chat` |
| POST | `/ai/checkin` |
| GET | `/ai/actions?status=proposed\|confirmed\|rejected` |
| POST | `/ai/actions/{action_id}/confirm` |
| POST | `/ai/actions/{action_id}/reject` |
| POST | `/ai/briefing` |
| POST | `/ai/weekly-review` |
| POST | `/ai/agent/run` |

AI mutations are persisted as `proposed` actions and only applied on `/confirm`.

`/ai/agent/run` evaluates autonomous triggers — daily plan, exam countdowns, interview follow-ups, overdue tasks and habit check-ins — and proposes actions with `source: "agent"`. Proposals are deduplicated for 20 hours per trigger, so running it repeatedly is safe. Confirmations and rejections apply to agent proposals exactly like chat proposals.

`/ai/chat` returns `{ conversation_id, reply, provider, actions, suggestions[] }`; `/ai/checkin` returns `{ message, suggestions[], provider }` without saving a conversation. Gemini requests retry once on 429/5xx and fall back to a lite model automatically.

## Settings

| Method | Path |
| --- | --- |
| GET / PATCH | `/settings/preferences` |
| GET | `/settings/export` |
| DELETE | `/settings/account` |

## Errors

`{ "detail": "message" }` with standard status codes: `400` validation, `401` unauthenticated, `403` CSRF/forbidden, `404` not found, `409` conflict, `422` schema validation.
