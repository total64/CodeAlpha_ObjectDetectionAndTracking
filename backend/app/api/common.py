"""Shared parameter parsing and job serialization helpers for API routes."""

from pathlib import Path

from fastapi import HTTPException, status

from backend.app.models.db_models import ProcessingJob
from backend.app.schemas.api_schemas import (
    DetectionItemResponse,
    JobDetailResponse,
    JobSummaryResponse,
    TrackSummaryResponse,
)

ALLOWED_IMGSZ = {320, 480, 640, 800, 960}


def parse_classes_param(classes_raw: str | None) -> list[int] | None:
    """Parse a comma-separated class ID string into validated integers."""
    if not classes_raw or not classes_raw.strip():
        return None
    parsed: list[int] = []
    for token in classes_raw.split(","):
        t = token.strip()
        if not t:
            continue
        try:
            cid = int(t)
        except ValueError as exc:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
                detail=f"Invalid class ID '{t}'. Must be integer class IDs.",
            ) from exc
        if cid < 0:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
                detail="Class IDs must be non-negative.",
            )
        parsed.append(cid)
    return parsed or None


def validate_inference_params(conf: float, imgsz: int) -> None:
    """Validate confidence threshold and inference image resolution."""
    if not (0.05 <= conf <= 0.95):
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail="Confidence threshold must be between 0.05 and 0.95.",
        )
    if imgsz not in ALLOWED_IMGSZ:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail=f"Image size must be one of {sorted(ALLOWED_IMGSZ)}.",
        )


def serialize_job_summary(job: ProcessingJob) -> JobSummaryResponse:
    """Convert a ProcessingJob ORM row into a public summary schema."""
    return JobSummaryResponse(
        id=job.id,
        input_filename=job.input_filename,
        media_type=job.media_type,
        processing_type=job.processing_type,
        status=job.status,
        created_at=job.created_at,
        started_at=job.started_at,
        completed_at=job.completed_at,
        duration_seconds=job.duration_seconds,
        total_frames=job.total_frames,
        processed_frames=job.processed_frames,
        progress_percent=job.progress_percent,
        processing_fps=job.processing_fps,
        source_width=job.source_width,
        source_height=job.source_height,
        source_fps=job.source_fps,
        source_duration_sec=job.source_duration_sec,
        file_size_bytes=job.file_size_bytes,
        detection_count=job.detection_count,
        unique_tracked_count=job.unique_tracked_count,
        avg_confidence=job.avg_confidence,
        has_output_media=bool(job.output_media_path and Path(job.output_media_path).exists()),
        has_output_json=bool(job.output_json_path and Path(job.output_json_path).exists()),
        has_output_csv=bool(job.output_csv_path and Path(job.output_csv_path).exists()),
        error_message=job.error_message,
    )


def serialize_job_detail(job: ProcessingJob) -> JobDetailResponse:
    """Convert a ProcessingJob ORM row with detections and tracks into a detail schema."""
    summary = serialize_job_summary(job)
    detections = [
        DetectionItemResponse(
            class_id=d.class_id,
            class_name=d.class_name,
            confidence=d.confidence,
            bbox=[d.bbox_x1, d.bbox_y1, d.bbox_x2, d.bbox_y2],
            track_id=d.track_id,
            frame_index=d.frame_index,
        )
        for d in job.detections
    ]
    tracks = [
        TrackSummaryResponse(
            track_id=t.track_id,
            class_id=t.class_id,
            class_name=t.class_name,
            first_frame=t.first_frame,
            last_frame=t.last_frame,
            first_time_sec=t.first_time_sec,
            last_time_sec=t.last_time_sec,
            duration_sec=t.duration_sec,
            observation_count=t.observation_count,
            avg_confidence=t.avg_confidence,
            status=t.status,
            trail_length_px=t.trail_length_px,
        )
        for t in sorted(job.tracks, key=lambda x: x.track_id)
    ]
    has_input = bool(job.input_path and Path(job.input_path).exists())
    return JobDetailResponse(
        **summary.model_dump(),
        config=job.config_json or {},
        summary=job.summary_json or {},
        detections=detections,
        tracks=tracks,
        input_url=f"/api/v1/media/jobs/{job.id}/input" if has_input else None,
        output_media_url=(
            f"/api/v1/media/jobs/{job.id}/output" if summary.has_output_media else None
        ),
        output_stream_url=(
            f"/api/v1/media/jobs/{job.id}/stream"
            if (summary.has_output_media and job.media_type == "video")
            else None
        ),
    )
