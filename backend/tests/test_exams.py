from tests.conftest import register_user, today_iso, use_token


def test_exam_syllabus_sessions_and_mocks(client):
    register_user(client)
    today = today_iso(client)
    exam = client.post(
        "/api/exams",
        json={
            "name": "SSC CGL",
            "organization": "SSC",
            "exam_date": today,
            "application_deadline": today,
        },
    )
    assert exam.status_code == 201
    exam_id = exam.json()["id"]

    subject = client.post(
        f"/api/exams/{exam_id}/subjects", json={"name": "General Intelligence and Reasoning"}
    )
    assert subject.status_code == 201
    subject_id = subject.json()["id"]

    topic = client.post(
        f"/api/exams/subjects/{subject_id}/topics",
        json={"name": "Analogies", "priority": "High", "learning_status": "Learning"},
    )
    assert topic.status_code == 201
    topic_id = topic.json()["id"]

    patched = client.patch(
        f"/api/exams/topics/{topic_id}",
        json={"learning_status": "Completed", "completion_percentage": 100},
    )
    assert patched.status_code == 200

    session = client.post(
        "/api/exams/sessions",
        json={
            "exam_id": exam_id,
            "subject_id": subject_id,
            "topic_id": topic_id,
            "duration_minutes": 90,
            "mode": "pomodoro",
        },
    )
    assert session.status_code == 201

    detail = client.get(f"/api/exams/{exam_id}").json()
    assert detail["stats"]["study_minutes"] == 90
    assert detail["stats"]["completed_topics"] == 1
    assert len(detail["subjects"]) == 1

    mock = client.post(
        "/api/exams/mocks",
        json={
            "exam_id": exam_id,
            "name": "Mock 1",
            "total_marks": 200,
            "marks_obtained": 150,
            "attempted": 100,
            "correct": 75,
            "incorrect": 25,
            "scores": [
                {"subject_id": subject_id, "subject_name": "Reasoning", "marks_obtained": 40, "total_marks": 50},
                {"subject_name": "English", "marks_obtained": 30, "total_marks": 50},
            ],
        },
    )
    assert mock.status_code == 201
    assert mock.json()["accuracy"] == 75.0

    analytics = client.get("/api/exams/analytics").json()
    assert analytics["total_minutes"] == 90
    assert len(analytics["mock_trend"]) == 1
    assert len(analytics["weak_subjects"]) == 2

    mocks = client.get("/api/exams/mocks", params={"exam_id": exam_id}).json()
    assert len(mocks["items"]) == 1


def test_exam_validation_and_ownership(client):
    register_user(client)
    bad = client.post("/api/exams", json={"name": ""})
    assert bad.status_code == 422
    exam = client.post("/api/exams", json={"name": "IBPS PO"}).json()

    _, token_b = register_user(client, email="b@example.com", name="B")
    use_token(client, token_b)
    assert client.get(f"/api/exams/{exam['id']}").status_code == 404
    assert client.post(f"/api/exams/{exam['id']}/subjects", json={"name": "Hack"}).status_code == 404
    assert client.get("/api/exams").json()["items"] == []
