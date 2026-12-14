from __future__ import annotations

from datetime import date, datetime, timedelta

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy import func, or_
from sqlalchemy.orm import Session

from ..constants import PRIORITIES, RECURRENCES, TASK_CATEGORIES, TASK_STATUSES, check_choice
from ..database import get_db
from ..deps import get_current_user, owned_or_404, to_wall, user_today, user_tz, utcnow
from ..models import (
    Exam,
    Goal,
    Habit,
    Interview,
    JobApplication,
    Subtask,
    Task,
    TaskActivity,
    User,
)
from ..schemas import (
    BulkTaskIn,
    PostponeIn,
    SubtaskIn,
    SubtaskUpdate,
    TaskCreate,
    TaskReorderIn,
    TaskUpdate,
)
from ..serializers import as_naive_utc, task_dict

router = APIRouter(prefix="/tasks", tags=["tasks"])


def _validate_task_values(data) -> None:
    if getattr(data, "category", None) is not None:
        check_choice(data.category, TASK_CATEGORIES, "category")
    if getattr(data, "priority", None) is not None:
        check_choice(data.priority, PRIORITIES, "priority")
    if getattr(data, "status", None) is not None:
        check_choice(data.status, TASK_STATUSES, "status")
    if getattr(data, "recurrence", None) is not None:
        check_choice(data.recurrence, RECURRENCES, "recurrence")


def _validate_links(db: Session, user: User, data) -> None:
    checks = [
        ("exam_id", Exam),
        ("job_application_id", JobApplication),
        ("goal_id", Goal),
        ("habit_id", Habit),
        ("interview_id", Interview),
    ]
    for field, model in checks:
        value = getattr(data, field, None)
        if value:
            owned_or_404(db, model, value, user, field)


def _next_sort_order(db: Session, user_id: int) -> float:
    max_order = db.query(func.max(Task.sort_order)).filter(Task.user_id == user_id).scalar()
    return float((max_order or 0) + 1)


def _log(db: Session, user: User, task: Task, action: str, detail: str = "") -> None:
    db.add(TaskActivity(user_id=user.id, task_id=task.id, action=action, detail=detail))


def _advance_due(due: date | None, recurrence: str) -> date | None:
    base = due or user_today_ref
    if recurrence == "daily":
        return base + timedelta(days=1)
    if recurrence == "weekly":
        return base + timedelta(weeks=1)
    if recurrence == "monthly":
        month = base.month + 1
        year = base.year + (month - 1) // 12
        month = (month - 1) % 12 + 1
        import calendar

        day = min(base.day, calendar.monthrange(year, month)[1])
        return date(year, month, day)
    return due


user_today_ref: date = date.today()


def _serialize_task(task: Task) -> dict:
    return task_dict(task)


def _complete_task(db: Session, user: User, task: Task) -> Task | None:
    task.status = "Completed"
    task.completed_at = utcnow()
    _log(db, user, task, "completed")
    if task.recurrence == "none":
        return None
    base = task.due_date or user_today(user)
    next_due = _advance_due(base, task.recurrence)
    next_task = Task(
        user_id=user.id,
        title=task.title,
        description=task.description,
        category=task.category,
        priority=task.priority,
        status="Not Started",
        due_date=next_due,
        start_at=task.start_at,
        end_at=task.end_at,
        estimated_minutes=task.estimated_minutes,
        recurrence=task.recurrence,
        reminder_at=(task.reminder_at + (next_due - base)) if task.reminder_at and task.due_date else None,
        tags=list(task.tags or []),
        notes=task.notes,
        sort_order=task.sort_order,
        exam_id=task.exam_id,
        job_application_id=task.job_application_id,
        goal_id=task.goal_id,
        habit_id=task.habit_id,
        interview_id=task.interview_id,
    )
    db.add(next_task)
    db.flush()
    for sub in task.subtasks:
        db.add(
            Subtask(
                user_id=user.id,
                task_id=next_task.id,
                title=sub.title,
                is_done=False,
                sort_order=sub.sort_order,
            )
        )
    _log(db, user, next_task, "recurrence_created", f"From task {task.id}")
    return next_task


