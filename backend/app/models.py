from sqlalchemy import Column, String, Enum, DateTime, ForeignKey, Numeric
from sqlalchemy.dialects.postgresql import UUID
from sqlalchemy.orm import relationship
from sqlalchemy.sql import func
from geoalchemy2 import Geography
import uuid
import enum

from .database import Base

class UserRole(str, enum.Enum):
    passenger = "passenger"
    driver = "driver"
    admin = "admin"

class User(Base):
    __tablename__ = "users"
    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    role = Column(Enum(UserRole), nullable=False)
    phone = Column(String, unique=True, index=True)
    email = Column(String, unique=True, index=True, nullable=True)
    password_hash = Column(String)
    created_at = Column(DateTime(timezone=True), server_default=func.now())

class PassengerProfile(Base):
    __tablename__ = "passenger_profiles"
    user_id = Column(UUID(as_uuid=True), ForeignKey("users.id"), primary_key=True)
    full_name = Column(String)
    user = relationship("User")

class DriverProfile(Base):
    __tablename__ = "driver_profiles"
    user_id = Column(UUID(as_uuid=True), ForeignKey("users.id"), primary_key=True)
    full_name = Column(String)
    license_number = Column(String)
    vehicle_plate = Column(String)
    vehicle_model = Column(String)
    vehicle_color = Column(String)
    status = Column(String, default="offline") # offline, available, busy
    current_location = Column(Geography('POINT', srid=4326), nullable=True)
    rating = Column(Numeric, default=5.0)
    user = relationship("User")

class RideStatus(str, enum.Enum):
    requested = "requested"
    accepted = "accepted"
    en_route = "en_route"
    in_progress = "in_progress"
    finished = "finished"
    canceled = "canceled"

class Ride(Base):
    __tablename__ = "rides"
    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    passenger_id = Column(UUID(as_uuid=True), ForeignKey("users.id"), nullable=False)
    driver_id = Column(UUID(as_uuid=True), ForeignKey("users.id"), nullable=True)
    status = Column(Enum(RideStatus), default=RideStatus.requested, index=True)
    origin = Column(Geography('POINT', srid=4326), nullable=False)
    destination = Column(Geography('POINT', srid=4326), nullable=False)
    distance_km = Column(Numeric, nullable=True)
    duration_min = Column(Numeric, nullable=True)
    estimated_fare = Column(Numeric, nullable=True)
    payment_method = Column(String, default="cash")
    created_at = Column(DateTime(timezone=True), server_default=func.now())


