"""System health and real-time telemetry endpoint."""

from datetime import UTC, datetime

import psutil
from fastapi import APIRouter, Depends
from sqlalchemy import text
from sqlalchemy.orm import Session

from backend.app.core.config import get_settings
from backend.app.core.logging_config import get_recent_logs
from backend.app.database.session import get_db

router = APIRouter(tags=["health"])


@router.get("/health")
def get_health(db: Session = Depends(get_db)) -> dict:
    """Return real system health, database status, CPU/RAM telemetry, and recent RT-LOG entries."""
    settings = get_settings()
    db_ok = False
    try:
        db.execute(text("SELECT 1"))
        db_ok = True
    except Exception:
        db_ok = False

    vm = psutil.virtual_memory()
    cpu_percent = psutil.cpu_percent(interval=None)
    disk = psutil.disk_usage(str(settings.data_path))

    model_file = settings.models_path / settings.default_model_name

    # Import lazily to avoid circular imports during early Phase 2 startup
    model_loaded = False
    model_error = None
    try:
        from backend.app.services.detection.model_service import model_service

        status_info = model_service.get_status()
        model_loaded = status_info["loaded"]
        model_error = status_info["load_error"]
    except ImportError:
        model_loaded = False

    active_live_sessions = 0
    try:
        from backend.app.services.tracking.live_camera_service import live_registry

        active_live_sessions = live_registry.active_count()
    except ImportError:
        active_live_sessions = 0

    return {
        "status": "ok" if db_ok else "degraded",
        "timestamp": datetime.now(UTC).isoformat(),
        "app_name": settings.app_name,
        "version": settings.app_version,
        "database_connected": db_ok,
        "inference_device": settings.inference_device,
        "active_live_sessions": active_live_sessions,
        "model": {
            "name": settings.default_model_name,
            "exists": model_file.exists(),
            "loaded": model_loaded,
            "error": model_error,
        },
        "resources": {
            "cpu_percent": round(cpu_percent, 1),
            "memory_used_gb": round((vm.total - vm.available) / (1024**3), 2),
            "memory_total_gb": round(vm.total / (1024**3), 2),
            "memory_percent": round(vm.percent, 1),
            "disk_free_gb": round(disk.free / (1024**3), 2),
            "disk_total_gb": round(disk.total / (1024**3), 2),
            "disk_percent": round(disk.percent, 1),
        },
        "logs": get_recent_logs(limit=25),
    }
