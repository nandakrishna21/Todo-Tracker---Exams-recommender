from datetime import datetime, timedelta, timezone

from app.services import youtube
from tests.conftest import register_user, today_iso

CHANNEL_ID = "UCabcdefghijklmnopqrstuv"


def test_manual_timeline_crud_and_task_conversion(client):
    register_user(client)
    created = client.post(
        "/api/timeline",
        json={
            "title": "SSC CGL notification released",
            "url": "https://example.com/ssc",
            "summary": "Apply before the last date.",
            "tags": ["ssc", "notification"],
        },
    )
    assert created.status_code == 200, created.text
    entry = created.json()
    assert entry["source"] == "manual"

    listing = client.get("/api/timeline?status=all").json()
    assert listing["total"] == 1
    assert listing["unread"] == 1

    saved = client.patch(f"/api/timeline/{entry['id']}", json={"is_saved": True, "is_read": True})
    assert saved.json()["is_saved"] is True
    assert saved.json()["is_read"] is True

    task = client.post(f"/api/timeline/{entry['id']}/task", json={"priority": "High"})
    assert task.status_code == 200, task.text
    tasks = client.get("/api/tasks?view=all").json()
    assert any(item["id"] == task.json()["task_id"] for item in tasks["items"])

    assert client.delete(f"/api/timeline/{entry['id']}").status_code == 200
    assert client.get("/api/timeline").json()["total"] == 0


def test_follow_channel_and_refresh_filters_keywords(client, monkeypatch):
    register_user(client)
    followed = client.post(
        "/api/timeline/channels",
        json={"channel": CHANNEL_ID, "name": "Job Updates", "filter_mode": "keywords", "keywords": ["notification"]},
    )
    assert followed.status_code == 200, followed.text
    assert followed.json()["channel_id"] == CHANNEL_ID

    duplicate = client.post("/api/timeline/channels", json={"channel": CHANNEL_ID})
    assert duplicate.status_code == 409

    published = datetime.now(timezone.utc)
    videos = [
        {
            "external_id": "vid-match",
            "title": "New notification for SSC CGL 2026",
            "url": "https://youtube.com/watch?v=vid-match",
            "published_at": published,
        },
        {
            "external_id": "vid-skip",
            "title": "Random vlog",
            "url": "https://youtube.com/watch?v=vid-skip",
            "published_at": published - timedelta(days=1),
        },
    ]
    monkeypatch.setattr(youtube, "fetch_channel_videos", lambda channel_id: videos)

    refreshed = client.post("/api/timeline/refresh?force=true")
    assert refreshed.status_code == 200, refreshed.text
    assert refreshed.json()["added"] == 1

    entries = client.get("/api/timeline").json()["items"]
    assert len(entries) == 1
    assert entries[0]["source"] == "youtube"
    assert entries[0]["channel_name"] == "Job Updates"

    again = client.post("/api/timeline/refresh?force=true")
    assert again.json()["added"] == 0

    channels = client.get("/api/timeline/channels").json()["items"]
    assert len(channels) == 1
    assert client.delete(f"/api/timeline/channels/{channels[0]['id']}").status_code == 200
    assert client.get("/api/timeline").json()["total"] == 0


def test_refresh_uses_cache_without_force(client, monkeypatch):
    register_user(client)
    client.post("/api/timeline/channels", json={"channel": CHANNEL_ID, "name": "Jobs"})
    calls = {"count": 0}

    def fake(channel_id):
        calls["count"] += 1
        return []

    monkeypatch.setattr(youtube, "fetch_channel_videos", fake)
    assert client.post("/api/timeline/refresh").status_code == 200
    assert calls["count"] == 1
    cached = client.post("/api/timeline/refresh").json()
    assert calls["count"] == 1
    assert cached["channels"][0].get("skipped") == "cached"


def test_timeline_filter_by_channel(client):
    register_user(client)
    channel = client.post(
        "/api/timeline/channels",
        json={"channel": CHANNEL_ID, "name": "Job Updates", "filter_mode": "all"},
    ).json()
    client.post("/api/timeline", json={"title": "Manual note"})
    client.post(
        "/api/timeline",
        json={"title": "Channel video", "url": "https://youtube.com/watch?v=1"},
    )
    entry = client.post(
        "/api/timeline",
        json={"title": "From channel feed"},
    ).json()
    client.patch(
        f"/api/timeline/{entry['id']}", json={"is_read": True}
    )
    # move the manual entry into the channel by following flow is covered by
    # refresh tests; here we assert the channel filter parameter is accepted
    # and returns only matching rows (none created via API carry channel_id).
    filtered = client.get(f"/api/timeline?channel_id={channel['id']}").json()
    assert filtered["total"] == 0
    everything = client.get("/api/timeline").json()
    assert everything["total"] >= 3


def test_timeline_cron_requires_secret_and_refreshes(client, monkeypatch):
    from app.routers import timeline as timeline_router

    register_user(client)
    assert client.post("/api/timeline/cron").status_code == 403

    monkeypatch.setattr(timeline_router.settings, "push_cron_secret", "cron-secret")
    assert client.post("/api/timeline/cron", headers={"x-cron-secret": "wrong"}).status_code == 403

    client.post("/api/timeline/channels", json={"channel": CHANNEL_ID, "name": "Jobs", "filter_mode": "all"})
    monkeypatch.setattr(
        youtube,
        "fetch_channel_videos",
        lambda channel_id: [
            {
                "external_id": "cron-vid",
                "title": "New job video",
                "url": "https://youtube.com/watch?v=cron-vid",
                "published_at": datetime.now(timezone.utc),
            }
        ],
    )
    result = client.post("/api/timeline/cron", headers={"x-cron-secret": "cron-secret"})
    assert result.status_code == 200, result.text
    assert result.json()["added"] == 1
    assert client.get("/api/timeline").json()["total"] == 1


def test_parse_feed_extracts_videos():
    xml = """<?xml version="1.0" encoding="UTF-8"?>
    <feed xmlns="http://www.w3.org/2005/Atom" xmlns:yt="http://www.youtube.com/xml/schemas/2015">
      <entry>
        <yt:videoId>abc123</yt:videoId>
        <title>SSC CGL vacancy update</title>
        <published>2026-12-01T10:00:00+00:00</published>
        <link href="https://www.youtube.com/watch?v=abc123"/>
      </entry>
    </feed>"""
    videos = youtube.parse_feed(xml)
    assert len(videos) == 1
    assert videos[0]["external_id"] == "abc123"
    assert videos[0]["title"] == "SSC CGL vacancy update"
    assert videos[0]["published_at"].year == 2026


def test_matches_keywords_case_insensitive():
    assert youtube.matches_keywords("New NOTIFICATION out", ["notification"])
    assert not youtube.matches_keywords("Random vlog", ["notification"])
    assert youtube.matches_keywords("Anything", [])
