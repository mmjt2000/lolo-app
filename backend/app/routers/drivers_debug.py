from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session
from uuid import UUID
from ..database import get_db
from .. import models

router = APIRouter()

@router.get("/{user_id}")
def debug_driver(user_id: str, db: Session = Depends(get_db)):
    # Test 1 : filter avec string
    d1 = db.query(models.User).filter(models.User.id == user_id).first()
    # Test 2 : filter avec UUID
    d2 = db.query(models.User).filter(models.User.id == UUID(user_id)).first()
    
    result = {
        "user_id_received": user_id,
        "found_with_string": d1 is not None,
        "found_with_uuid": d2 is not None,
    }
    
    d = d1 or d2
    if d:
        result["role_type"] = type(d.role).__name__
        result["role_value"] = str(d.role)
        result["role_value_attr"] = d.role.value if hasattr(d.role, 'value') else None
        result["role_eq_driver_str"] = (d.role == "driver")
        result["role_value_eq_driver"] = (d.role.value == "driver") if hasattr(d.role, 'value') else None
    
    return result
