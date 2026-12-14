from datetime import date, datetime, time
from datetime import date as DateType
from typing import Any, List, Optional

from pydantic import BaseModel, ConfigDict, EmailStr, Field, field_validator


class ORMModel(BaseModel):
    model_config = ConfigDict(from_attributes=True)


# ---------------------------------------------------------------- auth / users
class RegisterIn(BaseModel):
    email: EmailStr
    full_name: str = Field(min_length=1, max_length=120)
    password: str = Field(min_length=8, max_length=128)
    timezone: str = "Asia/Kolkata"


class LoginIn(BaseModel):
    email: EmailStr
    password: str


class UserOut(ORMModel):
    id: int
    email: EmailStr
    full_name: str
    timezone: str
    created_at: Optional[datetime] = None


class UserUpdate(BaseModel):
    full_name: Optional[str] = Field(default=None, min_length=1, max_length=120)
    timezone: Optional[str] = None


class ChangePasswordIn(BaseModel):
    current_password: str
    new_password: str = Field(min_length=8, max_length=128)


class PreferencesOut(ORMModel):
    theme: str = "system"
    daily_study_target_minutes: int = 120
    weekly_study_target_minutes: int = 900
    notifications_enabled: bool = True
    browser_notifications_enabled: bool = False
    reminder_lead_minutes: int = 15
    ai_provider: str = "auto"
    ai_model: str = ""


class PreferencesUpdate(BaseModel):
    theme: Optional[str] = None
    daily_study_target_minutes: Optional[int] = Field(default=None, ge=0, le=1440)
    weekly_study_target_minutes: Optional[int] = Field(default=None, ge=0, le=10080)
    notifications_enabled: Optional[bool] = None
    browser_notifications_enabled: Optional[bool] = None
    reminder_lead_minutes: Optional[int] = Field(default=None, ge=0, le=240)
    ai_provider: Optional[str] = None
    ai_model: Optional[str] = None


class DeleteAccountIn(BaseModel):
    password: str


# ---------------------------------------------------------------------- tasks
class SubtaskIn(BaseModel):
    title: str = Field(min_length=1, max_length=300)
    is_done: bool = False
    sort_order: float = 0


class SubtaskUpdate(BaseModel):
    title: Optional[str] = Field(default=None, min_length=1, max_length=300)
    is_done: Optional[bool] = None
    sort_order: Optional[float] = None


class SubtaskOut(ORMModel):
    id: int
    title: str
    is_done: bool
    sort_order: float


class TaskCreate(BaseModel):
    title: str = Field(min_length=1, max_length=300)
    description: str = ""
    category: str = "Personal"
    priority: str = "Medium"
    status: str = "Not Started"
    due_date: Optional[date] = None
    start_at: Optional[datetime] = None
    end_at: Optional[datetime] = None
    estimated_minutes: int = Field(default=0, ge=0, le=100000)
    actual_minutes: int = Field(default=0, ge=0, le=100000)
    recurrence: str = "none"
    reminder_at: Optional[datetime] = None
    tags: List[str] = Field(default_factory=list)
    notes: str = ""
    exam_id: Optional[int] = None
    job_application_id: Optional[int] = None
    goal_id: Optional[int] = None
    habit_id: Optional[int] = None
    interview_id: Optional[int] = None
    subtasks: List[SubtaskIn] = Field(default_factory=list)

    @field_validator("title")
    @classmethod
    def title_not_blank(cls, value: str) -> str:
        if not value.strip():
            raise ValueError("Task title cannot be blank")
        return value.strip()


class TaskUpdate(BaseModel):
    title: Optional[str] = Field(default=None, min_length=1, max_length=300)
    description: Optional[str] = None
    category: Optional[str] = None
    priority: Optional[str] = None
    status: Optional[str] = None
    due_date: Optional[date] = None
    start_at: Optional[datetime] = None
    end_at: Optional[datetime] = None
    estimated_minutes: Optional[int] = Field(default=None, ge=0)
    actual_minutes: Optional[int] = Field(default=None, ge=0)
    recurrence: Optional[str] = None
    reminder_at: Optional[datetime] = None
    tags: Optional[List[str]] = None
    notes: Optional[str] = None
    sort_order: Optional[float] = None
    exam_id: Optional[int] = None
    job_application_id: Optional[int] = None
    goal_id: Optional[int] = None
    habit_id: Optional[int] = None
    interview_id: Optional[int] = None
    expected_updated_at: Optional[datetime] = None


