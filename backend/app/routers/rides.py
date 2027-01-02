from typing import Optional
from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel
from sqlalchemy.orm import Session
from sqlalchemy import text
import requests
from ..database import get_db
from ..websocket_manager import manager
from ..push_helper import send_push_to_user, send_push_to_admins

router = APIRouter()
import os
CONEKTA_KEY = os.getenv("CONEKTA_KEY", "")
CONEKTA_URL = "https://api.conekta.io/orders"
TYPE_MAP = {"card":"card","oxxo":"barra_sucursal","spei":"bank_transfer"}
TRIP_MULTIPLIER = {"express": 1.0, "economico": 0.8}

class QuoteIn(BaseModel):
    origin: dict
    destination: dict

class RideIn(BaseModel):
    passenger_id: str
    origin: dict
    destination: dict
    trip_type: str = "express"
    is_shared: bool = False
    driver_gender_required: Optional[str] = None
    origin_address: Optional[str] = None
    destination_address: Optional[str] = None  # 'F' ou 'M' ou None

class PayIn(BaseModel):
    ride_id: str
    method: str = "card"

class RateIn(BaseModel):
    stars: int
    comment: str = ""

@router.post("/quote")
def get_quote(body: QuoteIn, db: Session = Depends(get_db)):
    url = f"https://router.project-osrm.org/route/v1/driving/{body.origin['lng']},{body.origin['lat']};{body.destination['lng']},{body.destination['lat']}?overview=false"
    r = requests.get(url, timeout=10)
    data = r.json()
    distance_km = data["routes"][0]["distance"] / 1000
    duration_min = data["routes"][0]["duration"] / 60
    base_fare = 15 + (distance_km * 8) + (duration_min * 2)
    return {"distance_km": round(distance_km,2), "duration_min": round(duration_min,1), "express_fare": round(base_fare,2), "economico_fare": round(base_fare*0.8,2)}

@router.post("/")
async def create_ride(body: RideIn, db: Session = Depends(get_db)):
    # Si c'est un trajet partage, chercher une course existante AVANT de supprimer
    if body.is_shared:
        sql_match = """
            SELECT id, origin, destination FROM rides
            WHERE is_shared = TRUE
              AND status IN ('solicitado', 'driver_proposed', 'conductor_asignado')
              AND ST_DWithin(origin, ST_SetSRID(ST_MakePoint(:olng, :olat), 4326)::geography, 1500)
              AND ST_DWithin(destination, ST_SetSRID(ST_MakePoint(:dlng, :dlat), 4326)::geography, 1500)
            ORDER BY created_at DESC
            LIMIT 1
        """
        match = db.execute(text(sql_match), {
            "olat": body.origin["lat"], "olng": body.origin["lng"],
            "dlat": body.destination["lat"], "dlng": body.destination["lng"],
        }).first()
        if match:
            # On rejoint la course existante : prix divise par 2
            db.execute(text("""
                UPDATE rides SET
                    shared_with_ride_id = :master,
                    estimated_fare = estimated_fare / 2
                WHERE id = :master
            """), {"master": str(match.id)})
            db.commit()
            return {
                "ride_id": str(match.id),
                "fare": 0.0,
                "trip_type": "compartido",
                "message": "Te uniste a un viaje compartido. Precio dividido por 2.",
                "shared_with": str(match.id)
            }
    url = f"https://router.project-osrm.org/route/v1/driving/{body.origin['lng']},{body.origin['lat']};{body.destination['lng']},{body.destination['lat']}?overview=false"
    r = requests.get(url, timeout=10)
    data = r.json()
    distance_km = data["routes"][0]["distance"] / 1000
    duration_min = data["routes"][0]["duration"] / 60
    base_fare = 15 + (distance_km * 8) + (duration_min * 2)
    final_fare = base_fare * TRIP_MULTIPLIER.get(body.trip_type, 1.0)
    import random
    ride_pin = f"{random.randint(1000, 9999)}"
    sql = """
        INSERT INTO rides (id, passenger_id, origin, destination, estimated_fare, trip_type, status, is_shared, ride_pin, driver_gender_required, origin_address, destination_address)
        VALUES (gen_random_uuid(), :pid, ST_SetSRID(ST_MakePoint(:olng, :olat), 4326)::geography, ST_SetSRID(ST_MakePoint(:dlng, :dlat), 4326)::geography, :fare, :ttype, 'solicitado', :shared, :pin, :gender_req, :oaddr, :daddr)
        RETURNING id
    """
    result = db.execute(text(sql), {"pid": body.passenger_id, "olat": body.origin["lat"], "olng": body.origin["lng"], "dlat": body.destination["lat"], "dlng": body.destination["lng"], "fare": final_fare, "ttype": body.trip_type, "shared": bool(body.is_shared), "pin": ride_pin, "gender_req": body.driver_gender_required, "oaddr": body.origin_address, "daddr": body.destination_address})
    db.commit()
    ride_id = result.fetchone()[0]
    await manager.notify_new_ride({"type":"new_ride","ride_id":str(ride_id),"origin":body.origin,"destination":body.destination,"fare":round(final_fare,2),"trip_type":body.trip_type})

    # Notifier les chauffeurs disponibles
    try:
        if body.driver_gender_required:
            drivers = db.execute(text("""
                SELECT u.id FROM users u
                JOIN driver_profiles dp ON dp.user_id = u.id
                WHERE u.role = 'driver'
                  AND dp.status = 'available'
                  AND (dp.approval_status = 'approved' OR dp.approval_status IS NULL)
                  AND dp.gender = :gender_req
            """), {"gender_req": body.driver_gender_required}).fetchall()
        else:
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
                title=f"🔔 Nueva solicitud: ${round(final_fare,2)} MXN",
                body=f"Viaje disponible ({body.trip_type}). Abre LOLO para aceptar."
            )
    except Exception as e:
        print("Push new_ride failed:", e)

    return {"ride_id": str(ride_id), "fare": round(final_fare,2), "trip_type": body.trip_type, "ride_pin": ride_pin}

