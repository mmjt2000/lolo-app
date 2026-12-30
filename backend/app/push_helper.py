import os, json
from sqlalchemy import text
from pywebpush import webpush, WebPushException
from .database import SessionLocal

VAPID_PRIVATE_PATH = os.getenv("VAPID_PRIVATE_KEY_PATH")
VAPID_SUBJECT = "mailto:admin@lolo.mx"


def send_push_to_user(user_id: str, title: str, body: str):
    """Envoie une notification push a un utilisateur specifique."""
    if not VAPID_PRIVATE_PATH or not os.path.exists(VAPID_PRIVATE_PATH):
        print("Push: VAPID_PRIVATE_KEY_PATH manquant")
        return
    db = SessionLocal()
    try:
        rows = db.execute(
            text("SELECT subscription_json FROM push_subscriptions WHERE user_id = :uid"),
            {"uid": user_id}
        ).fetchall()
        if not rows:
            print(f"Push: aucune souscription pour {user_id}")
            return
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
                print(f"Push failed to {user_id}: {e}")
            except Exception as e:
                print(f"Push error: {e}")
        print(f"Push: {sent} notification(s) envoyee(s) a {user_id}")
    finally:
        db.close()


def send_push_to_admins(title: str, body: str):
    """Envoie une notification push a tous les admins."""
    if not VAPID_PRIVATE_PATH or not os.path.exists(VAPID_PRIVATE_PATH):
        return
    db = SessionLocal()
    try:
        rows = db.execute(text("""
            SELECT ps.subscription_json
            FROM push_subscriptions ps
            JOIN users u ON u.id = ps.user_id
            WHERE u.role = 'admin'
        """)).fetchall()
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
            except Exception as e:
                print(f"Push admin error: {e}")
        print(f"Push: {sent} admin(s) notifie(s)")
    finally:
        db.close()
