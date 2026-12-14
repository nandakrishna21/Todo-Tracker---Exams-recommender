from __future__ import annotations

import re
import xml.etree.ElementTree as ET
from datetime import datetime, timezone
from typing import Optional

import httpx

ATOM = "{http://www.w3.org/2005/Atom}"
YT = "{http://www.youtube.com/xml/schemas/2015}"
USER_AGENT = "Mozilla/5.0 (compatible; LifeOS/1.0)"
CHANNEL_ID_RE = re.compile(r"^UC[\w-]{20,}$")
CHANNEL_PAGE_ID_RE = re.compile(r'"(?:channelId|externalId)":"(UC[\w-]{20,})"')
DEFAULT_KEYWORDS = [
    "job",
    "vacancy",
    "notification",
    "result",
    "admit card",
    "syllabus",
    "recruitment",
    "exam",
    "apply",
    "last date",
    "cut off",
    "merit",
]


class YouTubeError(Exception):
    pass


def channel_page_url(raw: str) -> str:
    value = raw.strip()
    if value.startswith("@"):
        return f"https://www.youtube.com/{value}"
    if value.startswith("http://") or value.startswith("https://"):
        return value
    if "youtube.com" in value or "youtu.be" in value:
        return f"https://{value.lstrip('/')}"
    return f"https://www.youtube.com/@{value}"


def extract_handle(raw: str) -> str:
    value = raw.strip().rstrip("/")
    match = re.search(r"@([\w.-]+)", value)
    if match:
        return f"@{match.group(1)}"
    if CHANNEL_ID_RE.match(value):
        return ""
    return ""


def resolve_channel_id(raw: str, client: Optional[httpx.Client] = None) -> str:
    value = raw.strip()
    if CHANNEL_ID_RE.match(value):
        return value
    lookup = re.search(r"channel/(UC[\w-]{20,})", value)
    if lookup:
        return lookup.group(1)
    owned = client is not None
    http = client or httpx.Client(timeout=12, follow_redirects=True, headers={"User-Agent": USER_AGENT})
    try:
        response = http.get(channel_page_url(value))
        response.raise_for_status()
        match = CHANNEL_PAGE_ID_RE.search(response.text)
        if not match:
            raise YouTubeError("Could not find a YouTube channel at that link")
        return match.group(1)
    except httpx.HTTPError as exc:
        raise YouTubeError(f"YouTube channel lookup failed: {exc}") from exc
    finally:
        if not owned:
            http.close()


def parse_feed(xml_text: str) -> list[dict]:
    try:
        root = ET.fromstring(xml_text)
    except ET.ParseError as exc:
        raise YouTubeError("YouTube feed was not valid XML") from exc
    videos = []
    for entry in root.findall(f"{ATOM}entry"):
        video_id = (entry.findtext(f"{YT}videoId") or "").strip()
        title = (entry.findtext(f"{ATOM}title") or "").strip()
        published = (entry.findtext(f"{ATOM}published") or "").strip()
        if not title:
            continue
        link = entry.find(f"{ATOM}link")
        url = link.get("href") if link is not None else ""
        if not url and video_id:
            url = f"https://www.youtube.com/watch?v={video_id}"
        published_at = None
        if published:
            try:
                published_at = datetime.fromisoformat(published.replace("Z", "+00:00"))
            except ValueError:
                published_at = None
        videos.append(
            {
                "external_id": video_id,
                "title": title[:300],
                "url": url,
                "published_at": published_at,
            }
        )
    return videos


def fetch_channel_videos(
    channel_id: str, client: Optional[httpx.Client] = None
) -> list[dict]:
    owned = client is not None
    http = client or httpx.Client(timeout=15, follow_redirects=True, headers={"User-Agent": USER_AGENT})
    try:
        response = http.get(
            "https://www.youtube.com/feeds/videos.xml", params={"channel_id": channel_id}
        )
        response.raise_for_status()
        return parse_feed(response.text)
    except httpx.HTTPError as exc:
        raise YouTubeError(f"YouTube feed request failed: {exc}") from exc
    finally:
        if not owned:
            http.close()


def matches_keywords(title: str, keywords: list[str]) -> bool:
    if not keywords:
        return True
    lowered = title.lower()
    return any(keyword.lower() in lowered for keyword in keywords if keyword.strip())


def utcnow() -> datetime:
    return datetime.now(timezone.utc).replace(tzinfo=None)
