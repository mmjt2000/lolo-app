from fastapi import APIRouter, Depends, WebSocket, WebSocketDisconnect
from pydantic import BaseModel
from sqlalchemy.orm import Session
from sqlalchemy import text
from ..database import get_db
from typing import Dict, List

router = APIRouter()

class NotificationManager:
    def __init__(self):
        self.connections: Dict[str, List[WebSocket]] = {}
    async def connect(self, ws: WebSocket, user_id: str):
        await ws.accept()
        self.connections.setdefault(user_id, []).append(ws)
    def disconnect(self, ws: WebSocket, user_id: str):
        if user_id in self.connections and ws in self.connections[user_id]:
            self.connections[user_id].remove(ws)
    async def send_to_user(self, user_id: str, data: dict):
        for ws in self.connections.get(user_id, []):
            try:
                await ws.send_json(data)
            except:
                pass

notif_manager = NotificationManager()

@router.websocket("/ws/{user_id}")
async def notif_ws(websocket: WebSocket, user_id: str):
    await notif_manager.connect(websocket, user_id)
    try:
        while True:
            await websocket.receive_text()
    except WebSocketDisconnect:
        notif_manager.disconnect(websocket, user_id)

class RegisterTokenIn(BaseModel):
    token: str
    platform: str = "web"

@router.post("/register-token/{user_id}")
def register_token(user_id: str, body: RegisterTokenIn, db: Session = Depends(get_db)):
    db.execute(text("""
        INSERT INTO push_tokens (id, user_id, token, platform, created_at)
        VALUES (gen_random_uuid(), :uid, :tok, :plat, NOW())
        ON CONFLICT (user_id) DO UPDATE SET token = :tok, platform = :plat
    """), {"uid": user_id, "tok": body.token, "plat": body.platform})
    db.commit()
    return {"ok": True, "user_id": user_id}

@router.get("/unread/{user_id}")
def unread(user_id: str, db: Session = Depends(get_db)):
    rows = db.execute(text("""
        SELECT id, title, body, created_at FROM notifications
        WHERE user_id = :uid AND NOT read ORDER BY created_at DESC LIMIT 20
    """), {"uid": user_id}).fetchall()
    return {"user_id": user_id, "count": len(rows), "notifications": [
        {"id": str(n.id), "title": n.title, "body": n.body, "created_at": n.created_at.isoformat() if n.created_at else None}
        for n in rows
    ]}

@router.post("/mark-read/{user_id}")
def mark_read(user_id: str, db: Session = Depends(get_db)):
    db.execute(text("UPDATE notifications SET read = TRUE WHERE user_id = :uid"), {"uid": user_id})
    db.commit()
    return {"ok": True}

@router.post("/send/{user_id}")
async def send_notif(user_id: str, body: dict, db: Session = Depends(get_db)):
    db.execute(text("""
        INSERT INTO notifications (id, user_id, title, body, created_at)
        VALUES (gen_random_uuid(), :uid, :title, :bd, NOW())
    """), {"uid": user_id, "title": body.get("title", ""), "bd": body.get("body", "")})
    db.commit()
    await notif_manager.send_to_user(user_id, body)
    return {"ok": True}
