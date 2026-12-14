from __future__ import annotations

from datetime import date, datetime, timedelta, timezone

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import func
from sqlalchemy.orm import Session

from ..constants import (
    EXAM_STATUSES,
    PRIORITIES,
    REVISION_STATUSES,
    TOPIC_STATUSES,
    check_choice,
)
from ..database import get_db
from ..deps import get_current_user, owned_or_404, user_today, utcnow
from ..models import (
    Exam,
    ExamSubject,
    ExamTopic,
    MockTest,
    MockTestSubjectScore,
    StudySession,
    User,
)
from ..schemas import (
    ExamCreate,
    ExamUpdate,
    MockTestCreate,
    MockTestUpdate,
    StudySessionCreate,
    StudySessionUpdate,
    SubjectCreate,
    SubjectUpdate,
    TopicCreate,
    TopicUpdate,
)
from ..serializers import exam_dict, mock_dict, study_dict

router = APIRouter(prefix="/exams", tags=["exams"])


def _exam_stats(db: Session, exam: Exam) -> dict:
    topic_ids = [t.id for s in exam.subjects for t in s.topics]
    topics = db.query(ExamTopic).filter(ExamTopic.exam_id == exam.id).all()
    total_topics = len(topics)
    completed = sum(1 for t in topics if t.learning_status == "Completed")
    avg_progress = (
        round(sum(t.completion_percentage for t in topics) / total_topics) if total_topics else 0
    )
    study_minutes = (
        db.query(func.coalesce(func.sum(StudySession.duration_minutes), 0))
        .filter(StudySession.user_id == exam.user_id, StudySession.exam_id == exam.id)
        .scalar()
        or 0
    )
    mocks = (
        db.query(MockTest)
        .filter(MockTest.user_id == exam.user_id, MockTest.exam_id == exam.id)
        .order_by(MockTest.taken_on.asc())
        .all()
    )
    best = max(
        [
            (m.marks_obtained / m.total_marks * 100)
            for m in mocks
            if m.total_marks
        ]
        or [0]
    )
    avg_mock = (
        round(
            sum(
                (m.marks_obtained / m.total_marks * 100)
                for m in mocks
                if m.total_marks
            )
            / len([m for m in mocks if m.total_marks])
        )
        if any(m.total_marks for m in mocks)
        else 0
    )
    today = user_today(db.get(User, exam.user_id))
    upcoming = [
        d
        for d in [exam.application_deadline, exam.admit_card_date, exam.exam_date]
        if d and d >= today
    ]
    return {
        "subjects": len(exam.subjects),
        "topics": total_topics,
        "completed_topics": completed,
        "topic_progress": avg_progress,
        "study_minutes": int(study_minutes),
        "mock_count": len(mocks),
        "best_mock_percent": round(best, 1),
        "avg_mock_percent": avg_mock,
        "days_remaining": (exam.exam_date - today).days if exam.exam_date else None,
        "next_date": min(upcoming).isoformat() if upcoming else None,
        "topic_ids": len(topic_ids),
    }


def _topic_dict(topic: ExamTopic) -> dict:
    return {
        "id": topic.id,
        "subject_id": topic.subject_id,
        "name": topic.name,
        "priority": topic.priority,
        "learning_status": topic.learning_status,
        "study_minutes": topic.study_minutes,
        "completion_percentage": topic.completion_percentage,
        "revision_status": topic.revision_status,
        "notes": topic.notes,
        "resource_links": topic.resource_links or [],
    }