@router.get("")
def list_tasks(
    view: str = Query(default="all"),
    search: str = "",
    category: str = "",
    priority: str = "",
    status: str = "",
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=100, ge=1, le=500),
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    today = user_today(user)
    query = db.query(Task).filter(Task.user_id == user.id)

    if view == "today":
        query = query.filter(Task.due_date == today)
    elif view == "tomorrow":
        query = query.filter(Task.due_date == today + timedelta(days=1))
    elif view == "upcoming":
        query = query.filter(
            Task.due_date > today, Task.status.notin_(["Completed", "Cancelled"])
        )
    elif view == "overdue":
        query = query.filter(
            Task.due_date < today, Task.status.in_(["Not Started", "In Progress", "Deferred"])
        )
    elif view == "completed":
        query = query.filter(Task.status == "Completed")

    if search:
        needle = f"%{search.strip()}%"
        query = query.filter(
            or_(Task.title.ilike(needle), Task.description.ilike(needle), Task.notes.ilike(needle))
        )
    if category:
        query = query.filter(Task.category == category)
    if priority:
        query = query.filter(Task.priority == priority)
    if status:
        query = query.filter(Task.status == status)

    if view == "completed":
        query = query.order_by(Task.completed_at.desc().nullslast(), Task.id.desc())
    elif view in ("today", "tomorrow", "overdue"):
        query = query.order_by(Task.sort_order.asc(), Task.due_date.asc(), Task.id.asc())
    elif view == "upcoming":
        query = query.order_by(Task.due_date.asc(), Task.sort_order.asc())
    else:
        query = query.order_by(Task.sort_order.asc(), Task.id.desc())

    total = query.count()
    tasks = query.offset((page - 1) * page_size).limit(page_size).all()
    return {
        "items": [_serialize_task(t) for t in tasks],
        "total": total,
        "page": page,
        "page_size": page_size,
    }


