from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel
from sqlalchemy.orm import Session
from sqlalchemy import text
from ..database import get_db
from ..websocket_manager import manager
from ..push_helper import send_push_to_user

router = APIRouter()

class DriverAction(BaseModel):
    driver_id: str
    pin: str = None

async def _push(ride_id: str, status: str, msg: str):
    await manager.broadcast_status(ride_id, {"type":"status","status":status,"message":msg})

@router.post("/{ride_id}/accept")
async def accept_ride(ride_id: str, body: DriverAction, db: Session = Depends(get_db)):
    ride = db.execute(text("SELECT id, status FROM rides WHERE id = :rid"), {"rid": ride_id}).first()
    if not ride: raise HTTPException(404, "Viaje no encontrado")
    if str(ride.status) != "solicitado":
        raise HTTPException(400, f"No se puede aceptar. Estado: {ride.status}")

    # UPDATE ATOMIQUE : ne s'applique que si la course est encore disponible
    result = db.execute(
        text("""
            UPDATE rides
            SET status = 'driver_proposed', driver_id = :did
            WHERE id = :rid
              AND status = 'solicitado'
        """),
        {"rid": ride_id, "did": body.driver_id}
    )
    db.commit()

    if result.rowcount == 0:
        # Un autre chauffeur a accepté entre-temps
        raise HTTPException(409, "Este viaje ya fue aceptado por otro conductor")

    manager.ride_accepted(ride_id)
    await _push(ride_id, "driver_proposed", "Conductor propuesto")

    # Notifier le passager qu'un chauffeur propose sa course
    try:
        ride_full = db.execute(text("SELECT passenger_id, driver_id FROM rides WHERE id = :rid"), {"rid": ride_id}).first()
        driver_info = db.execute(text("SELECT full_name, vehicle_model FROM driver_profiles WHERE user_id = :did"), {"did": body.driver_id}).first()
        driver_name = driver_info.full_name if driver_info and driver_info.full_name else "Un conductor"
        vehicle = driver_info.vehicle_model if driver_info and driver_info.vehicle_model else ""
        send_push_to_user(
            user_id=str(ride_full.passenger_id),
            title="🚗 Un conductor quiere tu viaje",
            body=f"{driver_name} ({vehicle}) quiere llevarte. Abre LOLO para aceptar."
        )
    except Exception as e:
        print("Push accept_ride failed:", e)

    return {"ride_id": ride_id, "status": "driver_proposed", "message": "Conductor propuesto. Esperando confirmacion del pasajero."}

@router.post("/{ride_id}/en_route")
async def driver_en_route(ride_id: str, body: DriverAction, db: Session = Depends(get_db)):
    ride = db.execute(text("SELECT id, status FROM rides WHERE id = :rid"), {"rid": ride_id}).first()
    if not ride: raise HTTPException(404, "Viaje no encontrado")
    if str(ride.status) not in ("conductor_asignado", "driver_proposed"): raise HTTPException(400, f"No se puede ir en camino. Estado: {ride.status}")
    db.execute(text("UPDATE rides SET status = 'en_camino' WHERE id = :rid"), {"rid": ride_id})
    db.commit()
    await _push(ride_id, "en_camino", "Conductor en camino")
    return {"ride_id": ride_id, "status": "en_camino", "message": "Conductor en camino al pasajero."}

@router.post("/{ride_id}/arrived")
async def driver_arrived(ride_id: str, body: DriverAction, db: Session = Depends(get_db)):
    ride = db.execute(text("SELECT id, status FROM rides WHERE id = :rid"), {"rid": ride_id}).first()
    if not ride: raise HTTPException(404, "Viaje no encontrado")
    if str(ride.status) != "en_camino": raise HTTPException(400, f"No se puede llegar. Estado: {ride.status}")
    db.execute(text("UPDATE rides SET status = 'llegado' WHERE id = :rid"), {"rid": ride_id})
    db.commit()
    await _push(ride_id, "llegado", "Conductor llego")

    # Notifier le passager que le chauffeur est arrive
    try:
        ride_full = db.execute(text("SELECT passenger_id FROM rides WHERE id = :rid"), {"rid": ride_id}).first()
        send_push_to_user(
            user_id=str(ride_full.passenger_id),
            title="📍 ¡Tu conductor llegó!",
            body="Sal a su encuentro. Tu código PIN es necesario para subir."
        )
    except Exception as e:
        print("Push arrived failed:", e)

    return {"ride_id": ride_id, "status": "llegado", "message": "Conductor llego al pasajero."}

