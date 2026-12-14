from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session

from ..database import get_db
from ..deps import get_current_user, owned_or_404
from ..models import AIActionLog, AIConversation, AIMessage, User, UserPreference
from ..schemas import ChatIn
from ..services import ai as ai_service
from ..services import agent as agent_service

router = APIRouter(prefix="/ai", tags=["ai"])


def _prefs(db: Session, user: User) -> UserPreference:
    prefs = db.get(UserPreference, user.id)
    if not prefs:
        prefs = UserPreference(user_id=user.id)
        db.add(prefs)
        db.commit()
        db.refresh(prefs)
    return prefs


def _action_dict(log: AIActionLog) -> dict:
    return {
        "id": log.id,
        "action_type": log.action_type,
        "payload": log.payload,
        "status": log.status,
        "result": log.result,
        "source": log.source,
        "trigger_key": log.trigger_key,
        "created_at": log.created_at,
    }


@router.get("/status")
def status(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    prefs = _prefs(db, user)
    state = ai_service.provider_state(user, prefs)
    pending = (
        db.query(AIActionLog)
        .filter(AIActionLog.user_id == user.id, AIActionLog.status == "proposed")
        .count()
    )
    return {**state, "pending_actions": pending}


@router.get("/conversations")
def conversations(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    rows = (
        db.query(AIConversation)
        .filter(AIConversation.user_id == user.id)
        .order_by(AIConversation.updated_at.desc())
        .limit(50)
        .all()
    )
    return {
        "items": [
            {
                "id": c.id,
                "title": c.title,
                "updated_at": c.updated_at,
                "message_count": len(c.messages),
            }
            for c in rows
        ]
    }


@router.get("/conversations/{conversation_id}")
def conversation(
    conversation_id: int,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    conv = owned_or_404(db, AIConversation, conversation_id, user, "Conversation")
    actions = (
        db.query(AIActionLog)
        .filter(
            AIActionLog.user_id == user.id,
            AIActionLog.conversation_id == conv.id,
        )
        .order_by(AIActionLog.id.asc())
        .all()
    )
    return {
        "id": conv.id,
        "title": conv.title,
        "messages": [
            {"id": m.id, "role": m.role, "content": m.content, "created_at": m.created_at}
            for m in conv.messages
        ],
        "actions": [_action_dict(a) for a in actions],
    }


@router.delete("/conversations/{conversation_id}")
def delete_conversation(
    conversation_id: int,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    conv = owned_or_404(db, AIConversation, conversation_id, user, "Conversation")
    db.delete(conv)
    db.commit()
    return {"ok": True}


@router.post("/chat")
def chat(
    data: ChatIn,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    prefs = _prefs(db, user)
    if data.conversation_id:
        conv = owned_or_404(db, AIConversation, data.conversation_id, user, "Conversation")
    else:
        conv = AIConversation(user_id=user.id, title=data.message[:80])
        db.add(conv)
        db.commit()
        db.refresh(conv)

    db.add(AIMessage(user_id=user.id, conversation_id=conv.id, role="user", content=data.message))
    db.commit()

    result = ai_service.chat(db, user, prefs, data.message)
    proposed = ai_service.propose_actions(db, user, conv.id, result.get("actions", []))
    reply = result["reply"]
    db.add(
        AIMessage(user_id=user.id, conversation_id=conv.id, role="assistant", content=reply)
    )
    db.commit()

    return {
        "conversation_id": conv.id,
        "reply": reply,
        "provider": result.get("provider", "rules"),
        "actions": proposed,
        "suggestions": result.get("suggestions", []),
    }


@router.post("/checkin")
def checkin(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    prefs = _prefs(db, user)
    return ai_service.checkin(db, user, prefs)


@router.get("/actions")
def list_actions(
    status: str = "proposed",
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    query = db.query(AIActionLog).filter(AIActionLog.user_id == user.id)
    if status:
        query = query.filter(AIActionLog.status == status)
    rows = query.order_by(AIActionLog.id.desc()).limit(100).all()
    return {"items": [_action_dict(a) for a in rows]}


@router.post("/actions/{action_id}/confirm")
def confirm_action(
    action_id: int,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    action = owned_or_404(db, AIActionLog, action_id, user, "Action")
    if action.status != "proposed":
        raise HTTPException(status_code=409, detail=f"Action is already {action.status}")
    try:
        result = ai_service.execute_action(db, user, action.action_type, action.payload or {})
        action.status = "executed"
        action.result = result
        db.commit()
        return {"ok": True, "action": _action_dict(action)}
    except HTTPException:
        db.rollback()
        raise
    except Exception as exc:
        db.rollback()
        action = db.get(AIActionLog, action_id)
        action.status = "failed"
        action.result = str(exc)[:500]
        db.commit()
        raise HTTPException(status_code=400, detail="Could not execute this action")


@router.post("/actions/{action_id}/reject")
def reject_action(
    action_id: int,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    action = owned_or_404(db, AIActionLog, action_id, user, "Action")
    if action.status != "proposed":
        raise HTTPException(status_code=409, detail=f"Action is already {action.status}")
    action.status = "rejected"
    action.result = "Rejected by user"
    db.commit()
    return {"ok": True, "action": _action_dict(action)}


@router.post("/agent/run")
def agent_run(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    return agent_service.run(db, user)


@router.post("/briefing")
def briefing(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    prefs = _prefs(db, user)
    state = ai_service.provider_state(user, prefs)
    text = ai_service.briefing_text(db, user)
    if state["provider"] in ("gemini", "openrouter", "ollama"):
        try:
            raw = ai_service.call_llm(
                [
                    {
                        "role": "system",
                        "content": "You are LifeOS. Turn the data into a short, warm daily briefing with 4-6 bullet points. "
                        "Return JSON {\"reply\": string}. Do not invent facts.",
                    },
                    {"role": "user", "content": text},
                ],
                state["provider"],
                state["model"],
            )
            parsed = ai_service._parse_json(raw)
            if parsed.get("reply"):
                text = parsed["reply"]
        except Exception:
            pass
    return {"briefing": text, "provider": state["provider"]}


@router.post("/weekly-review")
def weekly_review(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    prefs = _prefs(db, user)
    state = ai_service.provider_state(user, prefs)
    text = ai_service.weekly_review(db, user)
    if state["provider"] in ("gemini", "openrouter", "ollama"):
        try:
            raw = ai_service.call_llm(
                [
                    {
                        "role": "system",
                        "content": "You are LifeOS. Summarize this week supportively with concrete next steps. "
                        "Return JSON {\"reply\": string}. Use only the provided data.",
                    },
                    {"role": "user", "content": text},
                ],
                state["provider"],
                state["model"],
            )
            parsed = ai_service._parse_json(raw)
            if parsed.get("reply"):
                text = parsed["reply"]
        except Exception:
            pass
    return {"review": text, "provider": state["provider"]}