@router.get("")
def list_exams(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    exams = db.query(Exam).filter(Exam.user_id == user.id).order_by(Exam.id.asc()).all()
    items = []
    for exam in exams:
        item = exam_dict(exam)
        item["stats"] = _exam_stats(db, exam)
        items.append(item)
    return {"items": items}


@router.post("", status_code=201)
def create_exam(
    data: ExamCreate,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    check_choice(data.preparation_status, EXAM_STATUSES, "preparation_status")
    exam = Exam(user_id=user.id, **data.model_dump())
    db.add(exam)
    db.commit()
    db.refresh(exam)
    item = exam_dict(exam)
    item["stats"] = _exam_stats(db, exam)
    return item


# --------------------------------------------------------------- study sessions
@router.get("/sessions")
def list_sessions(
    exam_id: int | None = None,
    limit: int = 200,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    query = db.query(StudySession).filter(StudySession.user_id == user.id)
    if exam_id:
        query = query.filter(StudySession.exam_id == exam_id)
    rows = query.order_by(StudySession.started_at.desc()).limit(min(limit, 500)).all()
    return {"items": [study_dict(s) for s in rows]}


@router.post("/sessions", status_code=201)
def create_session(
    data: StudySessionCreate,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    if data.exam_id:
        owned_or_404(db, Exam, data.exam_id, user, "Exam")
    if data.subject_id:
        owned_or_404(db, ExamSubject, data.subject_id, user, "Subject")
    if data.topic_id:
        owned_or_404(db, ExamTopic, data.topic_id, user, "Topic")
    started = data.started_at or utcnow()
    ended = data.ended_at
    duration = data.duration_minutes
    if not duration and ended:
        duration = max(0, int((ended - started).total_seconds() // 60))
    session = StudySession(
        user_id=user.id,
        exam_id=data.exam_id,
        subject_id=data.subject_id,
        topic_id=data.topic_id,
        started_at=started,
        ended_at=ended or started + timedelta(minutes=duration),
        duration_minutes=duration,
        mode=data.mode,
        notes=data.notes,
    )
    db.add(session)
    if data.topic_id and duration:
        topic = db.get(ExamTopic, data.topic_id)
        if topic:
            topic.study_minutes = (topic.study_minutes or 0) + duration
    db.commit()
    db.refresh(session)
    return study_dict(session)


@router.patch("/sessions/{session_id}")
def update_session(
    session_id: int,
    data: StudySessionUpdate,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    session = owned_or_404(db, StudySession, session_id, user, "Study session")
    changes = data.model_dump(exclude_unset=True)
    old_duration = session.duration_minutes
    for field, value in changes.items():
        setattr(session, field, value)
    if session.topic_id and "duration_minutes" in changes:
        topic = db.get(ExamTopic, session.topic_id)
        if topic:
            topic.study_minutes = max(0, (topic.study_minutes or 0) - old_duration + session.duration_minutes)
    db.commit()
    return study_dict(session)


@router.delete("/sessions/{session_id}")
def delete_session(
    session_id: int,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    session = owned_or_404(db, StudySession, session_id, user, "Study session")
    if session.topic_id:
        topic = db.get(ExamTopic, session.topic_id)
        if topic:
            topic.study_minutes = max(0, (topic.study_minutes or 0) - session.duration_minutes)
    db.delete(session)
    db.commit()
    return {"ok": True}


# ------------------------------------------------------------------ mock tests
@router.get("/mocks")
def list_mocks(
    exam_id: int | None = None,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    query = db.query(MockTest).filter(MockTest.user_id == user.id)
    if exam_id:
        query = query.filter(MockTest.exam_id == exam_id)
    rows = query.order_by(MockTest.taken_on.asc(), MockTest.id.asc()).all()
    return {"items": [mock_dict(m) for m in rows]}


@router.post("/mocks", status_code=201)
def create_mock(
    data: MockTestCreate,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    exam = owned_or_404(db, Exam, data.exam_id, user, "Exam")
    mock = MockTest(
        user_id=user.id,
        exam_id=exam.id,
        name=data.name,
        taken_on=data.taken_on or user_today(user),
        total_marks=data.total_marks,
        marks_obtained=data.marks_obtained,
        attempted=data.attempted,
        correct=data.correct,
        incorrect=data.incorrect,
        time_minutes=data.time_minutes,
        mistakes=data.mistakes,
        improvement_notes=data.improvement_notes,
    )
    db.add(mock)
    db.flush()
    for score in data.scores:
        db.add(
            MockTestSubjectScore(
                user_id=user.id,
                mock_test_id=mock.id,
                subject_id=score.subject_id,
                subject_name=score.subject_name,
                marks_obtained=score.marks_obtained,
                total_marks=score.total_marks,
            )
        )
    db.commit()
    db.refresh(mock)
    return mock_dict(mock)


@router.patch("/mocks/{mock_id}")
def update_mock(
    mock_id: int,
    data: MockTestUpdate,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    mock = owned_or_404(db, MockTest, mock_id, user, "Mock test")
    changes = data.model_dump(exclude_unset=True)
    scores = changes.pop("scores", None)
    for field, value in changes.items():
        setattr(mock, field, value)
    if scores is not None:
        for old in list(mock.scores):
            db.delete(old)
        db.flush()
        for score in scores:
            db.add(
                MockTestSubjectScore(
                    user_id=user.id,
                    mock_test_id=mock.id,
                    subject_id=score.get("subject_id"),
                    subject_name=score.get("subject_name", ""),
                    marks_obtained=score.get("marks_obtained", 0),
                    total_marks=score.get("total_marks", 0),
                )
            )
    db.commit()
    db.refresh(mock)
    return mock_dict(mock)


@router.delete("/mocks/{mock_id}")
def delete_mock(
    mock_id: int,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    mock = owned_or_404(db, MockTest, mock_id, user, "Mock test")
    db.delete(mock)
    db.commit()
    return {"ok": True}


# ------------------------------------------------------------------ syllabus
@router.post("/{exam_id}/subjects", status_code=201)
def add_subject(
    exam_id: int,
    data: SubjectCreate,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    exam = owned_or_404(db, Exam, exam_id, user, "Exam")
    subject = ExamSubject(
        user_id=user.id,
        exam_id=exam.id,
        name=data.name,
        sort_order=data.sort_order or len(exam.subjects),
    )
    db.add(subject)
    db.commit()
    db.refresh(subject)
    return {"id": subject.id, "name": subject.name, "sort_order": subject.sort_order, "topics": []}


@router.patch("/subjects/{subject_id}")
def update_subject(
    subject_id: int,
    data: SubjectUpdate,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    subject = owned_or_404(db, ExamSubject, subject_id, user, "Subject")
    for field, value in data.model_dump(exclude_unset=True).items():
        setattr(subject, field, value)
    db.commit()
    return {"id": subject.id, "name": subject.name, "sort_order": subject.sort_order}


@router.delete("/subjects/{subject_id}")
def delete_subject(
    subject_id: int,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    subject = owned_or_404(db, ExamSubject, subject_id, user, "Subject")
    db.delete(subject)
    db.commit()
    return {"ok": True}


@router.post("/subjects/{subject_id}/topics", status_code=201)
def add_topic(
    subject_id: int,
    data: TopicCreate,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    subject = owned_or_404(db, ExamSubject, subject_id, user, "Subject")
    check_choice(data.priority, PRIORITIES, "priority")
    check_choice(data.learning_status, TOPIC_STATUSES, "learning_status")
    check_choice(data.revision_status, REVISION_STATUSES, "revision_status")
    topic = ExamTopic(
        user_id=user.id,
        exam_id=subject.exam_id,
        subject_id=subject.id,
        **data.model_dump(),
    )
    db.add(topic)
    db.commit()
    db.refresh(topic)
    return _topic_dict(topic)


@router.patch("/topics/{topic_id}")
def update_topic(
    topic_id: int,
    data: TopicUpdate,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    topic = owned_or_404(db, ExamTopic, topic_id, user, "Topic")
    changes = data.model_dump(exclude_unset=True)
    if "priority" in changes and changes["priority"]:
        check_choice(changes["priority"], PRIORITIES, "priority")
    if "learning_status" in changes and changes["learning_status"]:
        check_choice(changes["learning_status"], TOPIC_STATUSES, "learning_status")
    if "revision_status" in changes and changes["revision_status"]:
        check_choice(changes["revision_status"], REVISION_STATUSES, "revision_status")
    for field, value in changes.items():
        setattr(topic, field, value)
    db.commit()
    return _topic_dict(topic)


@router.delete("/topics/{topic_id}")
def delete_topic(
    topic_id: int,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    topic = owned_or_404(db, ExamTopic, topic_id, user, "Topic")
    db.delete(topic)
    db.commit()
    return {"ok": True}


# --------------------------------------------------------------- exam analysis
@router.get("/analytics")
def exam_analytics(
    exam_id: int | None = None,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    today = user_today(user)
    start = today - timedelta(days=29)
    sessions = (
        db.query(StudySession)
        .filter(
            StudySession.user_id == user.id,
            StudySession.started_at >= datetime.combine(start, datetime.min.time()),
        )
        .all()
    )
    by_day: dict[str, int] = {}
    by_subject: dict[str, int] = {}
    for session in sessions:
        day = session.started_at.date().isoformat()
        by_day[day] = by_day.get(day, 0) + session.duration_minutes
        if session.subject_id:
            subject = db.get(ExamSubject, session.subject_id)
            name = subject.name if subject else "Other"
        else:
            name = "Unassigned"
        by_subject[name] = by_subject.get(name, 0) + session.duration_minutes

    mocks_query = db.query(MockTest).filter(MockTest.user_id == user.id)
    if exam_id:
        mocks_query = mocks_query.filter(MockTest.exam_id == exam_id)
    mocks = mocks_query.order_by(MockTest.taken_on.asc()).all()
    trend = [
        {
            "date": m.taken_on.isoformat(),
            "name": m.name,
            "percent": round(m.marks_obtained / m.total_marks * 100) if m.total_marks else 0,
            "accuracy": round(m.correct / m.attempted * 100) if m.attempted else 0,
        }
        for m in mocks[-20:]
    ]

    weak_subjects: dict[str, list[float]] = {}
    for mock in mocks:
        for score in mock.scores:
            if score.total_marks:
                weak_subjects.setdefault(score.subject_name or "Other", []).append(
                    score.marks_obtained / score.total_marks * 100
                )
    weak = sorted(
        [{"subject": k, "percent": round(sum(v) / len(v))} for k, v in weak_subjects.items()],
        key=lambda x: x["percent"],
    )

    def _percent(mock: MockTest) -> int:
        return round(mock.marks_obtained / mock.total_marks * 100) if mock.total_marks else 0

    mocks_v2 = [
        {
            "id": mock.id,
            "name": mock.name,
            "date": mock.taken_on.isoformat(),
            "exam_id": mock.exam_id,
            "percent": _percent(mock),
            "accuracy": round(mock.correct / mock.attempted * 100) if mock.attempted else 0,
            "time_per_question_sec": round(mock.time_minutes * 60 / mock.attempted)
            if mock.attempted
            else 0,
            "attempted": mock.attempted,
            "correct": mock.correct,
            "incorrect": mock.incorrect,
            "time_minutes": mock.time_minutes,
        }
        for mock in mocks
    ]
    subjects_v2 = []
    for name, percents in weak_subjects.items():
        subjects_v2.append(
            {
                "subject": name,
                "avg_percent": round(sum(percents) / len(percents)),
                "latest_percent": round(percents[-1]),
                "delta_percent": round(percents[-1] - percents[0]),
                "mocks": len(percents),
                "sparkline": [round(value) for value in percents[-10:]],
            }
        )
    subjects_v2.sort(key=lambda row: row["avg_percent"])
    weak_areas = [
        {
            "subject": row["subject"],
            "avg_percent": row["avg_percent"],
            "advice": f"Prioritise {row['subject']}: revise weak topics and take a sectional mock.",
        }
        for row in subjects_v2[:5]
    ]
    return {
        "total_minutes": sum(by_day.values()),
        "daily_minutes": [{"date": k, "minutes": v} for k, v in sorted(by_day.items())],
        "subject_minutes": [
            {"subject": k, "minutes": v}
            for k, v in sorted(by_subject.items(), key=lambda x: -x[1])
        ],
        "mock_trend": trend,
        "weak_subjects": weak,
        "mocks_v2": mocks_v2,
        "subjects_v2": subjects_v2,
        "weak_areas": weak_areas,
    }


@router.get("/study-calendar")
def study_calendar(
    days: int = 180,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Per-day study minutes for the streak calendar grid."""
    from ..deps import user_tz

    tz = user_tz(user)
    today = user_today(user)
    span = max(7, min(days, 400))
    start = today - timedelta(days=span - 1)
    sessions = (
        db.query(StudySession)
        .filter(
            StudySession.user_id == user.id,
            StudySession.started_at >= datetime.combine(start, datetime.min.time()),
        )
        .all()
    )
    by_day: dict[str, int] = {}
    for session in sessions:
        local = session.started_at.astimezone(tz).date() if session.started_at.tzinfo else session.started_at.date()
        key = local.isoformat()
        by_day[key] = by_day.get(key, 0) + session.duration_minutes

    streak = 0
    cursor = today
    if by_day.get(cursor.isoformat(), 0) == 0:
        cursor -= timedelta(days=1)
    while by_day.get(cursor.isoformat(), 0) > 0:
        streak += 1
        cursor -= timedelta(days=1)

    rows = []
    for offset in range(span):
        day = start + timedelta(days=offset)
        rows.append({"date": day.isoformat(), "minutes": by_day.get(day.isoformat(), 0)})
    return {
        "days": rows,
        "streak_days": streak,
        "total_minutes": sum(by_day.values()),
        "active_days": sum(1 for value in by_day.values() if value > 0),
        "end": today.isoformat(),
    }


@router.get("/revision-queue")
def revision_queue(
    limit: int = 10,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Weak/incomplete topics ordered for the next revision session."""
    today = user_today(user)
    exams = {exam.id: exam for exam in db.query(Exam).filter(Exam.user_id == user.id).all()}
    topics = (
        db.query(ExamTopic)
        .filter(
            ExamTopic.user_id == user.id,
            ExamTopic.learning_status != "Completed",
        )
        .all()
    )
    status_rank = {"Needs Revision": 0, "Learning": 1, "Practiced": 2, "Not Started": 3}
    priority_rank = {"Critical": 0, "High": 1, "Medium": 2, "Low": 3}
    topics.sort(
        key=lambda topic: (
            status_rank.get(topic.learning_status, 4),
            0 if topic.revision_status == "Due" else 1,
            priority_rank.get(topic.priority, 4),
            topic.completion_percentage,
            topic.name.lower(),
        )
    )
    items = []
    for topic in topics[: max(1, min(limit, 50))]:
        exam = exams.get(topic.exam_id)
        days_left = (exam.exam_date - today).days if exam and exam.exam_date else None
        items.append(
            {
                "id": topic.id,
                "name": topic.name,
                "subject": topic.subject.name if topic.subject else "",
                "exam_id": topic.exam_id,
                "exam_name": exam.name if exam else "",
                "days_left": days_left,
                "priority": topic.priority,
                "learning_status": topic.learning_status,
                "revision_status": topic.revision_status,
                "completion_percentage": topic.completion_percentage,
            }
        )
    return {"items": items}


@router.get("/{exam_id}")
def get_exam(
    exam_id: int,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    exam = owned_or_404(db, Exam, exam_id, user, "Exam")
    item = exam_dict(exam)
    item["stats"] = _exam_stats(db, exam)
    return item


@router.patch("/{exam_id}")
def update_exam(
    exam_id: int,
    data: ExamUpdate,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    exam = owned_or_404(db, Exam, exam_id, user, "Exam")
    changes = data.model_dump(exclude_unset=True)
    if "preparation_status" in changes and changes["preparation_status"]:
        check_choice(changes["preparation_status"], EXAM_STATUSES, "preparation_status")
    for field, value in changes.items():
        setattr(exam, field, value)
    db.commit()
    db.refresh(exam)
    item = exam_dict(exam)
    item["stats"] = _exam_stats(db, exam)
    return item


@router.delete("/{exam_id}")
def delete_exam(
    exam_id: int,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    exam = owned_or_404(db, Exam, exam_id, user, "Exam")
    db.delete(exam)
    db.commit()
    return {"ok": True}
