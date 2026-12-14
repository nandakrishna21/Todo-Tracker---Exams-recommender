from __future__ import annotations

from datetime import date, timedelta
import re
from typing import Literal, Optional

from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel, Field
from sqlalchemy import or_
from sqlalchemy.orm import Session

from ..constants import (
    INTERVIEW_RESULTS,
    INTERVIEW_ROUNDS,
    INTERVIEW_STATUSES,
    JOB_STATUSES,
    check_choice,
)
from ..database import get_db
from ..deps import get_current_user, owned_or_404, user_today
from ..models import Interview, InterviewNote, JobApplication, Offer, ResumeVersion, Task, User
from ..schemas import InterviewCreate, InterviewNoteIn, InterviewUpdate, JobCreate, JobUpdate
from ..serializers import interview_dict, job_dict

router = APIRouter(prefix="/career", tags=["career"])

ACTIVE_STATUSES = [
    "Interested",
    "Saved",
    "Preparing Application",
    "Applied",
    "Assessment",
    "Interview Scheduled",
    "Interviewing",
]
APPLIED_STATUSES = [
    "Applied",
    "Assessment",
    "Interview Scheduled",
    "Interviewing",
    "Offer Received",
    "Rejected",
]


def _jobs(db: Session, user: User):
    return (
        db.query(JobApplication)
        .filter(JobApplication.user_id == user.id)
        .order_by(JobApplication.updated_at.desc())
        .all()
    )


