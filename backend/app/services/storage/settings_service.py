"""Persisted application settings service."""

from pathlib import Path

from sqlalchemy.orm import Session

from backend.app.core.config import get_settings
from backend.app.core.security import resolve_safe_path
from backend.app.models.db_models import AppSetting
from backend.app.schemas.api_schemas import SettingsUpdateRequest


def _default_values() -> dict:
    cfg = get_settings()
    return {
        "default_confidence": cfg.default_confidence,
        "default_image_size": cfg.default_image_size,
        "output_directory": "data/outputs",
        "output_video_format": cfg.default_output_video_format,
        "auto_save": True,
        "show_boxes": True,
        "show_labels": True,
        "show_trails": True,
        "allow_overwrite": False,
        "default_tracker": "bytetrack",
        "default_track_buffer": 30,
        "default_match_thresh": 0.8,
    }


def get_or_create_settings(db: Session) -> AppSetting:
    """Return the singleton AppSetting row, creating defaults if missing."""
    row = db.get(AppSetting, 1)
    if row is None:
        row = AppSetting(id=1, **_default_values())
        db.add(row)
        db.commit()
        db.refresh(row)
    return row


def resolve_output_dir(output_directory: str) -> Path:
    """Validate and resolve output directory strictly within the project root."""
    cfg = get_settings()
    resolved = resolve_safe_path(cfg.root_path, output_directory)
    resolved.mkdir(parents=True, exist_ok=True)
    return resolved


def update_settings(db: Session, payload: SettingsUpdateRequest) -> AppSetting:
    """Validate and persist updated application settings."""
    resolve_output_dir(payload.output_directory)
    row = get_or_create_settings(db)
    for field, value in payload.model_dump().items():
        setattr(row, field, value)
    db.commit()
    db.refresh(row)
    return row


def reset_settings(db: Session) -> AppSetting:
    """Reset persisted settings back to factory defaults."""
    row = get_or_create_settings(db)
    for field, value in _default_values().items():
        setattr(row, field, value)
    db.commit()
    db.refresh(row)
    return row
