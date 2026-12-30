from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, EmailStr
from sqlalchemy.orm import Session
from sqlalchemy import text
from datetime import datetime, timedelta
from jose import jwt
from passlib.context import CryptContext
from ..database import get_db

router = APIRouter()
import os
SECRET_KEY = os.getenv("JWT_SECRET", "dev_only_fallback")
ALGORITHM = "HS256"
ACCESS_TOKEN_EXPIRE_MINUTES = 60 * 24 * 7

pwd_context = CryptContext(schemes=["bcrypt"], deprecated="auto")

class PassengerRegister(BaseModel):
    phone: str
    email: EmailStr
    password: str

class PassengerLogin(BaseModel):
    email: EmailStr
    password: str

def create_access_token(data: dict):
    to_encode = data.copy()
    expire = datetime.utcnow() + timedelta(minutes=ACCESS_TOKEN_EXPIRE_MINUTES)
    to_encode.update({"exp": expire})
    return jwt.encode(to_encode, SECRET_KEY, algorithm=ALGORITHM)

@router.post("/passenger/register")
def register_passenger(body: PassengerRegister, db: Session = Depends(get_db)):
    existing = db.execute(text("SELECT id FROM passengers WHERE email = :email"), {"email": body.email}).first()
    if existing:
        raise HTTPException(status_code=400, detail="Email ya registrado")
    hashed = pwd_context.hash(body.password)
    result = db.execute(
        text("INSERT INTO passengers (phone, email, password_hash) VALUES (:phone, :email, :hash) RETURNING id"),
        {"phone": body.phone, "email": body.email, "hash": hashed}
    )
    db.commit()
    passenger_id = result.first()[0]
    token = create_access_token({"sub": str(passenger_id), "role": "passenger"})
    return {"passenger_id": passenger_id, "token": token, "message": "Registro exitoso"}

@router.post("/passenger/login")
def login_passenger(body: PassengerLogin, db: Session = Depends(get_db)):
    passenger = db.execute(
        text("SELECT id, password_hash FROM passengers WHERE email = :email"),
        {"email": body.email}
    ).first()
    if not passenger or not pwd_context.verify(body.password, passenger.password_hash):
        raise HTTPException(status_code=401, detail="Email o contrasena incorrectos")
    token = create_access_token({"sub": str(passenger.id), "role": "passenger"})
    return {"passenger_id": passenger.id, "token": token, "message": "Inicio de sesion exitoso"}
