from __future__ import annotations

from datetime import date, datetime, timezone
from typing import Any, Iterable, Optional

from sqlalchemy.orm import Session

from .models import (
    CalendarEvent,
    Exam,
    ExamSubject,
    ExamTopic,
    Goal,
    GoalMilestone,
    Habit,
    HabitLog,
    Interview,
    JobApplication,
    MockTest,
    Note,
    Reminder,
    Routine,
    StudySession,
    Task,
)


def iso(value: Any) -> Any:
    return value


def task_dict(task: Task) -> dict:
    return {
        "id": task.id,
        "title": task.title,
        "description": task.description,
        "category": task.category,
        "priority": task.priority,
        "status": task.status,
        "due_date": task.due_date,
        "start_at": task.start_at,
        "end_at": task.end_at,
        "estimated_minutes": task.estimated_minutes,
        "actual_minutes": task.actual_minutes,
        "recurrence": task.recurrence,
        "reminder_at": task.reminder_at,
        "tags": task.tags or [],
        "notes": task.notes,
        "sort_order": task.sort_order,
        "completed_at": task.completed_at,
        "exam_id": task.exam_id,
        "job_application_id": task.job_application_id,
        "goal_id": task.goal_id,
        "habit_id": task.habit_id,
        "interview_id": task.interview_id,
        "created_at": task.created_at,
        "updated_at": task.updated_at,
        "subtasks": [
            {
                "id": s.id,
                "title": s.title,
                "is_done": s.is_done,
                "sort_order": s.sort_order,
            }
            for s in sorted(task.subtasks, key=lambda x: (x.sort_order, x.id))
        ],
    }


def habit_dict(habit: Habit, logs: Optional[Iterable[HabitLog]] = None) -> dict:
    log_list = list(logs) if logs is not None else list(habit.logs)
    return {
        "id": habit.id,
        "name": habit.name,
        "description": habit.description,
        "category": habit.category,
        "icon": habit.icon,
        "frequency": habit.frequency,
        "target_per_week": habit.target_per_week,
        "preferred_time": habit.preferred_time,
        "reminder_at": habit.reminder_at,
        "start_date": habit.start_date,
        "is_active": habit.is_active,
        "paused_until": habit.paused_until,
        "logs": [
            {"id": lg.id, "date": lg.date, "status": lg.status, "note": lg.note}
            for lg in sorted(log_list, key=lambda x: x.date)
        ],
    }


def routine_dict(routine: Routine) -> dict:
    return {
        "id": routine.id,
        "name": routine.name,
        "description": routine.description,
        "weekdays": routine.weekdays or [],
        "is_active": routine.is_active,
        "activities": [
            {
                "id": a.id,
                "title": a.title,
                "start_time": a.start_time,
                "end_time": a.end_time,
                "sort_order": a.sort_order,
            }
            for a in sorted(routine.activities, key=lambda x: (x.sort_order, x.start_time))
        ],
    }


def exam_dict(exam: Exam, subjects: Optional[Iterable[ExamSubject]] = None) -> dict:
    subject_list = list(subjects) if subjects is not None else list(exam.subjects)

    def subject_row(subject: ExamSubject) -> dict:
        topics = sorted(subject.topics, key=lambda x: x.id)
        coverage = (
            round(sum(t.completion_percentage for t in topics) / len(topics)) if topics else 0
        )
        return {
            "id": subject.id,
            "name": subject.name,
            "sort_order": subject.sort_order,
            "coverage_percentage": coverage,
            "completed_topics": sum(1 for t in topics if t.learning_status == "Completed"),
            "total_topics": len(topics),
            "topics": [
                {
                    "id": t.id,
                    "name": t.name,
                    "priority": t.priority,
                    "learning_status": t.learning_status,
                    "study_minutes": t.study_minutes,
                    "completion_percentage": t.completion_percentage,
                    "revision_status": t.revision_status,
                    "notes": t.notes,
                    "resource_links": t.resource_links or [],
                }
                for t in topics
            ],
        }

    return {
        "id": exam.id,
        "name": exam.name,
        "organization": exam.organization,
        "notification_date": exam.notification_date,
        "application_deadline": exam.application_deadline,
        "exam_date": exam.exam_date,
        "admit_card_date": exam.admit_card_date,
        "stage": exam.stage,
        "eligibility_notes": exam.eligibility_notes,
        "preparation_status": exam.preparation_status,
        "important_links": exam.important_links or [],
        "notes": exam.notes,
        "created_at": exam.created_at,
        "subjects": [subject_row(s) for s in sorted(subject_list, key=lambda x: (x.sort_order, x.id))],
    }


def study_dict(session: StudySession) -> dict:
    return {
        "id": session.id,
        "exam_id": session.exam_id,
        "subject_id": session.subject_id,
        "topic_id": session.topic_id,
        "started_at": session.started_at,
        "ended_at": session.ended_at,
        "duration_minutes": session.duration_minutes,
        "mode": session.mode,
        "notes": session.notes,
        "created_at": session.created_at,
    }