@router.post("/{ride_id}/board")
async def board_passenger(ride_id: str, body: DriverAction, db: Session = Depends(get_db)):
    ride = db.execute(text("SELECT id, status, ride_pin FROM rides WHERE id = :rid"), {"rid": ride_id}).first()
    if not ride: raise HTTPException(404, "Viaje no encontrado")
    if str(ride.status) != "llegado": raise HTTPException(400, f"No se puede confirmar abordaje. Estado: {ride.status}")
    # Verification du PIN si present
    if ride.ride_pin:
        if not body.pin:
            raise HTTPException(400, "Codigo PIN requerido. Pide al pasajero su codigo de 4 digitos.")
        if str(body.pin) != str(ride.ride_pin):
            raise HTTPException(403, "Codigo PIN incorrecto. Verifica con el pasajero.")
    db.execute(text("UPDATE rides SET status = 'pasajero_abordo' WHERE id = :rid"), {"rid": ride_id})
    db.commit()
    await _push(ride_id, "pasajero_abordo", "Pasajero a bordo confirmado")
    return {"ride_id": ride_id, "status": "pasajero_abordo", "message": "Pasajero a bordo confirmado. Puedes iniciar el viaje."}

@router.post("/{ride_id}/start_trip")
async def start_trip(ride_id: str, body: DriverAction, db: Session = Depends(get_db)):
    ride = db.execute(text("SELECT id, status FROM rides WHERE id = :rid"), {"rid": ride_id}).first()
    if not ride: raise HTTPException(404, "Viaje no encontrado")
    if str(ride.status) != "pasajero_abordo": raise HTTPException(400, f"No se puede iniciar. Estado: {ride.status}. Confirma primero que el pasajero subio.")
    db.execute(text("UPDATE rides SET status = 'viaje_iniciado' WHERE id = :rid"), {"rid": ride_id})
    db.commit()
    await _push(ride_id, "viaje_iniciado", "Viaje iniciado")
    return {"ride_id": ride_id, "status": "viaje_iniciado", "message": "Viaje iniciado. Hacia el destino."}

@router.post("/{ride_id}/finish_trip")
async def finish_trip(ride_id: str, body: DriverAction, db: Session = Depends(get_db)):
    ride = db.execute(text("SELECT id, status FROM rides WHERE id = :rid"), {"rid": ride_id}).first()
    if not ride: raise HTTPException(404, "Viaje no encontrado")
    if str(ride.status) != "viaje_iniciado": raise HTTPException(400, f"No se puede finalizar. Estado: {ride.status}")
    db.execute(text("UPDATE rides SET status = 'finalizado' WHERE id = :rid"), {"rid": ride_id})
    db.commit()
    await _push(ride_id, "finalizado", "Viaje finalizado")

    try:
        ride_full = db.execute(text("SELECT passenger_id FROM rides WHERE id = :rid"), {"rid": ride_id}).first()
        send_push_to_user(
            user_id=str(ride_full.passenger_id),
            title="🎉 Viaje terminado",
            body="Paga y califica a tu conductor en LOLO."
        )
    except Exception as e:
        print("Push finish failed:", e)

    return {"ride_id": ride_id, "status": "finalizado", "message": "Viaje finalizado. Esperando pago."}

@router.post("/{ride_id}/confirm_payment")
async def confirm_payment(ride_id: str, body: DriverAction, db: Session = Depends(get_db)):
    ride = db.execute(text("SELECT id, status, estimated_fare FROM rides WHERE id = :rid"), {"rid": ride_id}).first()
    if not ride: raise HTTPException(404, "Viaje no encontrado")
    if str(ride.status) != "finalizado": raise HTTPException(400, f"No se puede confirmar pago. Estado: {ride.status}")
    db.execute(text("UPDATE rides SET status = 'pagado' WHERE id = :rid"), {"rid": ride_id})
    db.commit()
    await _push(ride_id, "pagado", "Pago confirmado")
    return {"ride_id": ride_id, "status": "pagado", "amount": float(ride.estimated_fare), "message": "Pago confirmado. Sesion cerrada."}
