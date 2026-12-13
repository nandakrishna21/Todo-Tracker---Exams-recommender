TASK_CATEGORIES = [
    "Personal",
    "Work",
    "Government Exams",
    "IT Career",
    "Learning",
    "Health",
    "Fitness",
    "Finance",
    "Family",
    "Other",
]

PRIORITIES = ["Critical", "High", "Medium", "Low"]

TASK_STATUSES = ["Not Started", "In Progress", "Completed", "Cancelled", "Deferred"]

RECURRENCES = ["none", "daily", "weekly", "monthly"]

HABIT_CATEGORIES = ["Personal", "Health", "Fitness", "Learning", "Career", "Finance", "Other"]

HABIT_STATUSES = ["completed", "skipped", "missed"]

TOPIC_STATUSES = ["Not Started", "Learning", "Practiced", "Completed", "Needs Revision"]

REVISION_STATUSES = ["Not Started", "Due", "Done"]

EXAM_STATUSES = ["Not Started", "Preparing", "On Track", "Needs Attention", "Complete"]

JOB_STATUSES = [
    "Interested",
    "Saved",
    "Preparing Application",
    "Applied",
    "Assessment",
    "Interview Scheduled",
    "Interviewing",
    "Offer Received",
    "Rejected",
    "Withdrawn",
]

JOB_STATUS_ALIASES = {"preparing": "Preparing Application", "offer": "Offer Received"}

INTERVIEW_ROUNDS = [
    "HR Screening",
    "Communication Round",
    "Technical Assessment",
    "Technical Interview",
    "Managerial Round",
    "Final HR Round",
    "Offer Discussion",
]

INTERVIEW_STATUSES = ["scheduled", "completed", "passed", "failed", "cancelled"]

INTERVIEW_RESULTS = ["", "Pending", "Selected", "Rejected", "On Hold", "Next Round"]

GOAL_CATEGORIES = [
    "Career",
    "Government Exams",
    "Technical Skills",
    "Health",
    "Fitness",
    "Finance",
    "Personal Development",
    "Learning",
]

GOAL_STATUSES = ["Active", "Completed", "Paused", "Abandoned"]

GOAL_PERIODS = ["Daily", "Weekly", "Monthly", "Yearly"]

NOTE_CATEGORIES = ["General", "Idea", "Learning", "Career", "Exam", "Journal", "Personal"]

EVENT_CATEGORIES = ["Personal", "Exam", "Career", "Study", "Habit", "Task", "Reminder", "Other"]

AI_PROVIDERS = ["auto", "gemini", "openrouter", "ollama", "disabled"]

MOTIVATIONS = [
    "Small steps every day build an extraordinary life.",
    "Progress, not perfection. Keep moving forward.",
    "Your future self is watching. Make them proud.",
    "Consistency is the quiet engine of success.",
    "One focused hour is worth ten distracted ones.",
    "You do not need more time. You need more direction.",
    "Show up for the work even when motivation is low.",
    "Every completed task is a vote for the person you want to become.",
]


def check_choice(value: str, allowed: list[str], field: str) -> str:
    if value not in allowed:
        from fastapi import HTTPException

        raise HTTPException(status_code=422, detail=f"{field} must be one of: {', '.join(allowed)}")
    return value
