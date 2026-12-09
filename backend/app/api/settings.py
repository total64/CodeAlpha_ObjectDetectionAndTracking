"""Application settings endpoints."""

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session

from backend.app.database.session import get_db
from backend.app.schemas.api_schemas import SettingsResponse, SettingsUpdateRequest
from backend.app.services.storage.settings_service import (
    get_or_create_settings,
    reset_settings,
    update_settings,
)

router = APIRouter(prefix="/settings", tags=["settings"])


@router.get("", response_model=SettingsResponse)
def read_settings(db: Session = Depends(get_db)):
    return get_or_create_settings(db)


@router.put("", response_model=SettingsResponse)
def save_settings(payload: SettingsUpdateRequest, db: Session = Depends(get_db)):
    try:
        return update_settings(db, payload)
    except HTTPException:
        raise
    except Exception as exc:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Invalid settings configuration: {exc}",
        ) from exc


@router.post("/reset", response_model=SettingsResponse)
def restore_default_settings(db: Session = Depends(get_db)):
    return reset_settings(db)
