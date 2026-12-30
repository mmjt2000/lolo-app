from fastapi import APIRouter, Request, HTTPException, Depends
from sqlalchemy.orm import Session
from sqlalchemy import text
import hmac
import hashlib
import json
import logging
from ..database import get_db

router = APIRouter()
logger = logging.getLogger(__name__)
CONEKTA_WEBHOOK_SECRET = "whsec_test_1234567890"

def verify_signature(payload: bytes, signature: str) -> bool:
    expected = hmac.new(
        CONEKTA_WEBHOOK_SECRET.encode('utf-8'),
        payload,
        hashlib.sha256
    ).hexdigest()
    return hmac.compare_digest(expected, signature)

@router.post("/conekta")
async def conekta_webhook(request: Request, db: Session = Depends(get_db)):
    body = await request.body()
    signature = request.headers.get("X-Conekta-Signature", "")
    
    if not verify_signature(body, signature):
        logger.warning(f"Invalid signature: {signature}")
        raise HTTPException(status_code=401, detail="Invalid signature")
    
    event = json.loads(body)
    event_type = event.get("type", "")
    data = event.get("data", {})
    order_id = data.get("id")
    
    logger.info(f"Webhook received: {event_type} for order {order_id}")
    
    if event_type == "charge.paid":
        ride = db.execute(text("SELECT id FROM rides WHERE conekta_order_id = :oid"), {"oid": order_id}).first()
        if ride:
            db.execute(text("UPDATE rides SET status = 'pagado' WHERE id = :rid"), {"rid": ride.id})
            db.commit()
            logger.info(f"Ride {ride.id} marked as paid")
    
    elif event_type == "charge.expired":
        ride = db.execute(text("SELECT id FROM rides WHERE conekta_order_id = :oid"), {"oid": order_id}).first()
        if ride:
            db.execute(text("UPDATE rides SET status = 'expired' WHERE id = :rid"), {"rid": ride.id})
            db.commit()
            logger.info(f"Ride {ride.id} marked as expired")
    
    return {"status": "ok"}
