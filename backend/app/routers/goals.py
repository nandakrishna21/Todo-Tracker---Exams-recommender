from __future__ import annotations

from datetime import date

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import or_
from sqlalchemy.orm import Session

from ..constants import GOAL_CATEGORIES, GOAL_STATUSES, check_choice
from ..database import get_db
from ..deps import get_current_user, owned_or_404, utcnow
from ..models import Goal, GoalMilestone, User
from ..schemas import GoalCreate, GoalUpdate, MilestoneIn, MilestoneUpdate
from ..serializers import goal_dict

router = APIRouter(prefix="/goals", tags=["goals"])


def _recompute(goal: Goal) -> None:
    milestones = list(goal.milestones)
    if milestones:
        done = sum(1 for m in milestones if m.is_done)
        goal.progress_percentage = round(done / len(milestones) * 100)
    if goal.progress_percentage >= 100 and goal.status == "Active":
        goal.status = "Completed"
    elif goal.progress_percentage < 100 and goal.status == "Completed":
        goal.status = "Active"


@router.get("")
def list_goals(
    status: str = "",
    category: str = "",
    search: str = "",
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    query = db.query(Goal).filter(Goal.user_id == user.id)
    if status:
        query = query.filter(Goal.status == status)
    if category:
        query = query.filter(Goal.category == category)
    if search:
        needle = f"%{search.strip()}%"
        query = query.filter(or_(Goal.title.ilike(needle), Goal.description.ilike(needle)))
    rows = query.order_by(Goal.id.desc()).all()
    return {"items": [goal_dict(g) for g in rows]}


@router.post("", status_code=201)
def create_goal(
    data: GoalCreate,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    check_choice(data.category, GOAL_CATEGORIES, "category")
    check_choice(data.status, GOAL_STATUSES, "status")
    goal = Goal(
        user_id=user.id,
        title=data.title,
        description=data.description,
        category=data.category,
        start_date=data.start_date,
        target_date=data.target_date,
        progress_percentage=data.progress_percentage,
        status=data.status,
        notes=data.notes,
    )
    db.add(goal)
    db.flush()
    for index, milestone in enumerate(data.milestones):
        db.add(
            GoalMilestone(
                user_id=user.id,
                goal_id=goal.id,
                title=milestone.title,
                target_date=milestone.target_date,
                sort_order=milestone.sort_order if milestone.sort_order else index,
            )
        )
    db.flush()
    db.refresh(goal)
    _recompute(goal)
    db.commit()
    db.refresh(goal)
    return goal_dict(goal)


@router.patch("/milestones/{milestone_id}")
def update_milestone(
    milestone_id: int,
    data: MilestoneUpdate,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    milestone = owned_or_404(db, GoalMilestone, milestone_id, user, "Milestone")
    changes = data.model_dump(exclude_unset=True)
    if "is_done" in changes:
        milestone.completed_at = utcnow() if changes["is_done"] else None
    for field, value in changes.items():
        setattr(milestone, field, value)
    goal = db.get(Goal, milestone.goal_id)
    if goal:
        _recompute(goal)
    db.commit()
    return {
        "id": milestone.id,
        "title": milestone.title,
        "is_done": milestone.is_done,
        "target_date": milestone.target_date,
        "sort_order": milestone.sort_order,
    }


@router.post("/milestones/{milestone_id}/toggle")
def toggle_milestone(
    milestone_id: int,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    milestone = owned_or_404(db, GoalMilestone, milestone_id, user, "Milestone")
    milestone.is_done = not milestone.is_done
    milestone.completed_at = utcnow() if milestone.is_done else None
    goal = db.get(Goal, milestone.goal_id)
    if goal:
        _recompute(goal)
    db.commit()
    return {"ok": True, "is_done": milestone.is_done}


@router.delete("/milestones/{milestone_id}")
def delete_milestone(
    milestone_id: int,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    milestone = owned_or_404(db, GoalMilestone, milestone_id, user, "Milestone")
    goal = db.get(Goal, milestone.goal_id)
    db.delete(milestone)
    db.flush()
    if goal:
        db.refresh(goal)
        _recompute(goal)
    db.commit()
    return {"ok": True}


@router.post("/{goal_id}/milestones", status_code=201)
def add_milestone(
    goal_id: int,
    data: MilestoneIn,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    goal = owned_or_404(db, Goal, goal_id, user, "Goal")
    milestone = GoalMilestone(
        user_id=user.id,
        goal_id=goal.id,
        title=data.title,
        target_date=data.target_date,
        sort_order=data.sort_order or len(goal.milestones),
    )
    db.add(milestone)
    db.flush()
    db.refresh(goal)
    _recompute(goal)
    db.commit()
    db.refresh(milestone)
    return {
        "id": milestone.id,
        "title": milestone.title,
        "is_done": milestone.is_done,
        "target_date": milestone.target_date,
        "sort_order": milestone.sort_order,
    }


@router.get("/{goal_id}")
def get_goal(
    goal_id: int,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    goal = owned_or_404(db, Goal, goal_id, user, "Goal")
    return goal_dict(goal)


@router.patch("/{goal_id}")
def update_goal(
    goal_id: int,
    data: GoalUpdate,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    goal = owned_or_404(db, Goal, goal_id, user, "Goal")
    changes = data.model_dump(exclude_unset=True)
    milestones = changes.pop("milestones", None)
    if "category" in changes and changes["category"]:
        check_choice(changes["category"], GOAL_CATEGORIES, "category")
    if "status" in changes and changes["status"]:
        check_choice(changes["status"], GOAL_STATUSES, "status")
    for field, value in changes.items():
        setattr(goal, field, value)
    if milestones is not None:
        for row in list(goal.milestones):
            db.delete(row)
        db.flush()
        for index, milestone in enumerate(milestones):
            db.add(
                GoalMilestone(
                    user_id=user.id,
                    goal_id=goal.id,
                    title=milestone["title"],
                    target_date=milestone.get("target_date"),
                    sort_order=milestone.get("sort_order", index),
                )
            )
        db.flush()
        db.refresh(goal)
    _recompute(goal)
    db.commit()
    db.refresh(goal)
    return goal_dict(goal)


@router.delete("/{goal_id}")
def delete_goal(
    goal_id: int,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    goal = owned_or_404(db, Goal, goal_id, user, "Goal")
    db.delete(goal)
    db.commit()
    return {"ok": True}
