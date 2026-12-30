from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel
from sqlalchemy.orm import Session
from sqlalchemy import text
import requests
from ..database import get_db

router = APIRouter()
import os
CONEKTA_KEY = os.getenv("CONEKTA_KEY", "")
CONEKTA_URL = "https://api.conekta.io/orders"
TYPE_MAP = {"card":"card", "oxxo":"cash", "spei":"spei"}
TEST_TOKENS = {"4242424242424242": "tok_test_visa_4242", "5555555555554444": "tok_test_mastercard_5555"}

class PayIn(BaseModel):
    ride_id: str
    method: str = "card"
    token_id: str = None
    card_number: str = None

def _get_ref(order_id):
    try:
        headers = {"Accept": "application/vnd.conekta-v2.0.0+json", "Authorization": f"Bearer {CONEKTA_KEY}"}
        r = requests.get(f"{CONEKTA_URL}/{order_id}", headers=headers, timeout=10)
        data = r.json()
        charges = data.get("charges", {}).get("data", [])
        if not charges: return {}
        pm = charges[0].get("payment_method", {})
        return {"reference": pm.get("reference"), "store_name": pm.get("store_name"), "barcode_url": pm.get("barcode_url")}
    except Exception:
        return {}

@router.post("/create-order")
def create_order(body: PayIn, db: Session = Depends(get_db)):
    ride = db.execute(text("SELECT id, estimated_fare, status FROM rides WHERE id = :rid"), {"rid": body.ride_id}).first()
    if not ride: raise HTTPException(404, "Viaje no encontrado")
    if str(ride.status) in ("pagado", "paid"): raise HTTPException(400, "Ya pagado")
    if str(ride.status) != "finalizado":
        raise HTTPException(400, f"El viaje debe finalizar antes de pagar. Estado actual: {ride.status}")
    amount_cents = int(float(ride.estimated_fare) * 100)
    if body.method == "efectivo":
        db.execute(text("UPDATE rides SET status = 'pendiente_pago', payment_method = 'efectivo' WHERE id = :rid"), {"rid": body.ride_id})
        db.commit()
        return {"order_id": f"cash_{body.ride_id[:8]}", "amount": float(ride.estimated_fare), "status": "pendiente_pago", "method": "efectivo", "message": "Pagarás al conductor en efectivo"}
    conekta_type = TYPE_MAP.get(body.method, body.method)
    payment_method = {"type": conekta_type}
    if conekta_type == "cash":
        payment_method["store"] = "OXXO"
    if conekta_type == "card":
        token = body.token_id
        if not token and body.card_number:
            num = body.card_number.replace(' ', '')
            token = TEST_TOKENS.get(num)
        if not token:
            raise HTTPException(400, "Token de tarjeta no válido. Usa 4242 4242 4242 4242 o 5555 5555 5555 4444")
        payment_method["token_id"] = token
    headers = {"Accept": "application/vnd.conekta-v2.0.0+json", "Content-Type": "application/json", "Authorization": f"Bearer {CONEKTA_KEY}"}
    payload = {"currency": "MXN", "line_items": [{"name": "Viaje LOLO", "unit_price": amount_cents, "quantity": 1}], "customer_info": {"name": "Pasajero LOLO", "email": "passenger@lolo.mx"}, "charges": [{"payment_method": payment_method, "pre_authorize": True if conekta_type == "card" else False}]}
    r = requests.post(CONEKTA_URL, json=payload, headers=headers, timeout=10)
    data = r.json()
    if r.status_code >= 400:
        msg = data.get("message", str(data)) if isinstance(data, dict) else str(data)
        raise HTTPException(400, f"Conekta {r.status_code}: {msg[:200]}")
    order_id = data.get("id")
    status = 'pendiente_pago'
    db.execute(text("UPDATE rides SET status = :st, payment_method = :pm, conekta_order_id = :oid WHERE id = :rid"), {"st": status, "pm": body.method, "oid": order_id, "rid": body.ride_id})
    db.commit()
    ref = _get_ref(order_id)
    msg = "Tarjeta pre-autorizada. Se cobrará al finalizar el viaje." if conekta_type == "card" else "Paga en OXXO/SPEI. El conductor llegará tras la confirmación."
    return {"order_id": order_id, "amount": float(ride.estimated_fare), "status": data.get("payment_status"), "method": body.method, "reference": ref.get("reference"), "store_name": ref.get("store_name"), "barcode_url": ref.get("barcode_url"), "message": msg}

