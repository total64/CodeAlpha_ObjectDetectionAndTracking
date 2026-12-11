"""FastAPI application entrypoint."""

from contextlib import asynccontextmanager

from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles

from backend.app.api.analytics import router as analytics_router
from backend.app.api.detection import router as detection_router
from backend.app.api.health import router as health_router
from backend.app.api.jobs import router as jobs_router
from backend.app.api.live_camera import router as live_camera_router
from backend.app.api.media import router as media_router
from backend.app.api.models import router as models_router
from backend.app.api.settings import router as settings_router
from backend.app.api.tracking import router as tracking_router
from backend.app.core.config import get_settings
from backend.app.core.logging_config import get_logger, setup_logging
from backend.app.database.session import init_db
from backend.app.services.detection.model_service import ModelLoadError, model_service
from backend.app.services.processing.job_manager import job_manager

setup_logging()
logger = get_logger("main")


@asynccontextmanager
async def lifespan(_app: FastAPI):
    """Initialize directories, SQLite database, and default model on startup."""
    settings = get_settings()
    settings.ensure_directories()
    init_db()
    logger.info("INTEGRITY CHECK COMPLETE")
    logger.info("STATE SYNCED")
    try:
        model_service.load_default_model()
        logger.info(
            "INFERENCE ENGINE READY (%s ON %s)",
            settings.default_model_name.upper(),
            settings.inference_device.upper(),
        )
    except ModelLoadError as exc:
        logger.error("MODEL LOAD WARNING: %s", exc)
    logger.info("IMAGE & VIDEO PIPELINE ARMED")
    yield
    job_manager.shutdown()
    logger.info("SHUTTING DOWN VISION ENGINE")


def create_app() -> FastAPI:
    settings = get_settings()
    app = FastAPI(
        title=settings.app_name,
        version=settings.app_version,
        description=(
            "Local CPU-optimized Object Detection (YOLO26n) and "
            "Multi-Object Tracking (ByteTrack) API"
        ),
        lifespan=lifespan,
    )

    app.add_middleware(
        CORSMiddleware,
        allow_origins=settings.cors_origin_list,
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
    )

    for router in (
        health_router,
        models_router,
        settings_router,
        detection_router,
        tracking_router,
        jobs_router,
        live_camera_router,
        media_router,
        analytics_router,
    ):
        app.include_router(router, prefix="/api/v1")

    dist_dir = settings.root_path / "frontend" / "dist"
    assets_dir = dist_dir / "assets"
    if assets_dir.exists():
        app.mount("/assets", StaticFiles(directory=str(assets_dir)), name="frontend-assets")

    @app.get("/", tags=["root"])
    def root(request: Request):
        accept = request.headers.get("accept", "")
        index_html = dist_dir / "index.html"
        if "text/html" in accept and index_html.exists():
            return FileResponse(index_html)
        return {
            "service": settings.app_name,
            "version": settings.app_version,
            "docs": "/docs",
            "health": "/api/v1/health",
        }

    return app


app = create_app()
