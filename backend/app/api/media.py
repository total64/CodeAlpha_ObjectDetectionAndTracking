"""Media preview, video frame streaming, and file export endpoints."""

import csv
import io
import json
import time
from pathlib import Path

import cv2
from fastapi import APIRouter, Depends, HTTPException, Response, status
from fastapi.responses import FileResponse, StreamingResponse
from sqlalchemy.orm import Session

from backend.app.core.config import get_settings
from backend.app.database.session import get_db
from backend.app.models.db_models import ProcessingJob
from backend.app.services.analytics.analytics_service import build_analytics
from backend.app.services.storage.settings_service import (
    get_or_create_settings,
    resolve_output_dir,
)

router = APIRouter(tags=["media-and-exports"])


def _validated_existing_file(path_str: str | None, db: Session) -> Path:
    if not path_str:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="File not available.")
    candidate = Path(path_str).resolve()
    cfg = get_settings()
    allowed_roots = [cfg.data_path.resolve(), (cfg.root_path / "outputs").resolve()]
    try:
        app_settings = get_or_create_settings(db)
        allowed_roots.append(resolve_output_dir(app_settings.output_directory).resolve())
    except Exception:
        pass

    if not any(root in candidate.parents for root in allowed_roots):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Access outside allowed media/output directories is prohibited.",
        )
    if not candidate.exists() or not candidate.is_file():
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Output file no longer exists on disk.",
        )
    return candidate


@router.get("/media/jobs/{job_id}/input")
def serve_job_input(job_id: str, db: Session = Depends(get_db)):
    job = db.get(ProcessingJob, job_id)
    if job is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Job not found.")
    path = _validated_existing_file(job.input_path, db)
    return FileResponse(path)


@router.get("/media/jobs/{job_id}/output")
def serve_job_output(job_id: str, db: Session = Depends(get_db)):
    job = db.get(ProcessingJob, job_id)
    if job is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Job not found.")
    path = _validated_existing_file(job.output_media_path, db)
    return FileResponse(path)


@router.get("/media/jobs/{job_id}/frames/{frame_index}")
def serve_output_frame(job_id: str, frame_index: int, db: Session = Depends(get_db)):
    """Serve a single decoded JPEG frame from a processed output video for interactive scrubbing."""
    if frame_index < 0:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Invalid frame index.")
    job = db.get(ProcessingJob, job_id)
    if job is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Job not found.")
    path = _validated_existing_file(job.output_media_path, db)

    cap = cv2.VideoCapture(str(path))
    if not cap.isOpened():
        cap.release()
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Cannot open output video.",
        )
    try:
        cap.set(cv2.CAP_PROP_POS_FRAMES, frame_index)
        ok, frame = cap.read()
        if not ok or frame is None:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Frame index out of range.",
            )
        ok_enc, buf = cv2.imencode(".jpg", frame, [int(cv2.IMWRITE_JPEG_QUALITY), 88])
        if not ok_enc:
            raise HTTPException(
                status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
                detail="JPEG encoding failed.",
            )
        return Response(content=buf.tobytes(), media_type="image/jpeg")
    finally:
        cap.release()


def _mjpeg_generator(video_path: Path, fps: float):
    cap = cv2.VideoCapture(str(video_path))
    delay = 1.0 / max(1.0, min(30.0, fps))
    try:
        while cap.isOpened():
            ok, frame = cap.read()
            if not ok or frame is None:
                break
            ok_enc, buf = cv2.imencode(".jpg", frame, [int(cv2.IMWRITE_JPEG_QUALITY), 82])
            if ok_enc:
                payload = buf.tobytes()
                yield (
                    b"--frame\r\n"
                    b"Content-Type: image/jpeg\r\n\r\n" + payload + b"\r\n"
                )
            time.sleep(delay)
    finally:
        cap.release()


@router.get("/media/jobs/{job_id}/stream")
def stream_output_mjpeg(job_id: str, db: Session = Depends(get_db)):
    """Stream processed annotated video frames as MJPEG for universal browser playback."""
    job = db.get(ProcessingJob, job_id)
    if job is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Job not found.")
    if job.media_type != "video":
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Streaming is only available for videos.",
        )
    path = _validated_existing_file(job.output_media_path, db)
    return StreamingResponse(
        _mjpeg_generator(path, job.source_fps or 20.0),
        media_type="multipart/x-mixed-replace; boundary=frame",
    )


@router.get("/exports/jobs/{job_id}/{kind}")
def export_job_artifact(job_id: str, kind: str, db: Session = Depends(get_db)):
    """Download annotated media, JSON detection/tracking metadata, or CSV reports."""
    job = db.get(ProcessingJob, job_id)
    if job is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Job not found.")

    if kind == "media":
        path = _validated_existing_file(job.output_media_path, db)
    elif kind == "input":
        path = _validated_existing_file(job.input_path, db)
    elif kind == "json":
        path = _validated_existing_file(job.output_json_path, db)
    elif kind == "csv":
        path = _validated_existing_file(job.output_csv_path, db)
    else:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Unsupported export kind. Use 'media', 'input', 'json', or 'csv'.",
        )

    return FileResponse(path, filename=path.name, media_type="application/octet-stream")


@router.get("/exports/analytics")
def export_analytics_report(
    days: int | None = None,
    job_id: str | None = None,
    db: Session = Depends(get_db),
):
    """Export aggregated real analytics report as downloadable JSON."""
    report = build_analytics(db, days=days, job_id=job_id)
    content = json.dumps(report, indent=2)
    return Response(
        content=content,
        media_type="application/json",
        headers={"Content-Disposition": 'attachment; filename="analytics_report.json"'},
    )


@router.get("/exports/analytics/csv")
def export_analytics_csv(
    days: int | None = None,
    job_id: str | None = None,
    db: Session = Depends(get_db),
):
    """Export real analytics summary, class distribution, and job timeline as CSV."""
    report = build_analytics(db, days=days, job_id=job_id)
    buf = io.StringIO()
    writer = csv.writer(buf)
    writer.writerow(["Section", "Key", "Value"])
    for k, v in report["summary"].items():
        writer.writerow(["summary", k, v])
    for item in report["class_distribution"]:
        writer.writerow(["class_distribution", item["class_name"], item["count"]])
    for item in report["confidence_distribution"]:
        writer.writerow(["confidence_distribution", item["bucket"], item["count"]])
    writer.writerow([])
    writer.writerow(
        ["job_id", "filename", "detections", "tracked_objects", "processing_fps", "inference_ms"]
    )
    for row in report["performance_timeline"]:
        writer.writerow(
            [
                row["job_id"],
                row["filename"],
                row["detections"],
                row["tracked_objects"],
                row["processing_fps"],
                row["inference_ms"],
            ]
        )
    return Response(
        content=buf.getvalue(),
        media_type="text/csv",
        headers={"Content-Disposition": 'attachment; filename="analytics_report.csv"'},
    )
