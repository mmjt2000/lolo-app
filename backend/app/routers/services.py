from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel
from sqlalchemy.orm import Session
from sqlalchemy import text
from ..database import get_db

router = APIRouter()

class ServiceQuoteIn(BaseModel):
    location_type: str   # maison, appartement, bureau
    surface_m2: int
    cleaning_level: str  # standard, approfondi, post-demenagement

class BookingIn(BaseModel):
    client_id: str
    location_type: str
    surface_m2: int
    cleaning_level: str
    address: str
    scheduled_at: str
    recurring: str = "one_shot"

class ProviderLoginIn(BaseModel):
    email: str
    password: str

class ProviderStatusIn(BaseModel):
    status: str  # available, offline

class BookingActionIn(BaseModel):
    provider_id: str


@router.post("/quote")
def service_quote(body: ServiceQuoteIn):
    # Tarif de base : 90 MXN/h + supplement selon niveau
    base_per_m2 = {
        "standard": 4.0,
        "approfondi": 6.5,
        "post-demenagement": 8.0,
    }.get(body.cleaning_level, 4.0)
    min_charge = 200.0
    estimated = max(min_charge, body.surface_m2 * base_per_m2)
    return {
        "estimated_price": round(estimated, 2),
        "currency": "MXN",
        "location_type": body.location_type,
        "surface_m2": body.surface_m2,
        "cleaning_level": body.cleaning_level,
    }


@router.post("/bookings")
async def create_booking(body: BookingIn, db: Session = Depends(get_db)):
    quote = service_quote(ServiceQuoteIn(
        location_type=body.location_type,
        surface_m2=body.surface_m2,
        cleaning_level=body.cleaning_level
    ))
    result = db.execute(text("""
        INSERT INTO service_bookings (client_id, location_type, surface_m2, cleaning_level, address, scheduled_at, recurring, estimated_price, status)
        VALUES (:cid, :lt, :surf, :lvl, :addr, :sched, :rec, :price, 'solicitado')
        RETURNING id
    """), {
        "cid": body.client_id,
        "lt": body.location_type,
        "surf": body.surface_m2,
        "lvl": body.cleaning_level,
        "addr": body.address,
        "sched": body.scheduled_at,
        "rec": body.recurring,
        "price": quote["estimated_price"],
    })
    db.commit()
    booking_id = str(result.fetchone()[0])
    return {
        "booking_id": booking_id,
        "estimated_price": quote["estimated_price"],
        "status": "solicitado",
        "message": "Reserva creada. Buscando prestador...",
    }


@router.get("/bookings/pending")
def get_pending_bookings(provider_id: str = None, db: Session = Depends(get_db)):
    if provider_id:
        sql = """
            SELECT id, location_type, surface_m2, cleaning_level, address, scheduled_at,
                   estimated_price, recurring
            FROM service_bookings
            WHERE status = 'provider_assigned' AND provider_id = :pid
            ORDER BY created_at DESC
            LIMIT 10
        """
        rows = db.execute(text(sql), {"pid": provider_id}).fetchall()
    else:
        sql = """
            SELECT id, location_type, surface_m2, cleaning_level, address, scheduled_at,
                   estimated_price, recurring
            FROM service_bookings
            WHERE status = 'solicitado'
            ORDER BY created_at DESC
            LIMIT 10
        """
        rows = db.execute(text(sql)).fetchall()
    return [
        {
            "booking_id": str(r.id),
            "location_type": r.location_type,
            "surface_m2": r.surface_m2,
            "cleaning_level": r.cleaning_level,
            "address": r.address,
            "scheduled_at": r.scheduled_at.isoformat() if r.scheduled_at else None,
            "estimated_price": float(r.estimated_price or 0),
            "recurring": r.recurring,
        }
        for r in rows
    ]

@router.get("/bookings/{booking_id}/state")
def get_booking_state(booking_id: str, db: Session = Depends(get_db)):
    row = db.execute(text("""
        SELECT b.id, b.status, b.estimated_price, b.provider_id,
               pp.full_name AS provider_name, pp.phone AS provider_phone,
               pp.rating AS provider_rating, pp.is_verified AS provider_verified
        FROM service_bookings b
        LEFT JOIN provider_profiles pp ON pp.user_id = b.provider_id
        WHERE b.id = :bid
    """), {"bid": booking_id}).first()
    if not row:
        raise HTTPException(404, "Reserva no encontrada")
    return {
        "booking_id": str(row.id),
        "status": row.status,
        "estimated_price": float(row.estimated_price or 0),
        "provider": {
            "id": str(row.provider_id),
            "full_name": row.provider_name or "Prestador LOLO",
            "phone": row.provider_phone or "",
            "rating": round(float(row.provider_rating or 0), 2),
            "is_verified": bool(row.provider_verified),
        } if row.provider_id else None,
    }


@router.post("/bookings/{booking_id}/accept")
def provider_accept_booking(booking_id: str, body: BookingActionIn, db: Session = Depends(get_db)):
    row = db.execute(text("SELECT id, status, provider_id FROM service_bookings WHERE id = :bid"), {"bid": booking_id}).first()
    if not row:
        raise HTTPException(404, "Reserva no encontrada")
    if row.status != "provider_assigned":
        raise HTTPException(400, f"No se puede aceptar. Estado: {row.status}")
    if str(row.provider_id) != str(body.provider_id):
        raise HTTPException(403, "Esta reserva no te fue asignada")
    db.execute(text("UPDATE service_bookings SET status = 'confirmed' WHERE id = :bid"), {"bid": booking_id})
    db.commit()
    return {"booking_id": booking_id, "status": "confirmed", "message": "Reserva aceptada por el prestador"}