class TaskOut(ORMModel):
    id: int
    title: str
    description: str
    category: str
    priority: str
    status: str
    due_date: Optional[date]
    start_at: Optional[datetime]
    end_at: Optional[datetime]
    estimated_minutes: int
    actual_minutes: int
    recurrence: str
    reminder_at: Optional[datetime]
    tags: List[str]
    notes: str
    sort_order: float
    completed_at: Optional[datetime]
    exam_id: Optional[int]
    job_application_id: Optional[int]
    goal_id: Optional[int]
    habit_id: Optional[int]
    interview_id: Optional[int]
    created_at: Optional[datetime]
    updated_at: Optional[datetime]
    subtasks: List[SubtaskOut] = Field(default_factory=list)


class TaskReorderIn(BaseModel):
    ids: List[int]


class BulkTaskIn(BaseModel):
    ids: List[int] = Field(min_length=1)
    action: str


class PostponeIn(BaseModel):
    days: int = Field(default=1, ge=-365, le=365)


# --------------------------------------------------------------------- habits
class HabitCreate(BaseModel):
    name: str = Field(min_length=1, max_length=160)
    description: str = ""
    category: str = "Personal"
    icon: str = "sparkles"
    frequency: str = "daily"
    target_per_week: int = Field(default=7, ge=1, le=7)
    preferred_time: Optional[time] = None
    reminder_at: Optional[datetime] = None
    start_date: Optional[date] = None
    is_active: bool = True
    paused_until: Optional[date] = None


class HabitUpdate(BaseModel):
    name: Optional[str] = Field(default=None, min_length=1, max_length=160)
    description: Optional[str] = None
    category: Optional[str] = None
    icon: Optional[str] = None
    frequency: Optional[str] = None
    target_per_week: Optional[int] = Field(default=None, ge=1, le=7)
    preferred_time: Optional[time] = None
    reminder_at: Optional[datetime] = None
    start_date: Optional[date] = None
    is_active: Optional[bool] = None
    paused_until: Optional[date] = None


class HabitLogIn(BaseModel):
    date: Optional[DateType] = None
    status: str = "completed"
    note: str = ""


class HabitLogOut(ORMModel):
    id: int
    date: DateType
    status: str
    note: str


class HabitOut(ORMModel):
    id: int
    name: str
    description: str
    category: str
    icon: str
    frequency: str
    target_per_week: int
    preferred_time: Optional[time]
    reminder_at: Optional[datetime]
    start_date: date
    is_active: bool
    paused_until: Optional[date] = None


# ------------------------------------------------------------------- routines
class RoutineActivityIn(BaseModel):
    id: Optional[int] = None
    title: str = Field(min_length=1, max_length=200)
    start_time: str = Field(default="06:00", pattern=r"^\d{2}:\d{2}$")
    end_time: str = Field(default="06:30", pattern=r"^\d{2}:\d{2}$")
    sort_order: float = 0


class RoutineCreate(BaseModel):
    name: str = Field(min_length=1, max_length=160)
    description: str = ""
    weekdays: List[int] = Field(default_factory=lambda: [0, 1, 2, 3, 4, 5, 6])
    is_active: bool = True
    activities: List[RoutineActivityIn] = Field(default_factory=list)


class RoutineUpdate(BaseModel):
    name: Optional[str] = Field(default=None, min_length=1, max_length=160)
    description: Optional[str] = None
    weekdays: Optional[List[int]] = None
    is_active: Optional[bool] = None
    activities: Optional[List[RoutineActivityIn]] = None


class RoutineToggleIn(BaseModel):
    date: Optional[DateType] = None
    completed: bool = True


# ----------------------------------------------------------- calendar/reminder
class EventCreate(BaseModel):
    title: str = Field(min_length=1, max_length=200)
    description: str = ""
    category: str = "Personal"
    start_at: datetime
    end_at: Optional[datetime] = None
    all_day: bool = False
    recurrence: str = "none"
    reminder_at: Optional[datetime] = None


class EventUpdate(BaseModel):
    title: Optional[str] = Field(default=None, min_length=1, max_length=200)
    description: Optional[str] = None
    category: Optional[str] = None
    start_at: Optional[datetime] = None
    end_at: Optional[datetime] = None
    all_day: Optional[bool] = None
    recurrence: Optional[str] = None
    reminder_at: Optional[datetime] = None


class ReminderCreate(BaseModel):
    title: str = Field(min_length=1, max_length=300)
    remind_at: datetime
    related_type: str = ""
    related_id: Optional[int] = None


class ReminderUpdate(BaseModel):
    title: Optional[str] = Field(default=None, min_length=1, max_length=300)
    remind_at: Optional[datetime] = None
    is_done: Optional[bool] = None


