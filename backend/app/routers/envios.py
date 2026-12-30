from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel
from sqlalchemy.orm import Session
from sqlalchemy import text
import random
from ..database import get_db
from ..push_helper import send_push_to_user

router = APIRouter()


class EnvioIn(BaseModel):
    sender_id: str
    pickup_address: str
    dropoff_address: str
    pickup_lat: float = 20.5887
    pickup_lng: float = -100.3899
    dropoff_lat: float = 20.5887
    dropoff_lng: float = -100.3899
    package_desc: str = "Paquete"
    weight_kg: float = 1.0


class EnvioAction(BaseModel):
    driver_id: str = None
    pin: str = None


@router.post("/quote")
def envio_quote(body: EnvioIn):
    base = 40.0
    per_kg = 15.0
    price = base + (body.weight_kg * per_kg)
    return {"estimated_price": round(price, 2), "currency": "MXN"}


@router.post("/")
async def create_envio(body: EnvioIn, db: Session = Depends(get_db)):
    pin = f"{random.randint(1000, 9999)}"
    price = 40.0 + (body.weight_kg * 15.0)
    r = db.execute(text("""
        INSERT INTO shipments (sender_id, pickup_address, dropoff_address, pickup_lat, pickup_lng, dropoff_lat, dropoff_lng, package_desc, weight_kg, estimated_price, delivery_pin, status)
        VALUES (:sid, :pa, :da, :plat, :plng, :dlat, :dlng, :desc, :w, :price, :pin, 'solicitado')
        RETURNING id
    """), {
        "sid": body.sender_id, "pa": body.pickup_address, "da": body.dropoff_address,
        "plat": body.pickup_lat, "plng": body.pickup_lng, "dlat": body.dropoff_lat, "dlng": body.dropoff_lng,
        "desc": body.package_desc, "w": body.weight_kg, "price": price, "pin": pin
    })
    db.commit()
    envio_id = str(r.fetchone()[0])

    # Notifier les chauffeurs disponibles
    try:
        drivers = db.execute(text("""
            SELECT u.id FROM users u
            JOIN driver_profiles dp ON dp.user_id = u.id
            WHERE u.role = 'driver'
              AND dp.status = 'available'
              AND (dp.approval_status = 'approved' OR dp.approval_status IS NULL)
        """)).fetchall()
        for d in drivers:
            send_push_to_user(
                user_id=str(d.id),
                title="📦 Nuevo envío disponible",
                body=f"{body.package_desc} · {body.weight_kg} kg · ${round(price, 2)} MXN"
            )
    except Exception as e:
        print("Push create_envio failed:", e)

    return {"envio_id": envio_id, "delivery_pin": pin, "estimated_price": round(price, 2), "status": "solicitado"}


@router.get("/pending")
def get_pending_envios(db: Session = Depends(get_db)):
    rows = db.execute(text("""
        SELECT id, pickup_address, dropoff_address, package_desc, weight_kg, estimated_price
        FROM shipments WHERE status = 'solicitado' ORDER BY created_at DESC LIMIT 10
    """)).fetchall()
    return [{"envio_id": str(r.id), "pickup": r.pickup_address, "dropoff": r.dropoff_address,
             "desc": r.package_desc, "weight": r.weight_kg, "price": float(r.estimated_price)} for r in rows]


@router.get("/{envio_id}/state")
def get_envio_state(envio_id: str, db: Session = Depends(get_db)):
    r = db.execute(text("""
        SELECT s.id, s.status, s.estimated_price, s.pickup_address, s.dropoff_address,
               s.package_desc, s.delivery_pin, s.driver_id,
               dp.full_name AS driver_name, dp.vehicle_model, dp.vehicle_plate
        FROM shipments s
        LEFT JOIN driver_profiles dp ON dp.user_id = s.driver_id
        WHERE s.id = :id
    """), {"id": envio_id}).first()
    if not r: raise HTTPException(404, "Envio no encontrado")
    return {
        "envio_id": str(r.id),
        "status": r.status,
        "estimated_price": float(r.estimated_price or 0),
        "pickup_address": r.pickup_address,
        "dropoff_address": r.dropoff_address,
        "package_desc": r.package_desc,
        "delivery_pin": r.delivery_pin,
        "driver": {
            "full_name": r.driver_name or "",
            "vehicle_model": r.vehicle_model or "",
            "vehicle_plate": r.vehicle_plate or "",
        } if r.driver_id else None,
    }


