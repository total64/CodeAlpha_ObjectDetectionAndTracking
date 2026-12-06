"""Real SQLite-backed analytics aggregations for Dashboard and Analytics pages."""

from collections import Counter, defaultdict
from datetime import UTC, datetime, timedelta
from typing import Any

from sqlalchemy import select
from sqlalchemy.orm import Session

from backend.app.models.db_models import DetectionRecord, ProcessingJob


def build_analytics(
    db: Session,
    *,
    days: int | None = None,
    job_id: str | None = None,
) -> dict[str, Any]:
    """Compute real detection, tracking, and performance statistics from completed jobs."""
    stmt = select(ProcessingJob).order_by(ProcessingJob.created_at.desc())
    if days is not None and days > 0:
        cutoff = datetime.now(UTC) - timedelta(days=days)
        stmt = stmt.where(ProcessingJob.created_at >= cutoff)
    if job_id:
        stmt = stmt.where(ProcessingJob.id == job_id)

    all_jobs = list(db.scalars(stmt).all())
    completed_jobs = [j for j in all_jobs if j.status == "completed"]

    total_images = sum(1 for j in completed_jobs if j.media_type == "image")
    total_videos = sum(1 for j in completed_jobs if j.media_type == "video")
    total_detections = sum(j.detection_count for j in completed_jobs)
    total_unique_tracks = sum(j.unique_tracked_count for j in completed_jobs)

    fps_vals = [j.processing_fps for j in completed_jobs if j.processing_fps is not None]
    avg_fps = round(sum(fps_vals) / len(fps_vals), 2) if fps_vals else 0.0

    dur_vals = [j.duration_seconds for j in completed_jobs if j.duration_seconds is not None]
    avg_duration = round(sum(dur_vals) / len(dur_vals), 3) if dur_vals else 0.0

    inf_ms_vals: list[float] = []
    for j in completed_jobs:
        raw_ms = (j.summary_json or {}).get("inference_time_ms")
        if raw_ms is not None:
            inf_ms_vals.append(float(raw_ms))
        elif j.processing_fps and j.processing_fps > 0:
            inf_ms_vals.append(round(1000.0 / j.processing_fps, 1))
    avg_inference_ms = round(sum(inf_ms_vals) / len(inf_ms_vals), 1) if inf_ms_vals else 0.0

    class_counter: Counter[str] = Counter()
    confidence_buckets = Counter(
        {"0.00-0.25": 0, "0.25-0.50": 0, "0.50-0.75": 0, "0.75-1.00": 0}
    )
    daily_trends: dict[str, dict[str, int]] = defaultdict(
        lambda: {"detections": 0, "tracked_objects": 0, "jobs": 0}
    )

    for j in completed_jobs:
        summary = j.summary_json or {}
        for cls_name, cnt in (summary.get("class_counts") or {}).items():
            class_counter[cls_name] += int(cnt)
        for bucket, cnt in (summary.get("confidence_buckets") or {}).items():
            if bucket in confidence_buckets:
                confidence_buckets[bucket] += int(cnt)

        date_key = j.created_at.strftime("%Y-%m-%d")
        daily_trends[date_key]["detections"] += j.detection_count
        daily_trends[date_key]["tracked_objects"] += j.unique_tracked_count
        daily_trends[date_key]["jobs"] += 1

    # Add image job confidence buckets directly from DetectionRecord rows
    image_job_ids = [j.id for j in completed_jobs if j.media_type == "image"]
    if image_job_ids:
        det_rows = db.scalars(
            select(DetectionRecord).where(DetectionRecord.job_id.in_(image_job_ids))
        ).all()
        for d in det_rows:
            c = d.confidence
            if c < 0.25:
                confidence_buckets["0.00-0.25"] += 1
            elif c < 0.50:
                confidence_buckets["0.25-0.50"] += 1
            elif c < 0.75:
                confidence_buckets["0.50-0.75"] += 1
            else:
                confidence_buckets["0.75-1.00"] += 1

    # Chronological per-job telemetry (oldest -> newest) for real multi-point trend charts
    performance_timeline = []
    for j in reversed(completed_jobs[:30]):
        raw_ms = (j.summary_json or {}).get("inference_time_ms")
        inf_ms = (
            round(float(raw_ms), 1)
            if raw_ms is not None
            else (
                round(1000.0 / j.processing_fps, 1)
                if j.processing_fps and j.processing_fps > 0
                else 0.0
            )
        )
        performance_timeline.append(
            {
                "job_id": j.id,
                "label": j.created_at.strftime("%H:%M:%S"),
                "filename": j.input_filename,
                "detections": j.detection_count,
                "tracked_objects": j.unique_tracked_count,
                "processing_fps": round(j.processing_fps or 0.0, 2),
                "inference_ms": inf_ms,
            }
        )

    video_summaries = [
        {
            "job_id": j.id,
            "filename": j.input_filename,
            "media_type": j.media_type,
            "processing_type": j.processing_type,
            "frames": j.processed_frames,
            "duration_seconds": j.duration_seconds or 0.0,
            "processing_fps": j.processing_fps or 0.0,
            "detection_count": j.detection_count,
            "unique_tracked_count": j.unique_tracked_count,
            "avg_confidence": j.avg_confidence,
            "class_counts": (j.summary_json or {}).get("class_counts", {}),
            "created_at": j.created_at.isoformat(),
        }
        for j in completed_jobs
    ]

    recent_activity = [
        {
            "id": j.id,
            "input_filename": j.input_filename,
            "media_type": j.media_type,
            "processing_type": j.processing_type,
            "status": j.status,
            "detection_count": j.detection_count,
            "unique_tracked_count": j.unique_tracked_count,
            "duration_seconds": j.duration_seconds,
            "processing_fps": j.processing_fps,
            "created_at": j.created_at.isoformat(),
        }
        for j in all_jobs[:8]
    ]

    return {
        "summary": {
            "total_sources_processed": len(completed_jobs),
            "total_images_processed": total_images,
            "total_videos_processed": total_videos,
            "total_objects_detected": total_detections,
            "total_unique_tracked_objects": total_unique_tracks,
            "avg_processing_fps": avg_fps,
            "avg_duration_seconds": avg_duration,
            "avg_inference_ms": avg_inference_ms,
            "active_jobs": sum(1 for j in all_jobs if j.status in {"queued", "processing"}),
        },
        "class_distribution": [
            {"class_name": name, "count": cnt}
            for name, cnt in class_counter.most_common(15)
        ],
        "confidence_distribution": [
            {"bucket": bucket, "count": confidence_buckets[bucket]}
            for bucket in ("0.00-0.25", "0.25-0.50", "0.50-0.75", "0.75-1.00")
        ],
        "trends_over_time": [
            {"date": day, **vals} for day, vals in sorted(daily_trends.items())
        ],
        "performance_timeline": performance_timeline,
        "video_summaries": video_summaries,
        "recent_activity": recent_activity,
    }