@router.get("/jobs")
def list_jobs(
    status: str = "",
    search: str = "",
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    query = db.query(JobApplication).filter(JobApplication.user_id == user.id)
    if status:
        query = query.filter(JobApplication.status == status)
    if search:
        needle = f"%{search.strip()}%"
        query = query.filter(
            or_(
                JobApplication.company.ilike(needle),
                JobApplication.job_title.ilike(needle),
                JobApplication.notes.ilike(needle),
            )
        )
    rows = query.order_by(JobApplication.updated_at.desc()).limit(500).all()
    return {"items": [job_dict(j) for j in rows]}


@router.post("/jobs", status_code=201)
def create_job(
    data: JobCreate,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    check_choice(data.status, JOB_STATUSES, "status")
    job = JobApplication(user_id=user.id, **data.model_dump())
    db.add(job)
    db.commit()
    db.refresh(job)
    return job_dict(job)


@router.get("/summary")
def career_summary(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    today = user_today(user)
    jobs = _jobs(db, user)
    month_start = today.replace(day=1)
    interviews = (
        db.query(Interview)
        .filter(Interview.user_id == user.id)
        .order_by(Interview.interview_date.asc(), Interview.interview_time.asc())
        .all()
    )
    upcoming = [
        i for i in interviews if i.interview_date >= today and i.status == "scheduled"
    ]
    pending_followups = [
        j
        for j in jobs
        if j.follow_up_date
        and j.follow_up_date <= today + timedelta(days=7)
        and j.status not in ("Offer Received", "Rejected", "Withdrawn")
    ]
    status_counts: dict[str, int] = {}
    monthly: dict[str, int] = {}
    for job in jobs:
        status_counts[job.status] = status_counts.get(job.status, 0) + 1
        if job.application_date:
            key = job.application_date.strftime("%Y-%m")
            monthly[key] = monthly.get(key, 0) + 1
        else:
            key = job.created_at.strftime("%Y-%m") if job.created_at else ""
            if key:
                monthly[key] = monthly.get(key, 0) + 1
    offers = status_counts.get("Offer Received", 0)
    applied_count = sum(v for k, v in status_counts.items() if k in APPLIED_STATUSES)
    months = []
    cursor = month_start
    for _ in range(6):
        key = cursor.strftime("%Y-%m")
        months.append({"month": key, "count": monthly.get(key, 0)})
        first = cursor.replace(day=1)
        cursor = (first - timedelta(days=1)).replace(day=1)
    months.reverse()

    return {
        "total": len(jobs),
        "this_month": sum(1 for j in jobs if j.application_date and j.application_date >= month_start),
        "active": sum(1 for j in jobs if j.status in ACTIVE_STATUSES),
        "upcoming_interviews": len(upcoming),
        "pending_followups": len(pending_followups),
        "offers": offers,
        "rejections": status_counts.get("Rejected", 0),
        "conversion_rate": round(offers / applied_count * 100, 1) if applied_count else 0,
        "status_counts": [{"status": k, "count": v} for k, v in sorted(status_counts.items())],
        "monthly_applications": months,
        "interview_count": len(interviews),
        "next_interview": interview_dict(upcoming[0]) if upcoming else None,
    }


@router.get("/jobs/{job_id}")
def get_job(
    job_id: int,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    job = owned_or_404(db, JobApplication, job_id, user, "Job application")
    return job_dict(job)


@router.patch("/jobs/{job_id}")
def update_job(
    job_id: int,
    data: JobUpdate,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    job = owned_or_404(db, JobApplication, job_id, user, "Job application")
    changes = data.model_dump(exclude_unset=True)
    if "status" in changes and changes["status"]:
        check_choice(changes["status"], JOB_STATUSES, "status")
    for field, value in changes.items():
        setattr(job, field, value)
    db.commit()
    db.refresh(job)
    return job_dict(job)


@router.delete("/jobs/{job_id}")
def delete_job(
    job_id: int,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    job = owned_or_404(db, JobApplication, job_id, user, "Job application")
    db.delete(job)
    db.commit()
    return {"ok": True}


# ----------------------------------------------------------------- interviews
@router.get("/interviews")
def list_interviews(
    upcoming: bool = False,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    today = user_today(user)
    query = db.query(Interview).filter(Interview.user_id == user.id)
    if upcoming:
        query = query.filter(Interview.interview_date >= today, Interview.status == "scheduled")
    rows = query.order_by(Interview.interview_date.asc(), Interview.interview_time.asc()).all()
    task_rows = (
        db.query(Task)
        .filter(Task.user_id == user.id, Task.interview_id.isnot(None))
        .all()
    )
    prep: dict[int, list] = {}
    for task in task_rows:
        prep.setdefault(task.interview_id, []).append(
            {"id": task.id, "title": task.title, "status": task.status}
        )
    items = []
    for row in rows:
        item = interview_dict(row)
        item["prep_tasks"] = prep.get(row.id, [])
        items.append(item)
    return {"items": items}


@router.post("/interviews", status_code=201)
def create_interview(
    data: InterviewCreate,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    check_choice(data.round, INTERVIEW_ROUNDS, "round")
    check_choice(data.status, INTERVIEW_STATUSES, "status")
    if data.result:
        check_choice(data.result, INTERVIEW_RESULTS, "result")
    if data.job_application_id:
        owned_or_404(db, JobApplication, data.job_application_id, user, "Job application")
    interview = Interview(user_id=user.id, **data.model_dump())
    db.add(interview)
    db.commit()
    db.refresh(interview)
    return interview_dict(interview)


@router.patch("/interviews/{interview_id}")
def update_interview(
    interview_id: int,
    data: InterviewUpdate,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    interview = owned_or_404(db, Interview, interview_id, user, "Interview")
    changes = data.model_dump(exclude_unset=True)
    if "round" in changes and changes["round"]:
        check_choice(changes["round"], INTERVIEW_ROUNDS, "round")
    if "status" in changes and changes["status"]:
        check_choice(changes["status"], INTERVIEW_STATUSES, "status")
    if "result" in changes and changes["result"]:
        check_choice(changes["result"], INTERVIEW_RESULTS, "result")
    for field, value in changes.items():
        setattr(interview, field, value)
    db.commit()
    db.refresh(interview)
    return interview_dict(interview)


@router.delete("/interviews/{interview_id}")
def delete_interview(
    interview_id: int,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    interview = owned_or_404(db, Interview, interview_id, user, "Interview")
    db.delete(interview)
    db.commit()
    return {"ok": True}


@router.post("/interviews/{interview_id}/notes", status_code=201)
def add_interview_note(
    interview_id: int,
    data: InterviewNoteIn,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    interview = owned_or_404(db, Interview, interview_id, user, "Interview")
    note = InterviewNote(user_id=user.id, interview_id=interview.id, content=data.content)
    db.add(note)
    db.commit()
    db.refresh(note)
    return {"id": note.id, "content": note.content, "created_at": note.created_at}



class ResumeIn(BaseModel):
    name: str = Field(min_length=1, max_length=160)
    link: str = ""
    notes: str = ""
    is_default: bool = False


class ResumeUpdate(BaseModel):
    name: Optional[str] = None
    link: Optional[str] = None
    notes: Optional[str] = None
    is_default: Optional[bool] = None


class OfferIn(BaseModel):
    company: str = Field(min_length=1, max_length=200)
    role: str = ""
    ctc: str = ""
    location: str = ""
    offer_date: Optional[date] = None
    status: Literal["Pending", "Accepted", "Declined", "Negotiating"] = "Pending"
    notes: str = ""


class OfferUpdate(BaseModel):
    company: Optional[str] = None
    role: Optional[str] = None
    ctc: Optional[str] = None
    location: Optional[str] = None
    offer_date: Optional[date] = None
    status: Optional[Literal["Pending", "Accepted", "Declined", "Negotiating"]] = None
    notes: Optional[str] = None


def _resume_dict(row: ResumeVersion) -> dict:
    return {
        "id": row.id,
        "name": row.name,
        "link": row.link,
        "notes": row.notes,
        "is_default": row.is_default,
        "updated_at": row.updated_at,
    }


def _offer_dict(row: Offer) -> dict:
    return {
        "id": row.id,
        "company": row.company,
        "role": row.role,
        "ctc": row.ctc,
        "location": row.location,
        "offer_date": row.offer_date,
        "status": row.status,
        "notes": row.notes,
        "updated_at": row.updated_at,
    }


@router.get("/resumes")
def list_resumes(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    rows = (
        db.query(ResumeVersion)
        .filter(ResumeVersion.user_id == user.id)
        .order_by(ResumeVersion.is_default.desc(), ResumeVersion.updated_at.desc())
        .all()
    )
    return {"items": [_resume_dict(row) for row in rows]}


@router.post("/resumes", status_code=201)
def create_resume(
    data: ResumeIn,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    if data.is_default:
        db.query(ResumeVersion).filter(ResumeVersion.user_id == user.id).update(
            {"is_default": False}
        )
    resume = ResumeVersion(
        user_id=user.id,
        name=data.name.strip(),
        link=data.link.strip(),
        notes=data.notes,
        is_default=data.is_default,
    )
    db.add(resume)
    db.commit()
    db.refresh(resume)
    return _resume_dict(resume)


@router.patch("/resumes/{resume_id}")
def update_resume(
    resume_id: int,
    data: ResumeUpdate,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    resume = owned_or_404(db, ResumeVersion, resume_id, user, "Resume")
    if data.is_default:
        db.query(ResumeVersion).filter(
            ResumeVersion.user_id == user.id, ResumeVersion.id != resume.id
        ).update({"is_default": False})
    for field in ("name", "link", "notes", "is_default"):
        value = getattr(data, field)
        if value is not None:
            setattr(resume, field, value)
    db.commit()
    db.refresh(resume)
    return _resume_dict(resume)


@router.delete("/resumes/{resume_id}")
def delete_resume(
    resume_id: int,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    resume = owned_or_404(db, ResumeVersion, resume_id, user, "Resume")
    db.delete(resume)
    db.commit()
    return {"ok": True}


@router.get("/offers")
def list_offers(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    rows = (
        db.query(Offer)
        .filter(Offer.user_id == user.id)
        .order_by(Offer.offer_date.desc().nullslast(), Offer.id.desc())
        .all()
    )
    return {"items": [_offer_dict(row) for row in rows]}


@router.post("/offers", status_code=201)
def create_offer(
    data: OfferIn,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    offer = Offer(user_id=user.id, **data.model_dump())
    db.add(offer)
    db.commit()
    db.refresh(offer)
    return _offer_dict(offer)


@router.patch("/offers/{offer_id}")
def update_offer(
    offer_id: int,
    data: OfferUpdate,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    offer = owned_or_404(db, Offer, offer_id, user, "Offer")
    for field, value in data.model_dump(exclude_unset=True).items():
        setattr(offer, field, value)
    db.commit()
    db.refresh(offer)
    return _offer_dict(offer)


@router.delete("/offers/{offer_id}")
def delete_offer(
    offer_id: int,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    offer = owned_or_404(db, Offer, offer_id, user, "Offer")
    db.delete(offer)
    db.commit()
    return {"ok": True}


STOPWORDS = {
    "the", "and", "for", "with", "you", "are", "will", "our", "your", "this", "that",
    "from", "have", "has", "can", "all", "any", "per", "via", "etc", "role", "job",
    "work", "team", "years", "year", "experience", "required", "looking", "join",
    "us", "who", "what", "when", "where", "into", "over", "more", "than", "then",
    "them", "they", "about", "also", "like", "such", "other", "within", "using",
    "use", "used", "strong", "good", "excellent", "ability", "skills", "skill",
}


def _keywords(text: str, limit: int = 40) -> list[str]:
    counts: dict[str, int] = {}
    for token in re.findall(r"[a-z][a-z+#.]{2,}", (text or "").lower()):
        word = token.strip(".+")
        if len(word) < 3 or word in STOPWORDS:
            continue
        counts[word] = counts.get(word, 0) + 1
    ranked = sorted(counts.items(), key=lambda item: (-item[1], item[0]))
    return [word for word, _ in ranked[:limit]]


class MatchIn(BaseModel):
    jd_text: str = Field(min_length=20, max_length=20000)
    resume_text: str = ""
    resume_id: Optional[int] = None


@router.post("/match")
def match_resume(
    data: MatchIn,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Keyword coverage of a job description against resume text."""
    corpus = data.resume_text or ""
    if data.resume_id:
        resume = owned_or_404(db, ResumeVersion, data.resume_id, user, "Resume")
        corpus = "\n".join(part for part in [corpus, resume.name, resume.notes] if part)
    if not corpus.strip():
        raise HTTPException(status_code=400, detail="Add resume text or choose a saved resume with notes.")
    keywords = _keywords(data.jd_text)
    if not keywords:
        raise HTTPException(status_code=400, detail="No keywords found in the job description.")
    corpus_tokens = set(re.findall(r"[a-z][a-z+#.]{2,}", corpus.lower()))
    matched = [word for word in keywords if word in corpus_tokens]
    missing = [word for word in keywords if word not in corpus_tokens]
    score = round(len(matched) / len(keywords) * 100)
    return {
        "score": score,
        "total_keywords": len(keywords),
        "matched": matched,
        "missing": missing[:20],
        "tip": (
            "Strong match — tailor your summary and bullets to the top missing terms."
            if score >= 70
            else "Add evidence for the missing keywords instead of copying them verbatim."
            if score >= 40
            else "Big gaps: prioritise the missing skills or re-scope to a closer role."
        ),
    }

