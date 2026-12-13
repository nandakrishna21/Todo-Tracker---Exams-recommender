from tests.conftest import register_user, today_iso, use_token


def test_jobs_summary_and_status(client):
    register_user(client)
    today = today_iso(client)
    job = client.post(
        "/api/career/jobs",
        json={
            "company": "Acme",
            "job_title": "Backend Developer",
            "status": "Applied",
            "application_date": today,
            "follow_up_date": today,
            "location": "Remote",
        },
    )
    assert job.status_code == 201
    summary = client.get("/api/career/summary").json()
    assert summary["total"] == 1
    assert summary["active"] == 1
    assert summary["pending_followups"] == 1

    updated = client.patch(
        f"/api/career/jobs/{job.json()['id']}", json={"status": "Offer Received"}
    )
    assert updated.status_code == 200
    summary = client.get("/api/career/summary").json()
    assert summary["offers"] == 1

    invalid = client.patch(
        f"/api/career/jobs/{job.json()['id']}", json={"status": "Hired!!"}
    )
    assert invalid.status_code == 422


def test_interview_linking_and_prep_tasks(client):
    register_user(client)
    today = today_iso(client)
    job = client.post(
        "/api/career/jobs", json={"company": "Acme", "job_title": "Engineer", "status": "Applied"}
    ).json()
    interview = client.post(
        "/api/career/interviews",
        json={
            "job_application_id": job["id"],
            "company": "Acme",
            "role": "Engineer",
            "round": "Technical Interview",
            "interview_date": today,
            "interview_time": "11:30",
        },
    )
    assert interview.status_code == 201
    interview_id = interview.json()["id"]
    assert interview.json()["status"] == "scheduled"

    task = client.post(
        "/api/tasks",
        json={"title": "Practice DSA", "interview_id": interview_id, "due_date": today},
    )
    assert task.status_code == 201

    listed = client.get("/api/career/interviews", params={"upcoming": True}).json()["items"]
    assert len(listed) == 1
    assert listed[0]["prep_tasks"][0]["title"] == "Practice DSA"

    note = client.post(
        f"/api/career/interviews/{interview_id}/notes", json={"content": "Asked about indexes"}
    )
    assert note.status_code == 201
    detail = client.get("/api/career/interviews", params={"upcoming": True}).json()["items"][0]
    assert len(detail["notes"]) == 1

    updated = client.patch(
        f"/api/career/interviews/{interview_id}",
        json={"status": "completed", "result": "Selected"},
    )
    assert updated.json()["status"] == "completed"
    assert updated.json()["result"] == "Selected"


def test_career_ownership(client):
    register_user(client)
    today = today_iso(client)
    job = client.post(
        "/api/career/jobs", json={"company": "Private", "job_title": "Secret", "status": "Applied"}
    ).json()
    _, token_b = register_user(client, email="b@example.com", name="B")
    use_token(client, token_b)
    assert client.patch(f"/api/career/jobs/{job['id']}", json={"status": "Rejected"}).status_code == 404
    assert client.get("/api/career/summary").json()["total"] == 0
    assert client.post(
        "/api/career/interviews",
        json={"company": "X", "interview_date": today},
    ).status_code == 201