@router.post("/bookings/{booking_id}/accept-client")
def client_accept_provider(booking_id: str, db: Session = Depends(get_db)):
    row = db.execute(text("SELECT id, status FROM service_bookings WHERE id = :bid"), {"bid": booking_id}).first()
    if not row:
        raise HTTPException(404, "Reserva no encontrada")
    if row.status != "provider_proposed":
        raise HTTPException(400, f"No hay prestador propuesto. Estado: {row.status}")
    db.execute(text("UPDATE service_bookings SET status = 'confirmed' WHERE id = :bid"), {"bid": booking_id})
    db.commit()
    return {"booking_id": booking_id, "status": "confirmed", "message": "Prestador aceptado por el cliente"}


@router.post("/bookings/{booking_id}/reject-client")
def client_reject_provider(booking_id: str, db: Session = Depends(get_db)):
    row = db.execute(text("SELECT id, status FROM service_bookings WHERE id = :bid"), {"bid": booking_id}).first()
    if not row:
        raise HTTPException(404, "Reserva no encontrada")
    if row.status != "provider_proposed":
        raise HTTPException(400, f"No hay prestador propuesto. Estado: {row.status}")
    db.execute(text("UPDATE service_bookings SET status = 'solicitado', provider_id = NULL WHERE id = :bid"), {"bid": booking_id})
    db.commit()
    return {"booking_id": booking_id, "status": "solicitado", "message": "Prestador rechazado. Buscando otro."}


@router.post("/bookings/{booking_id}/start")
def provider_start_booking(booking_id: str, db: Session = Depends(get_db)):
    row = db.execute(text("SELECT id, status FROM service_bookings WHERE id = :bid"), {"bid": booking_id}).first()
    if not row:
        raise HTTPException(404, "Reserva no encontrada")
    if row.status != "confirmed":
        raise HTTPException(400, f"No se puede iniciar. Estado: {row.status}")
    db.execute(text("UPDATE service_bookings SET status = 'in_progress' WHERE id = :bid"), {"bid": booking_id})
    db.commit()
    return {"booking_id": booking_id, "status": "in_progress", "message": "Servicio iniciado"}


@router.post("/bookings/{booking_id}/finish")
def provider_finish_booking(booking_id: str, db: Session = Depends(get_db)):
    row = db.execute(text("SELECT id, status FROM service_bookings WHERE id = :bid"), {"bid": booking_id}).first()
    if not row:
        raise HTTPException(404, "Reserva no encontrada")
    if row.status != "in_progress":
        raise HTTPException(400, f"No se puede finalizar. Estado: {row.status}")
    db.execute(text("UPDATE service_bookings SET status = 'finalizado' WHERE id = :bid"), {"bid": booking_id})
    db.commit()
    return {"booking_id": booking_id, "status": "finalizado", "message": "Servicio finalizado"}

class BookingPaymentIn(BaseModel):
    method: str = "efectivo"

class BookingRatingIn(BaseModel):
    stars: int
    comment: str = ""


@router.post("/bookings/{booking_id}/pay")
def pay_booking(booking_id: str, body: BookingPaymentIn, db: Session = Depends(get_db)):
    row = db.execute(text("SELECT id, status, estimated_price FROM service_bookings WHERE id = :bid"), {"bid": booking_id}).first()
    if not row:
        raise HTTPException(404, "Reserva no encontrada")
    if row.status == "pagado":
        raise HTTPException(400, "Ya pagado")
    if row.status != "finalizado":
        raise HTTPException(400, f"El servicio debe finalizar antes de pagar. Estado: {row.status}")
    db.execute(text("UPDATE service_bookings SET status = 'pagado' WHERE id = :bid"), {"bid": booking_id})
    db.commit()
    return {
        "booking_id": booking_id,
        "status": "pagado",
        "amount": float(row.estimated_price or 0),
        "method": body.method,
        "message": "Pago confirmado",
    }


@router.post("/bookings/{booking_id}/rate")
def rate_booking(booking_id: str, body: BookingRatingIn, db: Session = Depends(get_db)):
    if body.stars < 1 or body.stars > 5:
        raise HTTPException(400, "Calificacion invalida")
    row = db.execute(text("SELECT id, status, provider_id FROM service_bookings WHERE id = :bid"), {"bid": booking_id}).first()
    if not row:
        raise HTTPException(404, "Reserva no encontrada")
    if str(row.status) != "pagado":
        raise HTTPException(400, "El servicio debe estar pagado para calificar")
    db.execute(text("UPDATE service_bookings SET provider_rating = :s, provider_rating_comment = :c WHERE id = :bid"), {
        "s": body.stars, "c": body.comment, "bid": booking_id
    })
    if row.provider_id:
        db.execute(text("""
            UPDATE provider_profiles
            SET rating = COALESCE((
                SELECT AVG(provider_rating) FROM service_bookings
                WHERE provider_id = :pid AND provider_rating IS NOT NULL
            ), 0),
            total_services = (
                SELECT COUNT(*) FROM service_bookings
                WHERE provider_id = :pid AND status = 'pagado'
            )
            WHERE user_id = :pid
        """), {"pid": row.provider_id})
    db.commit()
    return {"booking_id": booking_id, "stars": body.stars, "message": "Gracias por calificar"}

