"""Model management endpoints."""

from fastapi import APIRouter, HTTPException, status

from backend.app.schemas.api_schemas import ModelLoadRequest
from backend.app.services.detection.model_service import ModelLoadError, model_service

router = APIRouter(prefix="/models", tags=["models"])


@router.get("")
def get_model_info() -> dict:
    """Return active model metadata, device, loading status, and available weights."""
    return model_service.get_status()


@router.get("/classes")
def get_model_classes() -> dict:
    """Return supported class IDs and names for the active model."""
    classes = model_service.get_classes()
    return {"count": len(classes), "classes": classes}


@router.post("/load")
def load_model(payload: ModelLoadRequest) -> dict:
    """Safely validate and load a compatible .pt model from the models directory."""
    try:
        return model_service.load_model(payload.model_name)
    except ModelLoadError as exc:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=str(exc),
        ) from exc
