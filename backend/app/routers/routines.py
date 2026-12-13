from __future__ import annotations

from datetime import date

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session

from ..database import get_db
from ..deps import get_current_user, owned_or_404, user_today
from ..models import Routine, RoutineActivity, RoutineLog, User
from ..schemas import RoutineCreate, RoutineToggleIn, RoutineUpdate
from ..serializers import routine_dict

router = APIRouter(prefix="/routines", tags=["routines"])


@router.get("")
def list_routines(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    routines = (
        db.query(Routine).filter(Routine.user_id == user.id).order_by(Routine.id.asc()).all()
    )
    return {"items": [routine_dict(r) for r in routines]}


@router.get("/today")
def today_timeline(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    today = user_today(user)
    routines = (
        db.query(Routine)
        .filter(Routine.user_id == user.id, Routine.is_active.is_(True))
        .all()
    )
    blocks = []
    for routine in routines:
        if today.weekday() not in (routine.weekdays or []):
            continue
        activities = sorted(routine.activities, key=lambda a: (a.start_time, a.sort_order))
        logs = (
            db.query(RoutineLog)
            .filter(
                RoutineLog.user_id == user.id,
                RoutineLog.date == today,
                RoutineLog.routine_activity_id.in_([a.id for a in activities] or [0]),
            )
            .all()
        )
        done = {lg.routine_activity_id for lg in logs if lg.completed}
        for activity in activities:
            blocks.append(
                {
                    "id": activity.id,
                    "routine_id": routine.id,
                    "routine_name": routine.name,
                    "title": activity.title,
                    "start_time": activity.start_time,
                    "end_time": activity.end_time,
                    "completed": activity.id in done,
                }
            )
    blocks.sort(key=lambda b: b["start_time"])
    completed = sum(1 for b in blocks if b["completed"])
    return {
        "date": today,
        "items": blocks,
        "summary": {
            "total": len(blocks),
            "completed": completed,
            "percent": round(completed / len(blocks) * 100) if blocks else 0,
        },
    }


@router.post("", status_code=201)
def create_routine(
    data: RoutineCreate,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    if any(day < 0 or day > 6 for day in data.weekdays):
        raise HTTPException(status_code=422, detail="weekdays must be between 0 and 6")
    routine = Routine(
        user_id=user.id,
        name=data.name,
        description=data.description,
        weekdays=sorted(set(data.weekdays)),
        is_active=data.is_active,
    )
    db.add(routine)
    db.flush()
    for index, activity in enumerate(data.activities):
        db.add(
            RoutineActivity(
                user_id=user.id,
                routine_id=routine.id,
                title=activity.title,
                start_time=activity.start_time,
                end_time=activity.end_time,
                sort_order=activity.sort_order if activity.sort_order else index,
            )
        )
    db.commit()
    db.refresh(routine)
    return routine_dict(routine)


@router.patch("/{routine_id}")
def update_routine(
    routine_id: int,
    data: RoutineUpdate,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    routine = owned_or_404(db, Routine, routine_id, user, "Routine")
    changes = data.model_dump(exclude_unset=True)
    activities = changes.pop("activities", None)
    for field, value in changes.items():
        if value is not None:
            if field == "weekdays" and any(day < 0 or day > 6 for day in value):
                raise HTTPException(status_code=422, detail="weekdays must be between 0 and 6")
            setattr(routine, field, value)

    if activities is not None:
        existing = {a.id: a for a in routine.activities}
        keep_ids = set()
        for index, activity in enumerate(activities):
            if activity.get("id") and activity["id"] in existing:
                row = existing[activity["id"]]
                row.title = activity["title"]
                row.start_time = activity["start_time"]
                row.end_time = activity["end_time"]
                row.sort_order = activity.get("sort_order") or index
                keep_ids.add(row.id)
            else:
                row = RoutineActivity(
                    user_id=user.id,
                    routine_id=routine.id,
                    title=activity["title"],
                    start_time=activity["start_time"],
                    end_time=activity["end_time"],
                    sort_order=activity.get("sort_order") or index,
                )
                db.add(row)
                db.flush()
                keep_ids.add(row.id)
        for row_id, row in existing.items():
            if row_id not in keep_ids:
                db.delete(row)

    db.commit()
    db.refresh(routine)
    return routine_dict(routine)


@router.delete("/{routine_id}")
def delete_routine(
    routine_id: int,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    routine = owned_or_404(db, Routine, routine_id, user, "Routine")
    db.delete(routine)
    db.commit()
    return {"ok": True}


@router.post("/activities/{activity_id}/toggle")
def toggle_activity(
    activity_id: int,
    data: RoutineToggleIn,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    activity = owned_or_404(db, RoutineActivity, activity_id, user, "Routine activity")
    target_date = data.date or user_today(user)
    log = (
        db.query(RoutineLog)
        .filter(
            RoutineLog.routine_activity_id == activity.id,
            RoutineLog.date == target_date,
        )
        .first()
    )
    if log:
        log.completed = data.completed
    else:
        log = RoutineLog(
            user_id=user.id,
            routine_activity_id=activity.id,
            date=target_date,
            completed=data.completed,
        )
        db.add(log)
    db.commit()
    return {"ok": True, "completed": data.completed}