# ---------------------------------------------------------------------- exams
class ExamCreate(BaseModel):
    name: str = Field(min_length=1, max_length=200)
    organization: str = ""
    notification_date: Optional[date] = None
    application_deadline: Optional[date] = None
    exam_date: Optional[date] = None
    admit_card_date: Optional[date] = None
    stage: str = "Notification"
    eligibility_notes: str = ""
    preparation_status: str = "Not Started"
    important_links: List[dict] = Field(default_factory=list)
    notes: str = ""


class ExamUpdate(BaseModel):
    name: Optional[str] = Field(default=None, min_length=1, max_length=200)
    organization: Optional[str] = None
    notification_date: Optional[date] = None
    application_deadline: Optional[date] = None
    exam_date: Optional[date] = None
    admit_card_date: Optional[date] = None
    stage: Optional[str] = None
    eligibility_notes: Optional[str] = None
    preparation_status: Optional[str] = None
    important_links: Optional[List[dict]] = None
    notes: Optional[str] = None


class SubjectCreate(BaseModel):
    name: str = Field(min_length=1, max_length=160)
    sort_order: float = 0


class SubjectUpdate(BaseModel):
    name: Optional[str] = Field(default=None, min_length=1, max_length=160)
    sort_order: Optional[float] = None


class TopicCreate(BaseModel):
    name: str = Field(min_length=1, max_length=200)
    priority: str = "Medium"
    learning_status: str = "Not Started"
    study_minutes: int = Field(default=0, ge=0)
    completion_percentage: int = Field(default=0, ge=0, le=100)
    revision_status: str = "Not Started"
    notes: str = ""
    resource_links: List[str] = Field(default_factory=list)


class TopicUpdate(BaseModel):
    name: Optional[str] = Field(default=None, min_length=1, max_length=200)
    priority: Optional[str] = None
    learning_status: Optional[str] = None
    study_minutes: Optional[int] = Field(default=None, ge=0)
    completion_percentage: Optional[int] = Field(default=None, ge=0, le=100)
    revision_status: Optional[str] = None
    notes: Optional[str] = None
    resource_links: Optional[List[str]] = None


class StudySessionCreate(BaseModel):
    exam_id: Optional[int] = None
    subject_id: Optional[int] = None
    topic_id: Optional[int] = None
    started_at: Optional[datetime] = None
    ended_at: Optional[datetime] = None
    duration_minutes: int = Field(default=0, ge=0, le=100000)
    mode: str = "custom"
    notes: str = ""


class StudySessionUpdate(BaseModel):
    duration_minutes: Optional[int] = Field(default=None, ge=0)
    notes: Optional[str] = None
    ended_at: Optional[datetime] = None
    mode: Optional[str] = None


class MockScoreIn(BaseModel):
    subject_id: Optional[int] = None
    subject_name: str = ""
    marks_obtained: float = 0
    total_marks: float = 0


class MockTestCreate(BaseModel):
    exam_id: int
    name: str = Field(min_length=1, max_length=200)
    taken_on: Optional[date] = None
    total_marks: float = Field(default=0, ge=0)
    marks_obtained: float = Field(default=0, ge=0)
    attempted: int = Field(default=0, ge=0)
    correct: int = Field(default=0, ge=0)
    incorrect: int = Field(default=0, ge=0)
    time_minutes: int = Field(default=0, ge=0)
    mistakes: str = ""
    improvement_notes: str = ""
    scores: List[MockScoreIn] = Field(default_factory=list)


class MockTestUpdate(BaseModel):
    name: Optional[str] = Field(default=None, min_length=1, max_length=200)
    taken_on: Optional[date] = None
    total_marks: Optional[float] = Field(default=None, ge=0)
    marks_obtained: Optional[float] = Field(default=None, ge=0)
    attempted: Optional[int] = Field(default=None, ge=0)
    correct: Optional[int] = Field(default=None, ge=0)
    incorrect: Optional[int] = Field(default=None, ge=0)
    time_minutes: Optional[int] = Field(default=None, ge=0)
    mistakes: Optional[str] = None
    improvement_notes: Optional[str] = None
    scores: Optional[List[MockScoreIn]] = None


# --------------------------------------------------------------------- career
class JobCreate(BaseModel):
    company: str = Field(min_length=1, max_length=200)
    job_title: str = Field(min_length=1, max_length=200)
    job_description: str = ""
    job_url: str = ""
    location: str = ""
    work_mode: str = ""
    salary_range: str = ""
    required_skills: str = ""
    application_date: Optional[date] = None
    resume_version: str = ""
    cover_letter: str = ""
    recruiter_name: str = ""
    recruiter_contact: str = ""
    follow_up_date: Optional[date] = None
    notes: str = ""
    status: str = "Interested"


