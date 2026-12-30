from fastapi import APIRouter, Depends, HTTPException, Header
from pydantic import BaseModel
from sqlalchemy.orm import Session
from sqlalchemy import text
from jose import jwt
from passlib.context import CryptContext
import os
from ..database import get_db

router = APIRouter()
SECRET_KEY = os.getenv("JWT_SECRET", "dev_only_fallback")
ALGORITHM = "HS256"
pwd_context = CryptContext(schemes=["bcrypt"], deprecated="auto")


class AdminLogin(BaseModel):
    email: str
    password: str


def require_admin(authorization: str = Header(None)):
    if not authorization or not authorization.startswith("Bearer "):
        raise HTTPException(401, "Token admin manquant")
    token = authorization.split(" ")[1]
    try:
        payload = jwt.decode(token, SECRET_KEY, algorithms=[ALGORITHM])
        if payload.get("role") != "admin":
            raise HTTPException(403, "Role admin requis")
    except HTTPException:
        raise
    except Exception:
        raise HTTPException(401, "Token invalide")
    return payload


@router.post("/login")
def admin_login(body: AdminLogin, db: Session = Depends(get_db)):
    user = db.execute(
        text("SELECT id, email, password_hash FROM users WHERE email = :e AND role = 'admin'"),
        {"e": body.email}
    ).first()
    if not user or not pwd_context.verify(body.password, user.password_hash):
        raise HTTPException(401, "Credenciales admin invalidas")
    from datetime import datetime, timedelta
    token = jwt.encode(
        {"sub": str(user.id), "role": "admin", "exp": datetime.utcnow() + timedelta(hours=12)},
        SECRET_KEY, algorithm=ALGORITHM
    )
    return {"token": token, "admin_id": str(user.id), "email": user.email}


@router.get("/kpis")
def get_kpis(_=Depends(require_admin), db: Session = Depends(get_db)):
    total = db.execute(text("SELECT COUNT(*) FROM rides")).scalar() or 0
    pagado = db.execute(text("SELECT COUNT(*) FROM rides WHERE status = 'pagado'")).scalar() or 0
    revenue = db.execute(text("SELECT COALESCE(SUM(estimated_fare), 0) FROM rides WHERE status = 'pagado'")).scalar() or 0
    revenue = float(revenue)
    avg_rating = db.execute(text("SELECT COALESCE(AVG(driver_rating), 0) FROM rides WHERE driver_rating IS NOT NULL")).scalar() or 0
    return {
        "total_rides": int(total),
        "pagado_rides": int(pagado),
        "revenue_gross": round(revenue, 2),
        "revenue_lolo": round(revenue * 0.15, 2),
        "revenue_drivers": round(revenue * 0.85, 2),
        "avg_rating": round(float(avg_rating), 2),
    }


@router.get("/drivers")
def get_drivers_stats(_=Depends(require_admin), db: Session = Depends(get_db)):
    sql = """
        SELECT
            u.id AS driver_id,
            u.email,
            u.phone,
            COALESCE(dp.full_name, u.email) AS full_name,
            COALESCE(dp.status, 'offline') AS status,
            dp.vehicle_model, dp.vehicle_plate, dp.vehicle_color,
            dp.license_number,
            COALESCE(dp.approval_status, 'approved') AS approval_status,
            dp.photo_url,
            COUNT(r.id) FILTER (WHERE r.status = 'pagado') AS viajes,
            COALESCE(SUM(r.estimated_fare) FILTER (WHERE r.status = 'pagado'), 0) AS bruto,
            COALESCE(AVG(r.driver_rating) FILTER (WHERE r.driver_rating IS NOT NULL), 0) AS nota
        FROM users u
        LEFT JOIN driver_profiles dp ON dp.user_id = u.id
        LEFT JOIN rides r ON r.driver_id = u.id
        WHERE u.role = 'driver'
        GROUP BY u.id, u.email, u.phone, dp.full_name, dp.status, dp.vehicle_model,
                 dp.vehicle_plate, dp.vehicle_color, dp.license_number,
                 dp.approval_status, dp.photo_url
        ORDER BY viajes DESC, u.email ASC
    """
    rows = db.execute(text(sql)).fetchall()
    return [
        {
            "driver_id": str(r.driver_id),
            "email": r.email,
            "phone": r.phone or "",
            "full_name": r.full_name,
            "status": r.status,
            "vehicle_model": r.vehicle_model or "",
            "vehicle_plate": r.vehicle_plate or "",
            "vehicle_color": r.vehicle_color or "",
            "license_number": r.license_number or "",
            "approval_status": r.approval_status,
            "photo_url": r.photo_url or "",
            "viajes": int(r.viajes or 0),
            "bruto": round(float(r.bruto or 0), 2),
            "ganancias_85": round(float(r.bruto or 0) * 0.85, 2),
            "nota": round(float(r.nota or 0), 2),
        }
        for r in rows
    ]


