from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel
from sqlalchemy.orm import Session
from sqlalchemy import text
from ..database import get_db

router = APIRouter()
BONUS_DRIVER = 500.0
BONUS_NEW = 100.0

@router.get("/code/{user_id}")
def get_code(user_id: str, db: Session = Depends(get_db)):
    row = db.execute(text("SELECT referral_code FROM users WHERE id = :uid"), {"uid": user_id}).first()
    if not row:
        raise HTTPException(status_code=404, detail="Usuario no encontrado")
    return {"user_id": user_id, "referral_code": row.referral_code}

class ApplyIn(BaseModel):
    user_id: str
    referral_code: str

@router.post("/apply")
def apply_referral(body: ApplyIn, db: Session = Depends(get_db)):
    me = db.execute(text("SELECT id, referred_by FROM users WHERE id = :uid"), {"uid": body.user_id}).first()
    if not me:
        raise HTTPException(status_code=404, detail="Usuario no encontrado")
    if me.referred_by is not None:
        raise HTTPException(status_code=400, detail="Ya tiene un referidor")
    sponsor = db.execute(text("SELECT id FROM users WHERE referral_code = :code"), {"code": body.referral_code}).first()
    if not sponsor:
        raise HTTPException(status_code=404, detail="Codigo de referidor invalido")
    if str(sponsor.id) == body.user_id:
        raise HTTPException(status_code=400, detail="No puedes referirte a ti mismo")
    db.execute(text("UPDATE users SET referred_by = :sid WHERE id = :uid"),
               {"sid": str(sponsor.id), "uid": body.user_id})
    db.commit()
    return {"ok": True, "user_id": body.user_id, "sponsor_id": str(sponsor.id),
            "bonus_new_user": BONUS_NEW, "bonus_sponsor": BONUS_DRIVER}

@router.get("/stats/{user_id}")
def stats(user_id: str, db: Session = Depends(get_db)):
    me = db.execute(text("SELECT referral_code FROM users WHERE id = :uid"), {"uid": user_id}).first()
    if not me:
        raise HTTPException(status_code=404, detail="Usuario no encontrado")
    cnt = db.execute(text("SELECT COUNT(*) as c FROM users WHERE referred_by = :uid"), {"uid": user_id}).first().c
    return {"user_id": user_id, "referral_code": me.referral_code,
            "referrals": cnt, "credits_earned": round(cnt * BONUS_DRIVER, 2), "currency": "MXN"}
