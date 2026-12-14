from datetime import date, timedelta

from tests.conftest import create_task, register_user, today_iso


def test_push_subscription_lifecycle(client):
    register_user(client)
    status = client.get("/api/push/status").json()
    assert status["subscribed"] is False
    assert status["configured"] is False

    vapid = client.get("/api/push/vapid-key").json()
    assert "public_key" in vapid

    subscribe = client.post(
        "/api/push/subscribe",
        json={"endpoint": "https://example.com/push/abc", "keys": {"p256dh": "x", "auth": "y"}},
    )
    assert subscribe.status_code == 200
    assert client.get("/api/push/status").json()["count"] == 1

    again = client.post(
        "/api/push/subscribe",
        json={"endpoint": "https://example.com/push/abc", "keys": {"p256dh": "z", "auth": "w"}},
    )
    assert again.status_code == 200
    assert client.get("/api/push/status").json()["count"] == 1

    unsub = client.post(
        "/api/push/unsubscribe", json={"endpoint": "https://example.com/push/abc"}
    )
    assert unsub.status_code == 200
    assert client.get("/api/push/status").json()["count"] == 0


def test_push_cron_requires_secret(client):
    register_user(client)
    assert client.post("/api/push/cron").status_code == 403
    assert client.post("/api/push/cron", headers={"x-cron-secret": "wrong"}).status_code == 403


def test_resumes_and_offers(client):
    register_user(client)
    resume = client.post(
        "/api/career/resumes",
        json={"name": "Backend resume", "link": "https://drive.example/resume.pdf", "is_default": True},
    )
    assert resume.status_code == 201, resume.text
    assert resume.json()["is_default"] is True

    second = client.post("/api/career/resumes", json={"name": "Frontend resume", "is_default": True})
    assert second.status_code == 201
    resumes = client.get("/api/career/resumes").json()["items"]
    assert len(resumes) == 2
    defaults = [row for row in resumes if row["is_default"]]
    assert len(defaults) == 1
    assert defaults[0]["name"] == "Frontend resume"

    patched = client.patch(f"/api/career/resumes/{resume.json()['id']}", json={"notes": "v2"})
    assert patched.json()["notes"] == "v2"
    assert client.delete(f"/api/career/resumes/{resume.json()['id']}").status_code == 200

    offer = client.post(
        "/api/career/offers",
        json={"company": "Acme", "role": "Backend Engineer", "ctc": "12 LPA", "status": "Pending"},
    )
    assert offer.status_code == 201, offer.text
    accepted = client.patch(
        f"/api/career/offers/{offer.json()['id']}", json={"status": "Accepted", "ctc": "14 LPA"}
    )
    assert accepted.json()["status"] == "Accepted"
    assert accepted.json()["ctc"] == "14 LPA"
    assert len(client.get("/api/career/offers").json()["items"]) == 1
    assert client.delete(f"/api/career/offers/{offer.json()['id']}").status_code == 200


def test_revision_queue_prioritises_weak_topics(client):
    register_user(client)
    exam = client.post("/api/exams", json={"name": "SSC CGL", "exam_date": today_iso(client)}).json()
    subject = client.post(
        f"/api/exams/{exam['id']}/subjects", json={"name": "Reasoning"}
    ).json()
    weak = client.post(
        f"/api/exams/subjects/{subject['id']}/topics",
        json={"name": "Syllogism", "priority": "High", "learning_status": "Needs Revision"},
    ).json()
    client.post(
        f"/api/exams/subjects/{subject['id']}/topics",
        json={"name": "Number series", "priority": "Low"},
    )
    done = client.post(
        f"/api/exams/subjects/{subject['id']}/topics",
        json={"name": "Coding decoding", "learning_status": "Completed"},
    ).json()

    queue = client.get("/api/exams/revision-queue").json()["items"]
    assert queue
    ids = [row["id"] for row in queue]
    assert weak["id"] in ids
    assert done["id"] not in ids
    assert queue[0]["id"] == weak["id"]
    assert queue[0]["exam_name"] == "SSC CGL"


def test_calendar_ics_feed(client):
    register_user(client)
    today = today_iso(client)
    create_task(client, title="Feed task", due_date=today)
    link = client.get("/api/calendar/feed-link").json()["url"]
    token = link.rsplit("/", 1)[-1].removesuffix(".ics")

    response = client.get(f"/api/calendar/feed/{token}.ics")
    assert response.status_code == 200
    assert response.headers["content-type"].startswith("text/calendar")
    body = response.text
    assert "BEGIN:VCALENDAR" in body
    assert "Feed task" in body
    assert "DTSTART;VALUE=DATE:" + today.replace("-", "") in body

    assert client.get("/api/calendar/feed/bad-token.ics").status_code == 404