@router.get("/active-rides")
def get_active_rides(_=Depends(require_admin), db: Session = Depends(get_db)):
    sql = """
        SELECT
            r.id, r.status, r.payment_method, r.estimated_fare,
            r.created_at,
            u.email AS passenger_email,
            d.email AS driver_email
        FROM rides r
        LEFT JOIN users u ON u.id = r.passenger_id
        LEFT JOIN users d ON d.id = r.driver_id
        WHERE r.status NOT IN ('pagado', 'cancelado', 'finalizado')
        ORDER BY r.created_at DESC
        LIMIT 50
    """
    rows = db.execute(text(sql)).fetchall()
    return [
        {
            "ride_id": str(r.id),
            "status": r.status,
            "payment_method": r.payment_method or "N/A",
            "fare": round(float(r.estimated_fare or 0), 2),
            "created_at": r.created_at.isoformat() if r.created_at else None,
            "passenger_email": r.passenger_email or "N/A",
            "driver_email": r.driver_email or "—",
        }
        for r in rows
    ]


@router.get("/activity")
def get_activity(_=Depends(require_admin), db: Session = Depends(get_db)):
    sql = """
        SELECT
            DATE(created_at) AS jour,
            COUNT(*) AS courses,
            COALESCE(SUM(estimated_fare), 0) AS ca_brut,
            COUNT(*) FILTER (WHERE status = 'pagado') AS pagadas
        FROM rides
        WHERE created_at >= NOW() - INTERVAL '14 days'
        GROUP BY DATE(created_at)
        ORDER BY jour DESC
    """
    rows = db.execute(text(sql)).fetchall()
    return [
        {
            "jour": str(r.jour),
            "courses": int(r.courses or 0),
            "ca_brut": round(float(r.ca_brut or 0), 2),
            "pagadas": int(r.pagadas or 0),
        }
        for r in rows
    ]


@router.get("/alerts")
def get_alerts(_=Depends(require_admin), db: Session = Depends(get_db)):
    alerts = []

    # Chauffeurs offline depuis > 24h mais qui ont déjà travaillé
    offline = db.execute(text("""
        SELECT u.email FROM users u
        JOIN driver_profiles dp ON dp.user_id = u.id
        WHERE u.role = 'driver' AND dp.status = 'offline'
    """)).fetchall()
    if offline:
        alerts.append({
            "level": "info",
            "message": f"{len(offline)} chauffeur(s) hors ligne",
            "detail": [r.email for r in offline[:5]],
        })

    # Notes basses
    low = db.execute(text("""
        SELECT u.email, AVG(r.driver_rating) AS avg_note
        FROM rides r JOIN users u ON u.id = r.driver_id
        WHERE r.driver_rating IS NOT NULL
        GROUP BY u.email
        HAVING AVG(r.driver_rating) < 3
    """)).fetchall()
    for r in low:
        alerts.append({
            "level": "warning",
            "message": f"Note basse pour {r.email}",
            "detail": f"Moyenne: {round(float(r.avg_note), 1)}/5",
        })

    # Paiements en attente
    pending = db.execute(text("SELECT COUNT(*) FROM rides WHERE status = 'pendiente_pago'")).scalar() or 0
    if pending > 0:
        alerts.append({
            "level": "warning",
            "message": f"{pending} paiement(s) en attente",
            "detail": "Courses avec statut pendiente_pago",
        })

    return alerts