def mock_dict(mock: MockTest) -> dict:
    return {
        "id": mock.id,
        "exam_id": mock.exam_id,
        "name": mock.name,
        "taken_on": mock.taken_on,
        "total_marks": mock.total_marks,
        "marks_obtained": mock.marks_obtained,
        "attempted": mock.attempted,
        "correct": mock.correct,
        "incorrect": mock.incorrect,
        "accuracy": round((mock.correct / mock.attempted) * 100, 1) if mock.attempted else 0,
        "time_minutes": mock.time_minutes,
        "mistakes": mock.mistakes,
        "improvement_notes": mock.improvement_notes,
        "scores": [
            {
                "id": s.id,
                "subject_id": s.subject_id,
                "subject_name": s.subject_name,
                "marks_obtained": s.marks_obtained,
                "total_marks": s.total_marks,
            }
            for s in mock.scores
        ],
    }


def job_dict(job: JobApplication) -> dict:
    return {
        "id": job.id,
        "company": job.company,
        "job_title": job.job_title,
        "job_description": job.job_description,
        "job_url": job.job_url,
        "location": job.location,
        "work_mode": job.work_mode,
        "salary_range": job.salary_range,
        "required_skills": job.required_skills,
        "application_date": job.application_date,
        "resume_version": job.resume_version,
        "cover_letter": job.cover_letter,
        "recruiter_name": job.recruiter_name,
        "recruiter_contact": job.recruiter_contact,
        "follow_up_date": job.follow_up_date,
        "notes": job.notes,
        "status": job.status,
        "created_at": job.created_at,
        "updated_at": job.updated_at,
    }


def interview_dict(interview: Interview) -> dict:
    return {
        "id": interview.id,
        "job_application_id": interview.job_application_id,
        "company": interview.company,
        "role": interview.role,
        "round": interview.round,
        "interview_date": interview.interview_date,
        "interview_time": interview.interview_time,
        "mode": interview.mode,
        "meeting_link": interview.meeting_link,
        "interviewer_name": interview.interviewer_name,
        "contact_details": interview.contact_details,
        "preparation_notes": interview.preparation_notes,
        "expected_questions": interview.expected_questions,
        "actual_questions": interview.actual_questions,
        "feedback": interview.feedback,
        "result": interview.result,
        "next_round_date": interview.next_round_date,
        "status": interview.status,
        "created_at": interview.created_at,
        "notes": [
            {"id": n.id, "content": n.content, "created_at": n.created_at}
            for n in sorted(interview.notes, key=lambda x: x.id)
        ],
    }


def event_dict(event: CalendarEvent) -> dict:
    return {
        "id": event.id,
        "title": event.title,
        "description": event.description,
        "category": event.category,
        "start_at": event.start_at,
        "end_at": event.end_at,
        "all_day": event.all_day,
        "recurrence": event.recurrence,
        "reminder_at": event.reminder_at,
        "source": "event",
    }


def reminder_dict(reminder: Reminder) -> dict:
    return {
        "id": reminder.id,
        "title": reminder.title,
        "remind_at": reminder.remind_at,
        "is_done": reminder.is_done,
        "related_type": reminder.related_type,
        "related_id": reminder.related_id,
    }


def goal_dict(goal: Goal) -> dict:
    milestones = sorted(goal.milestones, key=lambda x: (x.sort_order, x.id))
    done = sum(1 for m in milestones if m.is_done)
    computed = round(done / len(milestones) * 100) if milestones else goal.progress_percentage
    return {
        "id": goal.id,
        "title": goal.title,
        "description": goal.description,
        "category": goal.category,
        "start_date": goal.start_date,
        "target_date": goal.target_date,
        "progress_percentage": computed,
        "manual_progress": goal.progress_percentage,
        "status": goal.status,
        "notes": goal.notes,
        "created_at": goal.created_at,
        "milestones": [
            {
                "id": m.id,
                "title": m.title,
                "is_done": m.is_done,
                "target_date": m.target_date,
                "sort_order": m.sort_order,
                "completed_at": m.completed_at,
            }
            for m in milestones
        ],
    }


def note_dict(note: Note) -> dict:
    return {
        "id": note.id,
        "title": note.title,
        "content": note.content,
        "category": note.category,
        "tags": note.tags or [],
        "is_pinned": note.is_pinned,
        "linked_type": note.linked_type,
        "linked_id": note.linked_id,
        "created_at": note.created_at,
        "updated_at": note.updated_at,
    }


def streak_for(
    logs: list[HabitLog], today: date, paused_until: Optional[date] = None
) -> tuple[int, int]:
    completed = {lg.date for lg in logs if lg.status == "completed"}
    current = 0
    cursor = today
    if cursor not in completed:
        cursor = date.fromordinal(cursor.toordinal() - 1)
    while True:
        if cursor in completed:
            current += 1
        elif paused_until and cursor <= paused_until:
            pass
        else:
            break
        cursor = date.fromordinal(cursor.toordinal() - 1)
    longest = 0
    run = 0
    previous: Optional[date] = None
    for day in sorted(completed):
        if previous and (day - previous).days == 1:
            run += 1
        else:
            run = 1
        longest = max(longest, run)
        previous = day
    return current, longest


def as_naive_utc(value: Optional[datetime]) -> Optional[datetime]:
    if value is None:
        return None
    if value.tzinfo is None:
        return value.replace(tzinfo=timezone.utc)
    return value.astimezone(timezone.utc)


def parse_hhmm(value: str) -> tuple[int, int]:
    try:
        h, m = value.split(":")
        return int(h), int(m)
    except (ValueError, AttributeError):
        return 0, 0