@router.post("", status_code=201)
def create_task(
    data: TaskCreate,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    _validate_task_values(data)
    _validate_links(db, user, data)
    tz = user_tz(user)
    task = Task(
        user_id=user.id,
        title=data.title,
        description=data.description,
        category=data.category,
        priority=data.priority,
        status=data.status,
        due_date=data.due_date,
        start_at=to_wall(data.start_at, tz),
        end_at=to_wall(data.end_at, tz),
        estimated_minutes=data.estimated_minutes,
        actual_minutes=data.actual_minutes,
        recurrence=data.recurrence,
        reminder_at=to_wall(data.reminder_at, tz),
        tags=data.tags,
        notes=data.notes,
        sort_order=_next_sort_order(db, user.id),
        exam_id=data.exam_id,
        job_application_id=data.job_application_id,
        goal_id=data.goal_id,
        habit_id=data.habit_id,
        interview_id=data.interview_id,
    )
    if data.status == "Completed":
        task.completed_at = utcnow()
    db.add(task)
    db.flush()
    for index, sub in enumerate(data.subtasks):
        db.add(
            Subtask(
                user_id=user.id,
                task_id=task.id,
                title=sub.title,
                is_done=sub.is_done,
                sort_order=sub.sort_order if sub.sort_order else index,
            )
        )
    _log(db, user, task, "created")
    db.commit()
    db.refresh(task)
    return _serialize_task(task)


@router.get("/{task_id}")
def get_task(
    task_id: int,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    task = owned_or_404(db, Task, task_id, user, "Task")
    return _serialize_task(task)


@router.patch("/{task_id}")
def update_task(
    task_id: int,
    data: TaskUpdate,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    task = owned_or_404(db, Task, task_id, user, "Task")
    _validate_task_values(data)
    _validate_links(db, user, data)
    changes = data.model_dump(exclude_unset=True)
    expected = changes.pop("expected_updated_at", None)
    tz = user_tz(user)
    for field in ("start_at", "end_at", "reminder_at"):
        if field in changes:
            changes[field] = to_wall(changes[field], tz)
    if expected and task.updated_at:
        server = as_naive_utc(task.updated_at).replace(tzinfo=None)
        client = as_naive_utc(expected).replace(tzinfo=None)
        if server > client:
            raise HTTPException(
                status_code=409,
                detail="This task was updated on another device. Reload before editing.",
            )

    previous_status = task.status
    for field, value in changes.items():
        setattr(task, field, value)

    if changes.get("status") == "Completed" and previous_status != "Completed":
        task.completed_at = utcnow()
        _log(db, user, task, "completed")
    elif "status" in changes and changes["status"] != "Completed":
        task.completed_at = None
        _log(db, user, task, "status_changed", changes["status"])

    _log(db, user, task, "updated")
    db.commit()
    db.refresh(task)
    return _serialize_task(task)


@router.delete("/{task_id}")
def delete_task(
    task_id: int,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    task = owned_or_404(db, Task, task_id, user, "Task")
    db.delete(task)
    db.commit()
    return {"ok": True}


@router.post("/{task_id}/complete")
def complete_task(
    task_id: int,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    task = owned_or_404(db, Task, task_id, user, "Task")
    next_task = _complete_task(db, user, task)
    db.commit()
    db.refresh(task)
    return {
        "task": _serialize_task(task),
        "next_task": _serialize_task(next_task) if next_task else None,
    }


@router.post("/{task_id}/reopen")
def reopen_task(
    task_id: int,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    task = owned_or_404(db, Task, task_id, user, "Task")
    task.status = "Not Started"
    task.completed_at = None
    _log(db, user, task, "reopened")
    db.commit()
    return _serialize_task(task)


@router.post("/{task_id}/postpone")
def postpone_task(
    task_id: int,
    data: PostponeIn,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    task = owned_or_404(db, Task, task_id, user, "Task")
    base = task.due_date or user_today(user)
    task.due_date = base + timedelta(days=data.days)
    _log(db, user, task, "postponed", f"{data.days} days")
    db.commit()
    return _serialize_task(task)


@router.post("/{task_id}/duplicate", status_code=201)
def duplicate_task(
    task_id: int,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    task = owned_or_404(db, Task, task_id, user, "Task")
    clone = Task(
        user_id=user.id,
        title=f"{task.title} (copy)",
        description=task.description,
        category=task.category,
        priority=task.priority,
        status="Not Started",
        due_date=task.due_date,
        start_at=task.start_at,
        end_at=task.end_at,
        estimated_minutes=task.estimated_minutes,
        recurrence=task.recurrence,
        reminder_at=task.reminder_at,
        tags=list(task.tags or []),
        notes=task.notes,
        sort_order=_next_sort_order(db, user.id),
        exam_id=task.exam_id,
        job_application_id=task.job_application_id,
        goal_id=task.goal_id,
        habit_id=task.habit_id,
        interview_id=task.interview_id,
    )
    db.add(clone)
    db.flush()
    for sub in task.subtasks:
        db.add(
            Subtask(
                user_id=user.id,
                task_id=clone.id,
                title=sub.title,
                is_done=False,
                sort_order=sub.sort_order,
            )
        )
    _log(db, user, clone, "duplicated", f"From task {task.id}")
    db.commit()
    db.refresh(clone)
    return _serialize_task(clone)


@router.post("/reorder")
def reorder_tasks(
    data: TaskReorderIn,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    tasks = db.query(Task).filter(Task.user_id == user.id, Task.id.in_(data.ids)).all()
    by_id = {t.id: t for t in tasks}
    for index, task_id in enumerate(data.ids):
        if task_id in by_id:
            by_id[task_id].sort_order = float(index)
    db.commit()
    return {"ok": True}


@router.post("/bulk")
def bulk_update(
    data: BulkTaskIn,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    tasks = db.query(Task).filter(Task.user_id == user.id, Task.id.in_(data.ids)).all()
    if not tasks:
        raise HTTPException(status_code=404, detail="No matching tasks")
    if data.action == "complete":
        for task in tasks:
            _complete_task(db, user, task)
    elif data.action == "reopen":
        for task in tasks:
            task.status = "Not Started"
            task.completed_at = None
            _log(db, user, task, "reopened")
    elif data.action == "cancel":
        for task in tasks:
            task.status = "Cancelled"
            _log(db, user, task, "cancelled")
    elif data.action == "delete":
        for task in tasks:
            db.delete(task)
    else:
        raise HTTPException(status_code=422, detail="Unknown bulk action")
    db.commit()
    return {"ok": True, "count": len(tasks)}


@router.get("/{task_id}/history")
def task_history(
    task_id: int,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    owned_or_404(db, Task, task_id, user, "Task")
    rows = (
        db.query(TaskActivity)
        .filter(TaskActivity.user_id == user.id, TaskActivity.task_id == task_id)
        .order_by(TaskActivity.id.desc())
        .limit(100)
        .all()
    )
    return [
        {
            "id": r.id,
            "action": r.action,
            "detail": r.detail,
            "created_at": r.created_at,
        }
        for r in rows
    ]


@router.post("/{task_id}/subtasks", status_code=201)
def add_subtask(
    task_id: int,
    data: SubtaskIn,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    task = owned_or_404(db, Task, task_id, user, "Task")
    sub = Subtask(
        user_id=user.id,
        task_id=task.id,
        title=data.title,
        is_done=data.is_done,
        sort_order=data.sort_order or len(task.subtasks),
    )
    db.add(sub)
    db.commit()
    db.refresh(sub)
    return {"id": sub.id, "title": sub.title, "is_done": sub.is_done, "sort_order": sub.sort_order}


@router.patch("/subtasks/{subtask_id}")
def update_subtask(
    subtask_id: int,
    data: SubtaskUpdate,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    sub = owned_or_404(db, Subtask, subtask_id, user, "Subtask")
    for field, value in data.model_dump(exclude_unset=True).items():
        setattr(sub, field, value)
    db.commit()
    return {"id": sub.id, "title": sub.title, "is_done": sub.is_done, "sort_order": sub.sort_order}


@router.delete("/subtasks/{subtask_id}")
def delete_subtask(
    subtask_id: int,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    sub = owned_or_404(db, Subtask, subtask_id, user, "Subtask")
    db.delete(sub)
    db.commit()
    return {"ok": True}