@router.post("/drivers/{driver_id}/suspend")
def suspend_driver(driver_id: str, _=Depends(require_admin), db: Session = Depends(get_db)):
    r = db.execute(
        text("UPDATE driver_profiles SET status = 'offline' WHERE user_id = :uid"),
        {"uid": driver_id}
    )
    db.commit()
    return {"ok": True, "message": "Chauffeur suspendu"}


@router.post("/drivers/{driver_id}/activate")
def activate_driver(driver_id: str, _=Depends(require_admin), db: Session = Depends(get_db)):
    r = db.execute(
        text("UPDATE driver_profiles SET status = 'available' WHERE user_id = :uid"),
        {"uid": driver_id}
    )
    db.commit()
    return {"ok": True, "message": "Chauffeur active"}

@router.get("/drivers/{driver_id}/rides")
def get_driver_rides(driver_id: str, _=Depends(require_admin), db: Session = Depends(get_db)):
    sql = """
        SELECT r.id, r.status, r.estimated_fare, r.driver_rating, r.created_at,
               u.email AS passenger_email
        FROM rides r
        LEFT JOIN users u ON u.id = r.passenger_id
        WHERE r.driver_id = :did
        ORDER BY r.created_at DESC
        LIMIT 100
    """
    rows = db.execute(text(sql), {"did": driver_id}).fetchall()
    return [
        {
            "ride_id": str(r.id),
            "status": r.status,
            "fare": round(float(r.estimated_fare or 0), 2),
            "rating": r.driver_rating,
            "created_at": r.created_at.isoformat() if r.created_at else None,
            "passenger_email": r.passenger_email or "N/A",
            "has_audio": bool(r.audio_base64),
            "audio_base64": r.audio_base64,
        }
        for r in rows
    ]


@router.post("/drivers/{driver_id}/approve")
def approve_driver(driver_id: str, _=Depends(require_admin), db: Session = Depends(get_db)):
    db.execute(
        text("UPDATE driver_profiles SET approval_status = 'approved' WHERE user_id = :uid"),
        {"uid": driver_id}
    )
    db.commit()
    return {"ok": True, "message": "Chauffeur approuve"}


@router.post("/drivers/{driver_id}/reject")
def reject_driver(driver_id: str, _=Depends(require_admin), db: Session = Depends(get_db)):
    db.execute(
        text("UPDATE driver_profiles SET approval_status = 'rejected' WHERE user_id = :uid"),
        {"uid": driver_id}
    )
    db.commit()
    return {"ok": True, "message": "Chauffeur rejete"}

@router.get("/services/bookings")
def admin_get_service_bookings(_=Depends(require_admin), db: Session = Depends(get_db)):
    sql = """
        SELECT b.id, b.status, b.location_type, b.surface_m2, b.cleaning_level,
               b.address, b.scheduled_at, b.estimated_price, b.recurring,
               u.email AS client_email,
               pp.full_name AS provider_name, pp.phone AS provider_phone, pp.rating AS provider_rating
        FROM service_bookings b
        LEFT JOIN users u ON u.id = b.client_id
        LEFT JOIN provider_profiles pp ON pp.user_id = b.provider_id
        ORDER BY b.created_at DESC
        LIMIT 50
    """
    rows = db.execute(text(sql)).fetchall()
    return [
        {
            "booking_id": str(r.id),
            "status": r.status,
            "location_type": r.location_type,
            "surface_m2": r.surface_m2,
            "cleaning_level": r.cleaning_level,
            "address": r.address,
            "scheduled_at": r.scheduled_at.isoformat() if r.scheduled_at else None,
            "estimated_price": float(r.estimated_price or 0),
            "recurring": r.recurring,
            "client_email": r.client_email or "N/A",
            "provider_name": r.provider_name or "—",
            "provider_phone": r.provider_phone or "",
            "provider_rating": float(r.provider_rating or 0),
        }
        for r in rows
    ]


