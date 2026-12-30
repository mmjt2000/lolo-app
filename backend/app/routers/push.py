from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel
from sqlalchemy.orm import Session
from sqlalchemy import text
import os, json
from ..database import get_db
from pywebpush import webpush, WebPushException

router = APIRouter()

VAPID_PRIVATE_PATH = os.getenv("VAPID_PRIVATE_KEY_PATH")
VAPID_PUBLIC = os.getenv("VAPID_PUBLIC_KEY")
VAPID_SUBJECT = "mailto:admin@lolo.mx"


class SubscriptionIn(BaseModel):
    user_id: str
    subscription: dict


@router.get("/vapid-key")
def get_vapid_key():
    return {"publicKey": VAPID_PUBLIC}


@router.post("/subscribe")
def subscribe(body: SubscriptionIn, db: Session = Depends(get_db)):
    endpoint = body.subscription.get("endpoint")
    if not endpoint:
        raise HTTPException(400, "endpoint manquant")
    db.execute(text("""
        INSERT INTO push_subscriptions (user_id, endpoint, subscription_json)
        VALUES (:uid, :ep, :sub)
        ON CONFLICT (endpoint) DO UPDATE SET subscription_json = :sub, user_id = :uid
    """), {"uid": body.user_id, "ep": endpoint, "sub": json.dumps(body.subscription)})
    db.commit()
    return {"ok": True, "message": "Souscription enregistree"}


@router.post("/send")
def send_push(title: str, body: str, user_id: str = None, db: Session = Depends(get_db)):
    if not VAPID_PRIVATE_PATH or not os.path.exists(VAPID_PRIVATE_PATH):
        raise HTTPException(500, "VAPID_PRIVATE_KEY_PATH manquant ou fichier introuvable")
    sql = "SELECT subscription_json FROM push_subscriptions"
    params = {}
    if user_id:
        sql += " WHERE user_id = :uid"
        params["uid"] = user_id
    rows = db.execute(text(sql), params).fetchall()
    sent = 0
    for r in rows:
        try:
            sub = json.loads(r.subscription_json)
            webpush(
                subscription_info=sub,
                data=json.dumps({"title": title, "body": body}),
                vapid_private_key=VAPID_PRIVATE_PATH,
                vapid_claims={"sub": VAPID_SUBJECT},
            )
            sent += 1
        except WebPushException as e:
            print("Push failed:", e)
        except Exception as e:
            print("Push error:", e)
    return {"ok": True, "sent": sent}
