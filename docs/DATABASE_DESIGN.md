# LifeOS — Database Design

Default engine: SQLite (development, single user). Production: PostgreSQL. Both are accessed through SQLAlchemy 2.0.

## Conventions
- Every user-owned table has `user_id` (FK `users.id`, indexed, `ON DELETE CASCADE`).
- All tables carry `created_at`; mutable tables carry `updated_at`.
- Dates are ISO `DATE`; times that represent instants are stored as timezone-aware UTC and rendered in the user's IANA timezone.
- JSON-ish flexible fields (tags, links, weekdays) are stored as JSON text via SQLAlchemy `JSON`.
- Ownership is enforced in every query with `WHERE user_id = current_user.id`.

## Tables

### users
`id PK`, `email UNIQUE`, `full_name`, `password_hash`, `timezone` (default `Asia/Kolkata`), `is_active`, timestamps.

### user_preferences (1:1 users)
`user_id PK/FK`, `theme` (light|dark|system), `daily_study_target_minutes` (default 120), `weekly_study_target_minutes` (default 900), `notifications_enabled` (bool), `browser_notifications_enabled` (bool), `reminder_lead_minutes` (default 15), `ai_provider` (disabled|gemini|openrouter|ollama), `ai_model`, timestamps.

### tasks
`id PK`, `user_id`, `title`, `description`, `category`, `priority`, `status`, `due_date`, `start_at`, `end_at`, `estimated_minutes`, `actual_minutes`, `recurrence`, `reminder_at`, `tags` JSON, `notes`, `sort_order` (float), `completed_at`, `exam_id`, `job_application_id`, `goal_id`, `habit_id`, `interview_id`, timestamps. Indexes: `(user_id, due_date)`, `(user_id, status)`, `(user_id, sort_order)`.

### subtasks
`id PK`, `user_id`, `task_id`, `title`, `is_done`, `sort_order`, timestamp. Index `(task_id)`.

### task_activities
Immutable history: `id`, `user_id`, `task_id`, `action`, `detail`, `created_at`. Index `(user_id, task_id, created_at)`.

### habits
`id`, `user_id`, `name`, `description`, `category`, `icon`, `frequency` (daily|weekly), `target_per_week`, `preferred_time`, `reminder_at`, `start_date`, `is_active`, timestamps.

### habit_logs
`id`, `user_id`, `habit_id`, `date`, `status` (completed|skipped|missed), `note`, `created_at`. UNIQUE `(habit_id, date)`.

### routines / routine_activities / routine_logs
- `routines`: `id`, `user_id`, `name`, `description`, `weekdays` JSON (0-6), `is_active`.
- `routine_activities`: `id`, `user_id`, `routine_id`, `title`, `start_time` ("HH:MM"), `end_time`, `sort_order`.
- `routine_logs`: `id`, `user_id`, `routine_activity_id`, `date`, `completed`; UNIQUE `(routine_activity_id, date)`.

### exams / exam_subjects / exam_topics
- `exams`: `id`, `user_id`, `name`, `organization`, `notification_date`, `application_deadline`, `exam_date`, `admit_card_date`, `stage`, `eligibility_notes`, `preparation_status`, `important_links` JSON, `notes`, timestamps.
- `exam_subjects`: `id`, `user_id`, `exam_id`, `name`, `sort_order`.
- `exam_topics`: `id`, `user_id`, `exam_id`, `subject_id`, `name`, `priority`, `learning_status` (not_started|learning|practiced|completed|needs_revision), `study_minutes`, `completion_percentage`, `revision_status`, `notes`, `resource_links` JSON.

### study_sessions
`id`, `user_id`, `exam_id`, `subject_id`, `topic_id`, `started_at`, `ended_at`, `duration_minutes`, `mode` (pomodoro|custom), `notes`, `created_at`. Index `(user_id, started_at)`.

### mock_tests / mock_test_subject_scores
- `mock_tests`: `id`, `user_id`, `exam_id`, `name`, `taken_on`, `total_marks`, `marks_obtained`, `attempted`, `correct`, `incorrect`, `time_minutes`, `mistakes`, `improvement_notes`, timestamps.
- `mock_test_subject_scores`: `id`, `user_id`, `mock_test_id`, `subject_id` nullable, `subject_name`, `marks_obtained`, `total_marks`.

### job_applications
`id`, `user_id`, `company`, `job_title`, `job_description`, `job_url`, `location`, `work_mode`, `salary_range`, `required_skills`, `application_date`, `resume_version`, `cover_letter`, `recruiter_name`, `recruiter_contact`, `follow_up_date`, `notes`, `status` (interested|saved|preparing|applied|assessment|interview_scheduled|interviewing|offer|rejected|withdrawn), timestamps. Index `(user_id, status)`.

### interviews / interview_notes
- `interviews`: `id`, `user_id`, `job_application_id` nullable, `company`, `role`, `round` (hr_screening|communication|technical_assessment|technical|managerial|final_hr|offer_discussion), `interview_date`, `interview_time`, `mode`, `meeting_link`, `interviewer_name`, `contact_details`, `preparation_notes`, `expected_questions`, `actual_questions`, `feedback`, `result`, `next_round_date`, `status` (scheduled|completed|passed|failed|cancelled), timestamps. Index `(user_id, interview_date)`.
- `interview_notes`: `id`, `user_id`, `interview_id`, `content`, `created_at`.

### calendar_events / reminders
- `calendar_events`: `id`, `user_id`, `title`, `description`, `category`, `start_at`, `end_at`, `all_day`, `recurrence`, `reminder_at`, timestamps. Index `(user_id, start_at)`.
- `reminders`: `id`, `user_id`, `title`, `remind_at`, `is_done`, `related_type`, `related_id`, `created_at`. Index `(user_id, remind_at)`.

### goals / goal_milestones
- `goals`: `id`, `user_id`, `title`, `description`, `category`, `start_date`, `target_date`, `progress_percentage`, `status`, `notes`, timestamps.
- `goal_milestones`: `id`, `user_id`, `goal_id`, `title`, `is_done`, `target_date`, `sort_order`, `completed_at`.

### notes / journal_entries
- `notes`: `id`, `user_id`, `title`, `content`, `category`, `tags` JSON, `is_pinned`, `linked_type`, `linked_id`, timestamps. Index `(user_id, is_pinned)`.
- `journal_entries`: `id`, `user_id`, `entry_date`, `achievements`, `challenges`, `lessons`, `tomorrow_priorities`, timestamps. UNIQUE `(user_id, entry_date)`.

### notifications
`id`, `user_id`, `title`, `body`, `read_at`, `link`, `created_at`. Index `(user_id, read_at)`.

### ai_conversations / ai_messages / ai_action_logs
- `ai_conversations`: `id`, `user_id`, `title`, timestamps.
- `ai_messages`: `id`, `user_id`, `conversation_id`, `role` (user|assistant), `content`, `created_at`.
- `ai_action_logs`: `id`, `user_id`, `conversation_id` nullable, `action_type`, `payload` JSON, `status` (proposed|confirmed|rejected|executed|failed), `result`, timestamps.

## Deleting a user
Cascades remove every owned row (including notes, journals, applications and AI logs). The API requires the account password before deletion and returns a confirmation summary.

## Migrations
Alembic lives in `backend/alembic`. New installs either run `alembic upgrade head` (production) or rely on `Base.metadata.create_all` at startup (local development convenience).