@router.get("/providers")
def admin_get_providers(_=Depends(require_admin), db: Session = Depends(get_db)):
    sql = """
        SELECT u.id AS provider_id, u.email, pp.full_name, pp.phone, pp.status,
               pp.rating, pp.total_services, pp.is_verified, pp.zone, pp.hourly_rate
        FROM users u
        JOIN provider_profiles pp ON pp.user_id = u.id
        WHERE u.role = 'provider'
        ORDER BY pp.status DESC, pp.rating DESC
    """
    rows = db.execute(text(sql)).fetchall()
    return [
        {
            "provider_id": str(r.provider_id),
            "email": r.email,
            "full_name": r.full_name or r.email,
            "phone": r.phone or "",
            "status": r.status,
            "rating": float(r.rating or 0),
            "total_services": int(r.total_services or 0),
            "is_verified": bool(r.is_verified),
            "zone": r.zone or "",
            "hourly_rate": float(r.hourly_rate or 0),
        }
        for r in rows
    ]


@router.post("/services/bookings/{booking_id}/assign")
def admin_assign_provider(booking_id: str, provider_id: str, _=Depends(require_admin), db: Session = Depends(get_db)):
    r = db.execute(
        text("UPDATE service_bookings SET provider_id = :pid, status = 'provider_assigned' WHERE id = :bid AND status = 'solicitado'"),
        {"bid": booking_id, "pid": provider_id}
    )
    db.commit()
    if r.rowcount == 0:
        raise HTTPException(400, "No se pudo asignar (ya asignada o estado invalido)")
    return {"ok": True, "message": "Prestador asignado"}

@router.get("/sos")
def admin_get_sos(_=Depends(require_admin), db: Session = Depends(get_db)):
    sql = """
        SELECT s.id, s.ride_id, s.lat, s.lng, s.message, s.status, s.created_at,
               s.audio_base64,
               u.email AS passenger_email
        FROM sos_alerts s
        LEFT JOIN users u ON u.id = s.passenger_id
        ORDER BY s.created_at DESC
        LIMIT 50
    """
    rows = db.execute(text(sql)).fetchall()
    return [
        {
            "id": str(r.id),
            "ride_id": str(r.ride_id) if r.ride_id else None,
            "lat": r.lat, "lng": r.lng,
            "message": r.message,
            "status": r.status,
            "created_at": r.created_at.isoformat() if r.created_at else None,
            "passenger_email": r.passenger_email or "N/A",
        }
        for r in rows
    ]


@router.post("/sos/{sos_id}/resolve")
def admin_resolve_sos(sos_id: str, _=Depends(require_admin), db: Session = Depends(get_db)):
    db.execute(text("UPDATE sos_alerts SET status = 'resolved' WHERE id = :sid"), {"sid": sos_id})
    db.commit()
    return {"ok": True, "message": "Alerta marcada como resuelta"}

@router.get("/shipments")
def admin_get_shipments(_=Depends(require_admin), db: Session = Depends(get_db)):
    sql = """
        SELECT s.id, s.status, s.pickup_address, s.dropoff_address, s.package_desc,
               s.weight_kg, s.estimated_price, s.created_at,
               u.email AS sender_email,
               d.email AS driver_email
        FROM shipments s
        LEFT JOIN users u ON u.id = s.sender_id
        LEFT JOIN users d ON d.id = s.driver_id
        ORDER BY s.created_at DESC
        LIMIT 50
    """
    rows = db.execute(text(sql)).fetchall()
    return [
        {
            "envio_id": str(r.id),
            "status": r.status,
            "pickup_address": r.pickup_address,
            "dropoff_address": r.dropoff_address,
            "package_desc": r.package_desc,
            "weight_kg": float(r.weight_kg or 0),
            "estimated_price": float(r.estimated_price or 0),
            "created_at": r.created_at.isoformat() if r.created_at else None,
            "sender_email": r.sender_email or "N/A",
            "driver_email": r.driver_email or "—",
        }
        for r in rows
    ]