class JobUpdate(BaseModel):
    company: Optional[str] = Field(default=None, min_length=1, max_length=200)
    job_title: Optional[str] = Field(default=None, min_length=1, max_length=200)
    job_description: Optional[str] = None
    job_url: Optional[str] = None
    location: Optional[str] = None
    work_mode: Optional[str] = None
    salary_range: Optional[str] = None
    required_skills: Optional[str] = None
    application_date: Optional[date] = None
    resume_version: Optional[str] = None
    cover_letter: Optional[str] = None
    recruiter_name: Optional[str] = None
    recruiter_contact: Optional[str] = None
    follow_up_date: Optional[date] = None
    notes: Optional[str] = None
    status: Optional[str] = None


class InterviewCreate(BaseModel):
    job_application_id: Optional[int] = None
    company: str = Field(min_length=1, max_length=200)
    role: str = ""
    round: str = "HR Screening"
    interview_date: date
    interview_time: str = Field(default="10:00", pattern=r"^\d{2}:\d{2}$")
    mode: str = "Online"
    meeting_link: str = ""
    interviewer_name: str = ""
    contact_details: str = ""
    preparation_notes: str = ""
    expected_questions: str = ""
    actual_questions: str = ""
    feedback: str = ""
    result: str = ""
    next_round_date: Optional[date] = None
    status: str = "scheduled"


class InterviewUpdate(BaseModel):
    job_application_id: Optional[int] = None
    company: Optional[str] = Field(default=None, min_length=1, max_length=200)
    role: Optional[str] = None
    round: Optional[str] = None
    interview_date: Optional[date] = None
    interview_time: Optional[str] = Field(default=None, pattern=r"^\d{2}:\d{2}$")
    mode: Optional[str] = None
    meeting_link: Optional[str] = None
    interviewer_name: Optional[str] = None
    contact_details: Optional[str] = None
    preparation_notes: Optional[str] = None
    expected_questions: Optional[str] = None
    actual_questions: Optional[str] = None
    feedback: Optional[str] = None
    result: Optional[str] = None
    next_round_date: Optional[date] = None
    status: Optional[str] = None


class InterviewNoteIn(BaseModel):
    content: str = Field(min_length=1)


# ---------------------------------------------------------------------- goals
class MilestoneIn(BaseModel):
    title: str = Field(min_length=1, max_length=300)
    target_date: Optional[date] = None
    sort_order: float = 0


class MilestoneUpdate(BaseModel):
    title: Optional[str] = Field(default=None, min_length=1, max_length=300)
    target_date: Optional[date] = None
    sort_order: Optional[float] = None
    is_done: Optional[bool] = None


class GoalCreate(BaseModel):
    title: str = Field(min_length=1, max_length=200)
    description: str = ""
    category: str = "Personal Development"
    start_date: Optional[date] = None
    target_date: Optional[date] = None
    progress_percentage: int = Field(default=0, ge=0, le=100)
    status: str = "Active"
    notes: str = ""
    milestones: List[MilestoneIn] = Field(default_factory=list)


class GoalUpdate(BaseModel):
    title: Optional[str] = Field(default=None, min_length=1, max_length=200)
    description: Optional[str] = None
    category: Optional[str] = None
    start_date: Optional[date] = None
    target_date: Optional[date] = None
    progress_percentage: Optional[int] = Field(default=None, ge=0, le=100)
    status: Optional[str] = None
    notes: Optional[str] = None
    milestones: Optional[List[MilestoneIn]] = None


# ---------------------------------------------------------------- notes/journal
class NoteCreate(BaseModel):
    title: str = Field(min_length=1, max_length=200)
    content: str = ""
    category: str = "General"
    tags: List[str] = Field(default_factory=list)
    is_pinned: bool = False
    linked_type: str = ""
    linked_id: Optional[int] = None


class NoteUpdate(BaseModel):
    title: Optional[str] = Field(default=None, min_length=1, max_length=200)
    content: Optional[str] = None
    category: Optional[str] = None
    tags: Optional[List[str]] = None
    is_pinned: Optional[bool] = None
    linked_type: Optional[str] = None
    linked_id: Optional[int] = None


class JournalIn(BaseModel):
    entry_date: Optional[date] = None
    achievements: str = ""
    challenges: str = ""
    lessons: str = ""
    tomorrow_priorities: str = ""


# ------------------------------------------------------------------------ AI
class ChatIn(BaseModel):
    message: str = Field(min_length=1, max_length=4000)
    conversation_id: Optional[int] = None


class ActionResultOut(BaseModel):
    id: int
    action_type: str
    payload: dict
    status: str
    result: str


class ExportOut(BaseModel):
    exported_at: datetime
    user: dict
    data: dict
