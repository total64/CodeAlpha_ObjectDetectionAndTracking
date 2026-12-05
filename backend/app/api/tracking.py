"""Multi-object video tracking endpoints using ByteTrack."""

import uuid
from datetime import UTC, datetime

from fastapi import APIRouter, Depends, File, Form, HTTPException, UploadFile, status
from sqlalchemy.orm import Session

from backend.app.api.common import (
    parse_classes_param,
    serialize_job_summary,
    validate_inference_params,
)
from backend.app.core.config import get_settings
from backend.app.core.security import (
    ALLOWED_VIDEO_EXTENSIONS,
    sanitize_filename,
    save_validated_upload,
)
from backend.app.database.session import get_db
from backend.app.models.db_models import ProcessingJob
from backend.app.schemas.api_schemas import JobSummaryResponse
from backend.app.services.processing.job_manager import job_manager
from backend.app.services.storage.settings_service import (
    get_or_create_settings,
    resolve_output_dir,
)
from backend.app.utils.video import VideoProcessingError, inspect_video

router = APIRouter(prefix="/track", tags=["tracking"])


@router.post("/video", response_model=JobSummaryResponse, status_code=status.HTTP_202_ACCEPTED)
async def track_video_endpoint(
    file: UploadFile = File(...),
    conf: float = Form(0.25),
    imgsz: int = Form(640),
    classes: str | None = Form(None),
    tracker: str = Form("bytetrack"),
    track_buffer: int = Form(30),
    match_thresh: float = Form(0.8),
    track_high_thresh: float = Form(0.25),
    show_boxes: bool = Form(True),
    show_labels: bool = Form(True),
    show_ids: bool = Form(True),
    show_trails: bool = Form(True),
    output_format: str = Form("mp4"),
    save_output: bool = Form(True),
    db: Session = Depends(get_db),
):
    """Upload a prerecorded video and enqueue background ByteTrack multi-object tracking."""
    validate_inference_params(conf, imgsz)
    selected_classes = parse_classes_param(classes)

    if tracker.lower() != "bytetrack":
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail="Only 'bytetrack' tracker is supported and integrated.",
        )
    if not (1 <= track_buffer <= 120):
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail="track_buffer must be between 1 and 120 frames.",
        )
    if not (0.1 <= match_thresh <= 0.99):
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail="match_thresh must be between 0.1 and 0.99.",
        )
    if not (0.05 <= track_high_thresh <= 0.95):
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail="track_high_thresh must be between 0.05 and 0.95.",
        )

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
    clean_name = sanitize_filename(file.filename, "tracking_video.mp4")
    params = {
        "conf": conf,
        "imgsz": imgsz,
        "classes": selected_classes,
        "tracker": "bytetrack",
        "track_buffer": track_buffer,
        "match_thresh": match_thresh,
        "track_high_thresh": track_high_thresh,
        "show_boxes": show_boxes,
        "show_labels": show_labels,
        "show_ids": show_ids,
        "show_trails": show_trails,
        "output_format": fmt,
        "save_output": save_output,
    }

    job = ProcessingJob(
        id=job_id,
        input_filename=clean_name,
        input_path=str(upload_path),
        media_type="video",
        processing_type="video_tracking",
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
        mode="video_tracking",
        params=params,
        output_dir=out_dir,
    )
    return serialize_job_summary(job)
