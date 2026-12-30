from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel
from sqlalchemy.orm import Session
from sqlalchemy import text, func
from ..database import get_db

router = APIRouter()

@router.get("/history/{user_id}")
def history(user_id: str, limit: int = 20, db: Session = Depends(get_db)):
    rows = db.execute(text("""
        SELECT r.id, r.status, r.estimated_fare, r.distance_km, r.duration_min,
               r.payment_method, r.created_at, r.driver_id, r.passenger_id,
               COALESCE(dp.full_name, 'Conductor') as driver_name,
               dp.vehicle_plate,
               COALESCE(u.email, 'Pasajero') as passenger_name,
               rt.stars, rt.comment
        FROM rides r
        LEFT JOIN driver_profiles dp ON r.driver_id = dp.user_id
        LEFT JOIN users u ON r.passenger_id = u.id
        LEFT JOIN ratings rt ON rt.ride_id = r.id
        WHERE r.passenger_id = :uid OR r.driver_id = :uid
        ORDER BY r.created_at DESC
        LIMIT :lim
    """), {"uid": user_id, "lim": limit}).fetchall()
    return {"user_id": user_id, "rides": [
        {"ride_id": str(r.id), "status": r.status, "fare": float(r.estimated_fare or 0),
         "distance_km": float(r.distance_km or 0), "duration_min": float(r.duration_min or 0),
         "payment_method": r.payment_method, "created_at": r.created_at.isoformat() if r.created_at else None,
         "driver_id": str(r.driver_id) if r.driver_id else None,
         "passenger_id": str(r.passenger_id) if r.passenger_id else None,
         "driver_name": r.driver_name, "vehicle_plate": r.vehicle_plate,
         "passenger_name": r.passenger_name,
         "stars": r.stars, "comment": r.comment}
        for r in rows
    ]}

@router.get("/driver-stats/{driver_id}")
def driver_stats(driver_id: str, db: Session = Depends(get_db)):
    me = db.execute(text("SELECT COALESCE(full_name, 'Conductor') as name FROM driver_profiles WHERE user_id = :did"), {"did": driver_id}).first()
    stats = db.execute(text("""
        SELECT COUNT(*) FILTER (WHERE status = 'pagado') as completed,
               COALESCE(SUM(estimated_fare) FILTER (WHERE status = 'pagado'), 0) as earnings,
               COALESCE(AVG(rt.stars), 0) as avg_rating
        FROM rides r LEFT JOIN ratings rt ON rt.ride_id = r.id
        WHERE r.driver_id = :did
    """), {"did": driver_id}).first()
    return {"driver_id": driver_id, "driver_name": me.name if me else "Conductor",
            "completed_rides": int(stats.completed or 0),
            "total_earnings": round(float(stats.earnings or 0), 2),
            "average_rating": round(float(stats.avg_rating or 0), 2), "currency": "MXN"}

@router.get("/unread/{user_id}")
def unread(user_id: str, db: Session = Depends(get_db)):
    rows = db.execute(text("""
        SELECT id, title, body, created_at FROM notifications
        WHERE user_id = :uid AND NOT read ORDER BY created_at DESC LIMIT 10
    """), {"uid": user_id}).fetchall()
    return {"user_id": user_id, "count": len(rows), "notifications": [
        {"id": str(n.id), "title": n.title, "body": n.body, "created_at": n.created_at.isoformat() if n.created_at else None}
        for n in rows
    ]}

@router.post("/mark-read/{user_id}")
def mark_read(user_id: str, db: Session = Depends(get_db)):
    db.execute(text("UPDATE notifications SET read = TRUE WHERE user_id = :uid AND NOT read"), {"uid": user_id})
    db.commit()
    return {"ok": True}
