from datetime import date, timedelta

from tests.conftest import register_user, today_iso

CHANNEL_ID = "UCabcdefghijklmnopqrstuv"


def _today(client) -> date:
    return date.fromisoformat(today_iso(client))


def test_flashcards_review_scheduling(client):
    register_user(client)
    created = client.post(
        "/api/flashcards", json={"front": "Capital of France?", "back": "Paris"}
    )
    assert created.status_code == 201, created.text
    card = created.json()
    today = _today(client)
    assert card["due_date"] == today.isoformat()

    first = client.post(f"/api/flashcards/{card['id']}/review", json={"grade": 5})
    assert first.json()["interval_days"] == 1
    assert first.json()["due_date"] == (today + timedelta(days=1)).isoformat()
    assert first.json()["repetitions"] == 1

    second = client.post(f"/api/flashcards/{card['id']}/review", json={"grade": 4})
    assert second.json()["interval_days"] == 6
    assert second.json()["repetitions"] == 2

    lapse = client.post(f"/api/flashcards/{card['id']}/review", json={"grade": 0})
    body = lapse.json()
    assert body["lapses"] == 1
    assert body["repetitions"] == 0
    assert body["due_date"] == today.isoformat()

    due = client.get("/api/flashcards?due=true").json()
    assert due["due_count"] >= 1
    assert client.delete(f"/api/flashcards/{card['id']}").status_code == 200


def test_flashcard_from_topic(client):
    register_user(client)
    exam = client.post("/api/exams", json={"name": "SSC CGL"}).json()
    subject = client.post(f"/api/exams/{exam['id']}/subjects", json={"name": "Math"}).json()
    topic = client.post(
        f"/api/exams/subjects/{subject['id']}/topics",
        json={"name": "Percentages", "notes": "Percent = value/total x 100"},
    ).json()
    card = client.post("/api/flashcards/from-topic", json={"topic_id": topic["id"]})
    assert card.status_code == 201, card.text
    assert "Percentages" in card.json()["front"]
    assert "Percent" in card.json()["back"]


def test_study_calendar_and_subject_coverage(client):
    register_user(client)
    today = _today(client)
    exam = client.post("/api/exams", json={"name": "SSC CGL", "exam_date": today.isoformat()}).json()
    subject = client.post(f"/api/exams/{exam['id']}/subjects", json={"name": "Math"}).json()
    client.post(
        f"/api/exams/subjects/{subject['id']}/topics",
        json={"name": "Algebra", "completion_percentage": 80, "learning_status": "Practiced"},
    )
    session = client.post(
        "/api/exams/sessions",
        json={
            "exam_id": exam["id"],
            "started_at": f"{today.isoformat()}T09:00:00",
            "duration_minutes": 45,
        },
    )
    assert session.status_code in (200, 201), session.text

    calendar = client.get("/api/exams/study-calendar?days=30").json()
    by_date = {row["date"]: row["minutes"] for row in calendar["days"]}
    assert by_date[today.isoformat()] == 45
    assert calendar["total_minutes"] >= 45

    detail = client.get(f"/api/exams/{exam['id']}").json()
    subject_row = detail["subjects"][0]
    assert subject_row["coverage_percentage"] == 80
    assert subject_row["total_topics"] == 1


def test_mock_analytics_v2(client):
    register_user(client)
    today = _today(client)
    exam = client.post("/api/exams", json={"name": "SSC CGL"}).json()
    subject = client.post(f"/api/exams/{exam['id']}/subjects", json={"name": "Reasoning"}).json()
    mock = client.post(
        "/api/exams/mocks",
        json={
            "exam_id": exam["id"],
            "name": "Mock 1",
            "taken_on": today.isoformat(),
            "total_marks": 200,
            "marks_obtained": 150,
            "attempted": 80,
            "correct": 60,
            "incorrect": 20,
            "time_minutes": 60,
            "scores": [
                {
                    "subject_id": subject["id"],
                    "subject_name": "Reasoning",
                    "marks_obtained": 30,
                    "total_marks": 50,
                }
            ],
        },
    )
    assert mock.status_code in (200, 201), mock.text

    analytics = client.get(f"/api/exams/analytics?exam_id={exam['id']}").json()
    assert analytics["mocks_v2"][0]["accuracy"] == 75
    assert analytics["mocks_v2"][0]["time_per_question_sec"] == 45
    assert analytics["subjects_v2"][0]["subject"] == "Reasoning"
    assert analytics["subjects_v2"][0]["avg_percent"] == 60
    assert analytics["weak_areas"][0]["subject"] == "Reasoning"


def test_timeline_pipeline_creates_job_and_task(client):
    register_user(client)
    entry = client.post(
        "/api/timeline", json={"title": "SSC CGL apply link", "url": "https://example.com/apply"}
    ).json()
    apply_by = (_today(client) + timedelta(days=3)).isoformat()
    result = client.post(
        f"/api/timeline/{entry['id']}/pipeline",
        json={"company": "SSC", "job_title": "CGL 2026", "apply_by": apply_by},
    )
    assert result.status_code == 200, result.text
    body = result.json()
    tasks = client.get("/api/tasks?view=all").json()["items"]
    task = next(item for item in tasks if item["id"] == body["task_id"])
    assert task["title"].startswith("Apply:")
    assert task["due_date"] == apply_by
    jobs = client.get("/api/career/jobs").json()
    items = jobs["items"] if isinstance(jobs, dict) else jobs
    assert any(row["id"] == body["job_id"] for row in items)


def test_followup_cadence_in_due_reminders(client):
    register_user(client)
    today = _today(client)
    job = client.post(
        "/api/career/jobs",
        json={
            "company": "Acme",
            "job_title": "Engineer",
            "status": "Applied",
            "application_date": (today - timedelta(days=3)).isoformat(),
        },
    )
    assert job.status_code == 201, job.text
    job_id = job.json()["id"]
    items = client.get("/api/calendar/reminders/due").json()["items"]
    assert any(item["key"] == f"job-followup-{job_id}-3" for item in items)


def test_resume_jd_match(client):
    register_user(client)
    response = client.post(
        "/api/career/match",
        json={
            "jd_text": "We need Python and SQL experience with APIs and testing.",
            "resume_text": "Built Python APIs with testing experience.",
        },
    )
    assert response.status_code == 200, response.text
    body = response.json()
    assert body["score"] > 0
    assert "python" in body["matched"]
    assert "sql" in body["missing"]


def test_settings_import_tasks_and_habits(client):
    register_user(client)
    result = client.post(
        "/api/settings/import",
        json={
            "tasks": [
                {"title": "Imported task", "priority": "High", "category": "Personal"},
                {"title": ""},
            ],
            "habits": [{"name": "Read", "category": "Learning", "frequency": "daily"}],
        },
    )
    assert result.status_code == 200, result.text
    body = result.json()
    assert body["created_tasks"] == 1
    assert body["skipped_tasks"] == 1
    assert body["created_habits"] == 1
    tasks = client.get("/api/tasks?view=all").json()["items"]
    assert any(item["title"] == "Imported task" for item in tasks)


def test_push_devices(client):
    register_user(client)
    client.post(
        "/api/push/subscribe",
        json={"endpoint": "https://example.com/push/dev1", "keys": {"p256dh": "x", "auth": "y"}},
    )
    devices = client.get("/api/push/devices").json()["items"]
    assert len(devices) == 1
    assert devices[0]["host"] == "example.com"
    assert client.delete(f"/api/push/devices/{devices[0]['id']}").status_code == 200
    assert client.get("/api/push/devices").json()["items"] == []
