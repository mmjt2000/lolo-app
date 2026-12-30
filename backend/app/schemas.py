from pydantic import BaseModel, EmailStr
from typing import Optional
import uuid

class UserBase(BaseModel):
    phone: str
    email: Optional[EmailStr] = None

class UserCreate(UserBase):
    password: str
    role: str # 'passenger' or 'driver'
    full_name: str
    # Campos específicos según rol (simplificado para el ejemplo)
    license_number: Optional[str] = None
    vehicle_plate: Optional[str] = None

class UserResponse(UserBase):
    id: uuid.UUID
    role: str
    class Config:
        from_attributes = True