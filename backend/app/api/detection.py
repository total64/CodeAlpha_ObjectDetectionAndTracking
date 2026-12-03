"""Object detection endpoints for uploaded images and prerecorded videos."""

import uuid
from datetime import UTC, datetime

from fastapi import APIRouter, Depends, File, Form, HTTPException, UploadFile, status
from sqlalchemy.orm import Session

from backend.app.api.common import (
    parse_classes_param,
    serialize_job_detail,
    serialize_job_summary,
    validate_inference_params,
)
from backend.app.core.config import get_settings
from backend.app.core.security import (
    ALLOWED_IMAGE_EXTENSIONS,
    ALLOWED_VIDEO_EXTENSIONS,
    sanitize_filename,
    save_validated_upload,
)
from backend.app.database.session import get_db
from backend.app.models.db_models import ProcessingJob
from backend.app.schemas.api_schemas import JobDetailResponse, JobSummaryResponse
from backend.app.services.detection.image_detection import (
    ImageProcessingError,
    run_image_detection,
)
from backend.app.services.detection.model_service import ModelLoadError
from backend.app.services.processing.job_manager import job_manager, save_image_job_records
from backend.app.services.storage.settings_service import (
    get_or_create_settings,
    resolve_output_dir,
)
from backend.app.utils.video import VideoProcessingError, inspect_video

router = APIRouter(prefix="/detect", tags=["detection"])


@router.post("/image", response_model=JobDetailResponse, status_code=status.HTTP_201_CREATED)
async def detect_image_endpoint(
    file: UploadFile = File(...),
    conf: float = Form(0.25),
    imgsz: int = Form(640),
    classes: str | None = Form(None),
    show_boxes: bool = Form(True),
    show_labels: bool = Form(True),
    save_output: bool = Form(True),
    db: Session = Depends(get_db),
):
    """Upload an image and run YOLO26n object detection on CPU."""
    validate_inference_params(conf, imgsz)
    selected_classes = parse_classes_param(classes)
    cfg = get_settings()
    app_settings = get_or_create_settings(db)

    upload_path, file_size = await save_validated_upload(
        file,
        cfg.uploads_path,
        ALLOWED_IMAGE_EXTENSIONS,
        cfg.max_upload_image_mb,
    )
    out_dir = resolve_output_dir(app_settings.output_directory) / "images"
    job_id = uuid.uuid4().hex
    clean_name = sanitize_filename(file.filename, "image.jpg")

    try:
        result = run_image_detection(
            upload_path,
            conf=conf,
            imgsz=imgsz,
            classes=selected_classes,
            show_boxes=show_boxes,
            show_labels=show_labels,
            save_output=save_output,
            output_dir=out_dir,
            allow_overwrite=app_settings.allow_overwrite,
        )
    except (ImageProcessingError, ModelLoadError) as exc:
        upload_path.unlink(missing_ok=True)
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=str(exc),
        ) from exc
    except Exception as exc:
        upload_path.unlink(missing_ok=True)
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Image detection failed unexpectedly: {exc}",
        ) from exc

    job = save_image_job_records(
        db,
        job_id=job_id,
        input_filename=clean_name,
        input_path=upload_path,
        file_size_bytes=file_size,
        config={
            "conf": conf,
            "imgsz": imgsz,
            "classes": selected_classes,
            "show_boxes": show_boxes,
            "show_labels": show_labels,
            "save_output": save_output,
        },
        result=result,
    )
    return serialize_job_detail(job)


@router.post("/video", response_model=JobSummaryResponse, status_code=status.HTTP_202_ACCEPTED)
async def detect_video_endpoint(
    file: UploadFile = File(...),
    conf: float = Form(0.25),
    imgsz: int = Form(640),
    classes: str | None = Form(None),
    show_boxes: bool = Form(True),
    show_labels: bool = Form(True),
    output_format: str = Form("mp4"),
    save_output: bool = Form(True),
    db: Session = Depends(get_db),
):
    """Upload a prerecorded video and enqueue background YOLO26n frame detection."""
    validate_inference_params(conf, imgsz)
    selected_classes = parse_classes_param(classes)
    fmt = output_format.lower().lstrip(".")
    if fmt not in {"mp4", "avi"}:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail="Output video format must be 'mp4' or 'avi'.",
        )

    cfg = get_settings()
    app_settings = get_or_create_settings(db)
    upload_path, file_size = await save_validated_upload(
        file,
        cfg.uploads_path,
        ALLOWED_VIDEO_EXTENSIONS,
        cfg.max_upload_video_mb,
    )

    try:
        meta = inspect_video(upload_path)
    except VideoProcessingError as exc:
        upload_path.unlink(missing_ok=True)
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=str(exc),
        ) from exc

    out_dir = resolve_output_dir(app_settings.output_directory) / "videos"
    job_id = uuid.uuid4().hex
    clean_name = sanitize_filename(file.filename, "video.mp4")
    params = {
        "conf": conf,
        "imgsz": imgsz,
        "classes": selected_classes,
        "show_boxes": show_boxes,
        "show_labels": show_labels,
        "output_format": fmt,
        "save_output": save_output,
    }

    job = ProcessingJob(
        id=job_id,
        input_filename=clean_name,
        input_path=str(upload_path),
        media_type="video",
        processing_type="video_detection",
        status="queued",
        created_at=datetime.now(UTC),
        total_frames=meta.frame_count,
        processed_frames=0,
        progress_percent=0.0,
        source_width=meta.width,
        source_height=meta.height,
        source_fps=meta.fps,
        source_duration_sec=meta.duration_sec,
        file_size_bytes=file_size,
        config_json=params,
    )
    db.add(job)
    db.commit()
    db.refresh(job)

    job_manager.submit_video_job(
        job_id,
        upload_path,
        mode="video_detection",
        params=params,
        output_dir=out_dir,
    )
    return serialize_job_summary(job)
