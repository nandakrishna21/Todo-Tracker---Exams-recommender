from __future__ import annotations

from datetime import date, datetime, time, timedelta, timezone
from zoneinfo import ZoneInfo

from fastapi import APIRouter, Depends
from sqlalchemy import func
from sqlalchemy.orm import Session

from ..constants import MOTIVATIONS
from ..database import get_db
from ..deps import get_current_user, user_today
from ..models import (
    Exam,
    Goal,
    Habit,
    HabitLog,
    Interview,
    JobApplication,
    Reminder,
    Routine,
    RoutineLog,
    StudySession,
    Task,
    User,
    UserPreference,
)
from ..serializers import goal_dict, streak_for

router = APIRouter(prefix="/dashboard", tags=["dashboard"])


def _tz(user: User) -> ZoneInfo:
    try:
        return ZoneInfo(user.timezone or "UTC")
    except Exception:
        return timezone.utc


@router.get("")
def dashboard(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    tz = _tz(user)
    now_local = datetime.now(tz)
    today = now_local.date()
    week_start = today - timedelta(days=today.weekday())
    tomorrow = today + timedelta(days=1)

    prefs = db.get(UserPreference, user.id)
    if not prefs:
        prefs = UserPreference(user_id=user.id)
        db.add(prefs)
        db.commit()

    tasks = (
        db.query(Task)
        .filter(Task.user_id == user.id, Task.due_date == today)
        .order_by(Task.sort_order.asc(), Task.id.asc())
        .all()
    )
    task_items = [
        {
            "id": t.id,
            "title": t.title,
            "priority": t.priority,
            "status": t.status,
            "category": t.category,
            "due_date": t.due_date,
            "estimated_minutes": t.estimated_minutes,
        }
        for t in tasks
    ]
    completed_tasks = sum(1 for t in tasks if t.status == "Completed")
    overdue = (
        db.query(func.count(Task.id))
        .filter(
            Task.user_id == user.id,
            Task.due_date < today,
            Task.status.in_(["Not Started", "In Progress", "Deferred"]),
        )
        .scalar()
        or 0
    )
    priorities = (
        db.query(Task)
        .filter(
            Task.user_id == user.id,
            Task.status.notin_(["Completed", "Cancelled"]),
            Task.priority.in_(["Critical", "High"]),
        )
        .order_by(Task.due_date.asc().nullslast())
        .limit(6)
        .all()
    )

    habits = (
        db.query(Habit)
        .filter(Habit.user_id == user.id, Habit.is_active.is_(True))
        .order_by(Habit.id.asc())
        .all()
    )
    habit_items = []
    habits_completed = 0
    for habit in habits:
        today_log = next((lg for lg in habit.logs if lg.date == today), None)
        if today_log and today_log.status == "completed":
            habits_completed += 1
        current, _ = streak_for(list(habit.logs), today)
        habit_items.append(
            {
                "id": habit.id,
                "name": habit.name,
                "icon": habit.icon,
                "category": habit.category,
                "status": today_log.status if today_log else None,
                "streak": current,
            }
        )

    study_cutoff = datetime.combine(week_start - timedelta(days=1), time.min)
    sessions = (
        db.query(StudySession)
        .filter(
            StudySession.user_id == user.id,
            StudySession.started_at >= study_cutoff,
        )
        .all()
    )
    today_minutes = 0
    week_minutes = 0
    for session in sessions:
        started = session.started_at
        if started.tzinfo is None:
            started = started.replace(tzinfo=timezone.utc)
        local_day = started.astimezone(tz).date()
        if local_day == today:
            today_minutes += session.duration_minutes
        if week_start <= local_day <= today:
            week_minutes += session.duration_minutes

    exams = (
        db.query(Exam)
        .filter(Exam.user_id == user.id)
        .order_by(Exam.exam_date.asc().nullslast())
        .all()
    )
    upcoming_exams = []
    for exam in exams:
        if exam.exam_date and exam.exam_date >= today:
            upcoming_exams.append(
                {
                    "id": exam.id,
                    "name": exam.name,
                    "exam_date": exam.exam_date,
                    "days_left": (exam.exam_date - today).days,
                    "application_deadline": exam.application_deadline,
                    "status": exam.preparation_status,
                }
            )
    upcoming_exams = upcoming_exams[:3]

    interviews = (
        db.query(Interview)
        .filter(
            Interview.user_id == user.id,
            Interview.interview_date >= today,
            Interview.status == "scheduled",
        )
        .order_by(Interview.interview_date.asc(), Interview.interview_time.asc())
        .limit(5)
        .all()
    )
    interview_items = [
        {
            "id": i.id,
            "company": i.company,
            "role": i.role,
            "round": i.round,
            "interview_date": i.interview_date,
            "interview_time": i.interview_time,
            "days_left": (i.interview_date - today).days,
        }
        for i in interviews
    ]

    followup_jobs = (
        db.query(JobApplication)
        .filter(
            JobApplication.user_id == user.id,
            JobApplication.follow_up_date.isnot(None),
            JobApplication.follow_up_date <= today + timedelta(days=7),
            JobApplication.status.notin_(["Offer Received", "Rejected", "Withdrawn"]),
        )
        .order_by(JobApplication.follow_up_date.asc())
        .limit(5)
        .all()
    )
    followups = [
        {
            "id": j.id,
            "company": j.company,
            "job_title": j.job_title,
            "follow_up_date": j.follow_up_date,
            "status": j.status,
        }
        for j in followup_jobs
    ]

    reminders = (
        db.query(Reminder)
        .filter(
            Reminder.user_id == user.id,
            Reminder.is_done.is_(False),
            Reminder.remind_at <= datetime.now(timezone.utc) + timedelta(days=7),
        )
        .order_by(Reminder.remind_at.asc())
        .limit(5)
        .all()
    )
    reminder_items = [
        {"id": r.id, "title": r.title, "remind_at": r.remind_at} for r in reminders
    ]

    goals = (
        db.query(Goal)
        .filter(Goal.user_id == user.id, Goal.status == "Active")
        .order_by(Goal.id.desc())
        .limit(4)
        .all()
    )

    routine = (
        db.query(Routine)
        .filter(Routine.user_id == user.id, Routine.is_active.is_(True))
        .all()
    )
    routine_blocks = []
    for item in routine:
        if today.weekday() not in (item.weekdays or []):
            continue
        activity_ids = [a.id for a in item.activities]
        done_ids = set()
        if activity_ids:
            logs = (
                db.query(RoutineLog)
                .filter(
                    RoutineLog.user_id == user.id,
                    RoutineLog.date == today,
                    RoutineLog.routine_activity_id.in_(activity_ids),
                    RoutineLog.completed.is_(True),
                )
                .all()
            )
            done_ids = {lg.routine_activity_id for lg in logs}
        for activity in item.activities:
            routine_blocks.append(
                {
                    "id": activity.id,
                    "title": activity.title,
                    "start_time": activity.start_time,
                    "end_time": activity.end_time,
                    "completed": activity.id in done_ids,
                }
            )
    routine_blocks.sort(key=lambda b: b["start_time"])

    pending_priorities = len(priorities)
    parts = []
    if tasks:
        parts.append(completed_tasks / len(tasks))
    if habits:
        parts.append(habits_completed / len(habits))
    target = max(1, prefs.daily_study_target_minutes)
    parts.append(min(1.0, today_minutes / target))
    percent = round(sum(parts) / len(parts) * 100) if parts else 0

    hour = now_local.hour
    greeting = "Good morning" if hour < 12 else "Good afternoon" if hour < 17 else "Good evening"
    motivation = MOTIVATIONS[today.toordinal() % len(MOTIVATIONS)]

    alerts = []
    if overdue:
        alerts.append({"type": "overdue", "title": f"{overdue} overdue task(s)", "link": "/tasks"})
    for exam in exams:
        if exam.application_deadline and 0 <= (exam.application_deadline - today).days <= 7:
            alerts.append(
                {
                    "type": "exam",
                    "title": f"{exam.name}: application deadline in {(exam.application_deadline - today).days} day(s)",
                    "link": f"/exams/{exam.id}",
                }
            )
    for interview in interviews:
        if interview.interview_date <= today + timedelta(days=2):
            alerts.append(
                {
                    "type": "interview",
                    "title": f"Interview with {interview.company} on {interview.interview_date}",
                    "link": "/career",
                }
            )
    for job in followup_jobs:
        if job.follow_up_date and job.follow_up_date <= today:
            alerts.append(
                {
                    "type": "followup",
                    "title": f"Follow up with {job.company}",
                    "link": "/career",
                }
            )

    return {
        "date": today,
        "day": today.strftime("%A"),
        "greeting": f"{greeting}, {user.full_name.split()[0]}",
        "motivational_message": motivation,
        "progress": {
            "percent": percent,
            "tasks_completed": completed_tasks,
            "tasks_total": len(tasks),
            "habits_completed": habits_completed,
            "habits_total": len(habits),
            "study_minutes": today_minutes,
            "study_target": prefs.daily_study_target_minutes,
            "pending_priorities": pending_priorities,
        },
        "tasks": {
            "items": task_items,
            "completed": completed_tasks,
            "pending": len(tasks) - completed_tasks,
            "overdue": int(overdue),
            "total": len(tasks),
        },
        "habits": {"items": habit_items, "completed": habits_completed, "total": len(habits)},
        "study": {
            "today_minutes": today_minutes,
            "week_minutes": week_minutes,
            "daily_target": prefs.daily_study_target_minutes,
            "weekly_target": prefs.weekly_study_target_minutes,
        },
        "upcoming_exams": upcoming_exams,
        "upcoming_interviews": interview_items,
        "followups": followups,
        "reminders": reminder_items,
        "goals": [goal_dict(g) for g in goals],
        "routine": {"items": routine_blocks, "date": today},
        "priorities": [
            {
                "id": p.id,
                "title": p.title,
                "priority": p.priority,
                "due_date": p.due_date,
                "status": p.status,
            }
            for p in priorities
        ],
        "alerts": alerts,
        "tomorrow_task_count": db.query(func.count(Task.id))
        .filter(Task.user_id == user.id, Task.due_date == tomorrow)
        .scalar()
        or 0,
    }