@router.post("/{envio_id}/accept")
async def accept_envio(envio_id: str, body: EnvioAction, db: Session = Depends(get_db)):
    r = db.execute(text("SELECT id, status FROM shipments WHERE id = :id"), {"id": envio_id}).first()
    if not r: raise HTTPException(404, "Envio no encontrado")
    if r.status != "solicitado": raise HTTPException(400, f"Estado invalido: {r.status}")
    result = db.execute(
        text("UPDATE shipments SET status = 'driver_assigned', driver_id = :did WHERE id = :id AND status = 'solicitado'"),
        {"did": body.driver_id, "id": envio_id}
    )
    db.commit()
    if result.rowcount == 0:
        raise HTTPException(409, "Este envio ya fue tomado por otro conductor")

    # Notifier l'expediteur
    try:
        full = db.execute(text("SELECT sender_id FROM shipments WHERE id = :id"), {"id": envio_id}).first()
        driver = db.execute(text("SELECT full_name FROM driver_profiles WHERE user_id = :did"), {"did": body.driver_id}).first()
        name = driver.full_name if driver and driver.full_name else "Un conductor"
        send_push_to_user(
            user_id=str(full.sender_id),
            title="✅ Un conductor aceptó tu envío",
            body=f"{name} va a recoger tu paquete."
        )
    except Exception as e:
        print("Push accept_envio failed:", e)

    return {"envio_id": envio_id, "status": "driver_assigned"}


@router.post("/{envio_id}/pickup")
async def pickup_envio(envio_id: str, body: EnvioAction, db: Session = Depends(get_db)):
    r = db.execute(text("SELECT id, status FROM shipments WHERE id = :id"), {"id": envio_id}).first()
    if not r or r.status != "driver_assigned": raise HTTPException(400, "No se puede recoger")
    db.execute(text("UPDATE shipments SET status = 'in_transit' WHERE id = :id"), {"id": envio_id})
    db.commit()

    try:
        full = db.execute(text("SELECT sender_id FROM shipments WHERE id = :id"), {"id": envio_id}).first()
        send_push_to_user(
            user_id=str(full.sender_id),
            title="📦 Tu paquete fue recogido",
            body="El conductor está en camino con tu paquete."
        )
    except Exception as e:
        print("Push pickup_envio failed:", e)

    return {"envio_id": envio_id, "status": "in_transit"}


@router.post("/{envio_id}/deliver")
async def deliver_envio(envio_id: str, body: EnvioAction, db: Session = Depends(get_db)):
    r = db.execute(text("SELECT id, status, delivery_pin FROM shipments WHERE id = :id"), {"id": envio_id}).first()
    if not r or r.status != "in_transit": raise HTTPException(400, "No se puede entregar")
    if r.delivery_pin and str(body.pin) != str(r.delivery_pin):
        raise HTTPException(403, "PIN de entrega incorrecto")
    db.execute(text("UPDATE shipments SET status = 'delivered' WHERE id = :id"), {"id": envio_id})
    db.commit()

    try:
        full = db.execute(text("SELECT sender_id FROM shipments WHERE id = :id"), {"id": envio_id}).first()
        send_push_to_user(
            user_id=str(full.sender_id),
            title="✅ ¡Tu paquete fue entregado!",
            body="El destinatario recibió tu paquete."
        )
    except Exception as e:
        print("Push deliver_envio failed:", e)

    return {"envio_id": envio_id, "status": "delivered", "message": "Paquete entregado"}