@router.get("/pending")
def get_pending_rides(driver_id: str = None, db: Session = Depends(get_db)):
    # Si driver_id fourni, recuperer le genre du chauffeur
    driver_gender = None
    if driver_id:
        g = db.execute(text("SELECT gender FROM driver_profiles WHERE user_id = :uid"), {"uid": driver_id}).first()
        if g:
            driver_gender = g.gender

    if driver_gender:
        sql = """
            SELECT id, ST_X(origin::geometry) as o_lng, ST_Y(origin::geometry) as o_lat,
                   ST_X(destination::geometry) as d_lng, ST_Y(destination::geometry) as d_lat,
                   estimated_fare, trip_type, driver_gender_required,
                   origin_address, destination_address
            FROM rides WHERE status = 'solicitado'
              AND (driver_gender_required IS NULL OR driver_gender_required = :g)
            ORDER BY created_at DESC LIMIT 1
        """
        rides = db.execute(text(sql), {"g": driver_gender}).fetchall()
    else:
        sql = """
            SELECT id, ST_X(origin::geometry) as o_lng, ST_Y(origin::geometry) as o_lat,
                   ST_X(destination::geometry) as d_lng, ST_Y(destination::geometry) as d_lat,
                   estimated_fare, trip_type, driver_gender_required,
                   origin_address, destination_address
            FROM rides WHERE status = 'solicitado' ORDER BY created_at DESC LIMIT 1
        """
        rides = db.execute(text(sql)).fetchall()
    return [{"ride_id": str(r.id), "origin": {"lat": r.o_lat, "lng": r.o_lng}, "destination": {"lat": r.d_lat, "lng": r.d_lng}, "fare": float(r.estimated_fare), "trip_type": r.trip_type, "origin_address": r.origin_address, "destination_address": r.destination_address} for r in rides]

