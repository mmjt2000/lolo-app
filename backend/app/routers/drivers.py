from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel
from sqlalchemy.orm import Session
from sqlalchemy import text, func
from ..database import get_db
from .auth import create_access_token, pwd_context

import os
SECRET_KEY = os.getenv("JWT_SECRET", "dev_only_fallback")
ALGORITHM = "HS256"

router = APIRouter()

class DriverLogin(BaseModel):
    email: str
    password: str

class DriverLocation(BaseModel):
    ride_id: str
    lat: float
    lng: float

@router.post("/login")
def login(body: DriverLogin, db: Session = Depends(get_db)):
    driver = db.execute(
        text("""
            SELECT id, email, password_hash
            FROM users
            WHERE email = :email AND role = 'driver'
        """),
        {"email": body.email}
    ).first()

    if not driver or not pwd_context.verify(
        body.password, driver.password_hash
    ):
        raise HTTPException(
            status_code=401,
            detail="Credenciales invalidas"
        )

    token = create_access_token({
        "sub": str(driver.id),
        "role": "driver"
    })

    return {
        "driver_id": str(driver.id),
        "token": token,
        "message": "Inicio de sesion exitoso"
    }

@router.get("/stats")
def get_stats(driver_id: str, db: Session = Depends(get_db)):
    stats = db.execute(text("""
        SELECT 
            COUNT(*) as total_rides,
            AVG(driver_rating) as avg_rating,
            SUM(estimated_fare) * 0.85 as total_earnings
        FROM rides 
        WHERE status = 'pagado' AND driver_id = :did
    """), {"did": driver_id}).first()
    return {
        "total_rides": stats.total_rides or 0,
        "avg_rating": round(float(stats.avg_rating or 0), 1),
        "total_earnings": round(float(stats.total_earnings or 0), 2)
    }

@router.post("/location")
async def update_location(body: DriverLocation, db: Session = Depends(get_db)):
    from ..websocket_manager import manager
    await manager.broadcast_location(body.ride_id, {"type": "location", "lat": body.lat, "lng": body.lng}, "driver")
    return {"status": "ok"}


class DriverStatusUpdate(BaseModel):
    status: str  # 'available' ou 'offline'

@router.post("/{driver_id}/status")
def update_driver_status(driver_id: str, body: DriverStatusUpdate, db: Session = Depends(get_db)):
    if body.status not in ("available", "offline"):
        raise HTTPException(status_code=400, detail="Statut invalide")
    result = db.execute(
        text("UPDATE driver_profiles SET status = :st WHERE user_id = :uid"),
        {"st": body.status, "uid": driver_id}
    )
    db.commit()
    if result.rowcount == 0:
        raise HTTPException(status_code=404, detail="Profil chauffeur introuvable")
    return {"status": body.status, "message": "Statut mis a jour"}

@router.get("/demand-heatmap")
def get_demand_heatmap(db: Session = Depends(get_db)):
    """Retourne les zones de forte demande des 2 dernieres heures."""
    sql = """
        SELECT
            ROUND(ST_Y(origin::geometry)::numeric, 3) AS lat_bucket,
            ROUND(ST_X(origin::geometry)::numeric, 3) AS lng_bucket,
            COUNT(*) AS demand_count,
            AVG(estimated_fare) AS avg_fare,
            MAX(created_at) AS last_demand
        FROM rides
        WHERE created_at > NOW() - INTERVAL '2 hours'
          AND status IN ('solicitado', 'driver_proposed', 'conductor_asignado')
        GROUP BY lat_bucket, lng_bucket
        HAVING COUNT(*) >= 1
        ORDER BY demand_count DESC
        LIMIT 50
    """
    rows = db.execute(text(sql)).fetchall()
    zones = []
    for r in rows:
        count = int(r.demand_count)
        level = "high" if count >= 3 else ("medium" if count >= 2 else "low")
        zones.append({
            "lat": float(r.lat_bucket),
            "lng": float(r.lng_bucket),
            "count": count,
            "avg_fare": round(float(r.avg_fare or 0), 2),
            "level": level,
        })
    return {
        "zones": zones,
        "total_active_demand": sum(z["count"] for z in zones),
        "generated_at": __import__("datetime").datetime.utcnow().isoformat(),
    }

