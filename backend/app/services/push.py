from __future__ import annotations

import json
import logging
from datetime import date

from sqlalchemy.orm import Session

from ..config import settings
from ..models import PushDelivery, PushSubscription, User

logger = logging.getLogger("lifeos.push")


class StaleSubscription(Exception):
    pass


def configured() -> bool:
    return bool(settings.push_vapid_private_key and settings.push_vapid_public_key)


def send(subscription: PushSubscription, payload: dict) -> None:
    from pywebpush import WebPushException, webpush

    try:
        webpush(
            subscription_info=json.loads(json.dumps(subscription.data)),
            data=json.dumps(payload),
            vapid_private_key=settings.push_vapid_private_key,
            vapid_claims={"sub": f"mailto:{settings.push_contact_email}"},
            timeout=15,
        )
    except WebPushException as exc:
        status = getattr(getattr(exc, "response", None), "status_code", None)
        if status in (404, 410):
            raise StaleSubscription() from exc
        raise


def notify_due_items(db: Session, user: User, items: list[dict], day: date) -> dict:
    """Send a single push per user for the reminders due right now."""
    if not configured() or not items:
        return {"sent": 0, "skipped": 0}

    fresh = []
    for item in items:
        key = str(item.get("key") or "")[:200]
        if not key:
            continue
        exists = (
            db.query(PushDelivery.id)
            .filter(
                PushDelivery.user_id == user.id,
                PushDelivery.key == key,
                PushDelivery.day == day,
            )
            .first()
        )
        if exists:
            continue
        fresh.append(item)

    if not fresh:
        return {"sent": 0, "skipped": len(items)}

    titles = [str(item.get("title") or "") for item in fresh[:3]]
    body = " · ".join(title for title in titles if title) or "You have reminders due."
    if len(fresh) > 3:
        body += f" (+{len(fresh) - 3} more)"
    payload = {
        "title": "LifeOS reminder",
        "body": body,
        "tag": str(fresh[0].get("key") or "lifeos"),
        "url": "/",
    }

    subscriptions = (
        db.query(PushSubscription).filter(PushSubscription.user_id == user.id).all()
    )
    sent = 0
    for subscription in subscriptions:
        try:
            send(subscription, payload)
            sent += 1
        except StaleSubscription:
            db.delete(subscription)
        except Exception:
            logger.exception("push delivery failed for user %s", user.id)

    for item in fresh:
        db.add(
            PushDelivery(
                user_id=user.id,
                key=str(item.get("key"))[:200],
                day=day,
            )
        )
    db.commit()
    return {"sent": sent, "skipped": len(items) - len(fresh)}