@router.get("/{ride_id}/state")
def get_ride_state(ride_id: str, db: Session = Depends(get_db)):
    sql = """
        SELECT r.id, r.status, r.driver_rating, r.driver_rating_comment, r.driver_id,
               dp.full_name, dp.vehicle_model, dp.vehicle_plate, dp.vehicle_color,
               dp.rating AS driver_avg_rating, u.phone AS driver_phone, dp.is_verified AS driver_is_verified
        FROM rides r
        LEFT JOIN driver_profiles dp ON dp.user_id = r.driver_id
        LEFT JOIN users u ON u.id = r.driver_id
        WHERE r.id = :rid
    """
    ride = db.execute(text(sql), {"rid": ride_id}).first()
    if not ride: raise HTTPException(404, "Viaje no encontrado")
    driver = None
    if ride.driver_id:
        driver = {
            "id": str(ride.driver_id),
            "full_name": ride.full_name or "Conductor LOLO",
            "vehicle_model": ride.vehicle_model or "",
            "vehicle_plate": ride.vehicle_plate or "",
            "vehicle_color": ride.vehicle_color or "",
            "rating": round(float(ride.driver_avg_rating or 0), 2),
            "phone": ride.driver_phone or "",
            "is_verified": bool(ride.driver_is_verified),
        }
    return {
        "ride_id": str(ride.id),
        "status": str(ride.status),
        "driver_rating": ride.driver_rating,
        "driver_rating_comment": ride.driver_rating_comment,
        "driver": driver,
    }

@router.post("/{ride_id}/rate")
async def rate_ride(ride_id: str, body: RateIn, db: Session = Depends(get_db)):
    if body.stars < 1 or body.stars > 5: raise HTTPException(400, "Calificacion invalida")
    ride = db.execute(text("SELECT id, status FROM rides WHERE id = :rid"), {"rid": ride_id}).first()
    if not ride: raise HTTPException(404, "Viaje no encontrado")
    db.execute(text("UPDATE rides SET driver_rating = :s, driver_rating_comment = :c WHERE id = :rid"), {"s": body.stars, "c": body.comment, "rid": ride_id})
    db.commit()
    await manager.broadcast_status(ride_id, {"type":"rated","stars":body.stars,"comment":body.comment,"message":f"Calificacion recibida: {body.stars} estrellas"})
    return {"ride_id": ride_id, "status": "calificado", "stars": body.stars, "message": "Gracias por calificar al conductor"}

@router.post("/{ride_id}/accept-driver")
async def passenger_accept_driver(ride_id: str, db: Session = Depends(get_db)):
    ride = db.execute(text("SELECT id, status, driver_id FROM rides WHERE id = :rid"), {"rid": ride_id}).first()
    if not ride: raise HTTPException(404, "Viaje no encontrado")
    if str(ride.status) != "driver_proposed":
        raise HTTPException(400, f"No hay conductor propuesto. Estado: {ride.status}")
    db.execute(text("UPDATE rides SET status = 'conductor_asignado' WHERE id = :rid"), {"rid": ride_id})
    db.commit()
    await manager.broadcast_status(ride_id, {"type":"status","status":"conductor_asignado","message":"Pasajero acepto al conductor"})

    # Notifier le chauffeur
    if ride.driver_id:
        try:
            send_push_to_user(
                user_id=str(ride.driver_id),
                title="✅ ¡El pasajero te aceptó!",
                body="Abre LOLO para iniciar el viaje."
            )
        except Exception as e:
            print("Push accept_driver failed:", e)

    return {"ride_id": ride_id, "status": "conductor_asignado", "message": "Conductor aceptado"}


@router.post("/{ride_id}/reject-driver")
async def passenger_reject_driver(ride_id: str, db: Session = Depends(get_db)):
    ride = db.execute(text("SELECT id, status FROM rides WHERE id = :rid"), {"rid": ride_id}).first()
    if not ride: raise HTTPException(404, "Viaje no encontrado")
    if str(ride.status) != "driver_proposed":
        raise HTTPException(400, f"No hay conductor propuesto. Estado: {ride.status}")
    db.execute(text("UPDATE rides SET status = 'solicitado', driver_id = NULL WHERE id = :rid"), {"rid": ride_id})
    db.commit()
    await manager.broadcast_status(ride_id, {"type":"status","status":"solicitado","message":"Pasajero rechazo al conductor. Buscando otro."})
    return {"ride_id": ride_id, "status": "solicitado", "message": "Conductor rechazado. Buscando otro."}


class SOSIn(BaseModel):
    lat: Optional[float] = 0.0
    lng: Optional[float] = 0.0
    message: str = ""
    audio_base64: Optional[str] = None


@router.post("/{ride_id}/sos")
async def trigger_sos(ride_id: str, body: SOSIn, db: Session = Depends(get_db)):
    ride = db.execute(text("SELECT id, passenger_id, driver_id FROM rides WHERE id = :rid"), {"rid": ride_id}).first()
    if not ride:
        raise HTTPException(404, "Viaje no encontrado")
    db.execute(text("""
        INSERT INTO sos_alerts (ride_id, passenger_id, lat, lng, message, audio_base64)
        VALUES (:rid, :pid, :lat, :lng, :msg, :audio)
    """), {
        "rid": ride_id, "pid": str(ride.passenger_id),
        "lat": body.lat, "lng": body.lng,
        "msg": body.message or "SOS - Necesito ayuda",
        "audio": body.audio_base64
    })
    db.commit()
    await manager.broadcast_status(ride_id, {
        "type": "sos", "message": "🆘 ALERTA SOS ACTIVADA",
        "lat": body.lat, "lng": body.lng
    })

    # Notifier les admins
    try:
        send_push_to_admins(
            title="🆘 ALERTA SOS",
            body=f"Viaje {ride_id[:8]}... - {body.message or 'SOS'}"
        )
    except Exception as e:
        print("Push SOS admin failed:", e)

    return {"ok": True, "message": "Alerta SOS enviada. La central LOLO fue notificada."}


@router.get("/{ride_id}/track")
def track_ride(ride_id: str, db: Session = Depends(get_db)):
    """Endpoint public pour le partage live (sans authentification)."""
    sql = """
        SELECT r.id, r.status, r.driver_id,
               ST_Y(r.origin::geometry) AS o_lat, ST_X(r.origin::geometry) AS o_lng,
               ST_Y(r.destination::geometry) AS d_lat, ST_X(r.destination::geometry) AS d_lng,
               dp.full_name AS driver_name, dp.vehicle_model, dp.vehicle_plate, dp.vehicle_color,
               dp.current_location
        FROM rides r
        LEFT JOIN driver_profiles dp ON dp.user_id = r.driver_id
        WHERE r.id = :rid
    """
    row = db.execute(text(sql), {"rid": ride_id}).first()
    if not row:
        raise HTTPException(404, "Viaje no encontrado")
    driver_loc = None
    if row.current_location:
        loc = db.execute(text("SELECT ST_Y(:loc::geometry) AS lat, ST_X(:loc::geometry) AS lng"), {"loc": str(row.current_location)}).first()
        if loc:
            driver_loc = {"lat": float(loc.lat), "lng": float(loc.lng)}
    return {
        "ride_id": str(row.id),
        "status": row.status,
        "origin": {"lat": float(row.o_lat), "lng": float(row.o_lng)},
        "destination": {"lat": float(row.d_lat), "lng": float(row.d_lng)},
        "driver": {
            "name": row.driver_name or "Conductor LOLO",
            "vehicle": f"{row.vehicle_model or ''} {row.vehicle_color or ''}".strip(),
            "plate": row.vehicle_plate or ""
        } if row.driver_id else None,
        "driver_location": driver_loc
    }

@router.post("/route")
def get_route(body: QuoteIn, db: Session = Depends(get_db)):
    """Retourne les coordonnees du trajet entre origin et destination (via OSRM)."""
    url = f"https://router.project-osrm.org/route/v1/driving/{body.origin['lng']},{body.origin['lat']};{body.destination['lng']},{body.destination['lat']}?overview=full&geometries=geojson"
    try:
        r = requests.get(url, timeout=10)
        data = r.json()
        if "routes" in data and data["routes"]:
            coords = data["routes"][0]["geometry"]["coordinates"]
            return {"coords": coords}
    except Exception as e:
        print("Route error:", e)
    return {"coords": []}

