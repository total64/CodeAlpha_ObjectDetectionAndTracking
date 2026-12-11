"""Background processing queue and job persistence service."""

from concurrent.futures import ThreadPoolExecutor
from datetime import UTC, datetime
from pathlib import Path
from threading import Event, Lock
from typing import Any

from sqlalchemy.orm import Session

from backend.app.core.logging_config import get_logger
from backend.app.database.session import get_session_factory
from backend.app.models.db_models import DetectionRecord, ProcessingJob, TrackSummary
from backend.app.services.detection.video_detection import run_video_detection
from backend.app.services.tracking.bytetrack_service import run_video_tracking

logger = get_logger("job_manager")


class JobManager:
    """Coordinates non-blocking CPU video jobs with cooperative cancellation."""

    def __init__(self) -> None:
        self._executor: ThreadPoolExecutor | None = None
        self._lock = Lock()
        self._cancel_events: dict[str, Event] = {}

    def _get_executor(self) -> ThreadPoolExecutor:
        with self._lock:
            if self._executor is None or getattr(self._executor, "_shutdown", False):
                self._executor = ThreadPoolExecutor(
                    max_workers=1, thread_name_prefix="vision-worker"
                )
            return self._executor

    def submit_video_job(
        self,
        job_id: str,
        input_path: Path,
        *,
        mode: str,
        params: dict[str, Any],
        output_dir: Path | None = None,
    ) -> None:
        """Enqueue a video detection or tracking job to run in the background."""
        cancel_ev = Event()
        with self._lock:
            self._cancel_events[job_id] = cancel_ev
        executor = self._get_executor()
        executor.submit(
            self._run_video_worker, job_id, input_path, mode, params, output_dir, cancel_ev
        )

    def cancel_job(self, job_id: str, db: Session) -> bool:
        """Signal cancellation for an active/queued job and update DB if still queued."""
        with self._lock:
            ev = self._cancel_events.get(job_id)
        if ev is not None:
            ev.set()

        job = db.get(ProcessingJob, job_id)
        if job is None:
            return False
        if job.status == "queued":
            job.status = "cancelled"
            job.completed_at = datetime.now(UTC)
            db.commit()
        return True

    def _run_video_worker(
        self,
        job_id: str,
        input_path: Path,
        mode: str,
        params: dict[str, Any],
        output_dir: Path | None,
        cancel_ev: Event,
    ) -> None:
        session_factory = get_session_factory()
        db = session_factory()
        try:
            job = db.get(ProcessingJob, job_id)
            if job is None or job.status == "cancelled" or cancel_ev.is_set():
                if job and job.status != "cancelled":
                    job.status = "cancelled"
                    job.completed_at = datetime.now(UTC)
                    db.commit()
                return

            job.status = "processing"
            job.started_at = datetime.now(UTC)
            db.commit()

            def _on_progress(cur: int, total: int, pct: float, fps: float) -> None:
                p_db = session_factory()
                try:
                    p_job = p_db.get(ProcessingJob, job_id)
                    if p_job:
                        p_job.processed_frames = cur
                        if total > 0:
                            p_job.total_frames = total
                        p_job.progress_percent = pct
                        p_job.processing_fps = fps
                        p_db.commit()
                finally:
                    p_db.close()

            if mode == "video_tracking":
                result = run_video_tracking(
                    input_path,
                    conf=params["conf"],
                    imgsz=params["imgsz"],
                    classes=params.get("classes"),
                    tracker_type=params.get("tracker", "bytetrack"),
                    track_buffer=params.get("track_buffer", 30),
                    match_thresh=params.get("match_thresh", 0.8),
                    track_high_thresh=params.get("track_high_thresh", 0.25),
                    show_boxes=params.get("show_boxes", True),
                    show_labels=params.get("show_labels", True),
                    show_ids=params.get("show_ids", True),
                    show_trails=params.get("show_trails", True),
                    output_format=params.get("output_format", "mp4"),
                    save_output=params.get("save_output", True),
                    output_dir=output_dir,
                    cancel_event=cancel_ev,
                    progress_callback=_on_progress,
                )
            else:
                result = run_video_detection(
                    input_path,
                    conf=params["conf"],
                    imgsz=params["imgsz"],
                    classes=params.get("classes"),
                    show_boxes=params.get("show_boxes", True),
                    show_labels=params.get("show_labels", True),
                    output_format=params.get("output_format", "mp4"),
                    save_output=params.get("save_output", True),
                    output_dir=output_dir,
                    cancel_event=cancel_ev,
                    progress_callback=_on_progress,
                )

            db.refresh(job)
            job.completed_at = datetime.now(UTC)
            job.duration_seconds = result.get("duration_seconds")
            job.processed_frames = result.get("processed_frames", 0)
            job.total_frames = result.get("total_frames", job.total_frames)
            job.processing_fps = result.get("processing_fps")

            if result.get("cancelled"):
                job.status = "cancelled"
                db.commit()
                return

            job.status = "completed"
            job.progress_percent = 100.0
            job.detection_count = result.get("detection_count", 0)
            job.unique_tracked_count = result.get("unique_tracked_count", 0)
            job.avg_confidence = result.get("avg_confidence")
            job.output_media_path = result.get("output_video_path")
            job.output_json_path = result.get("output_json_path")
            job.output_csv_path = result.get("output_csv_path")
            job.summary_json = {
                "class_counts": result.get("class_counts", {}),
                "confidence_buckets": result.get("confidence_buckets", {}),
                "inference_time_ms": result.get("avg_inference_ms"),
                "active_tracks": result.get("active_tracks", 0),
                "lost_tracks": result.get("lost_tracks", 0),
                "completed_tracks": result.get("completed_tracks", 0),
                "output_width": result.get("output_width"),
                "output_height": result.get("output_height"),
            }

            tracks = result.get("tracks") or []
            for t in tracks:
                db.add(
                    TrackSummary(
                        job_id=job_id,
                        track_id=t["track_id"],
                        class_id=t["class_id"],
                        class_name=t["class_name"],
                        first_frame=t["first_frame"],
                        last_frame=t["last_frame"],
                        first_time_sec=t["first_time_sec"],
                        last_time_sec=t["last_time_sec"],
                        duration_sec=t["duration_sec"],
                        observation_count=t["observation_count"],
                        avg_confidence=t["avg_confidence"],
                        status=t["status"],
                        trail_length_px=t["trail_length_px"],
                    )
                )

            db.commit()
        except Exception as exc:
            logger.error("JOB %s FAILED: %s", job_id, exc)
            db.rollback()
            job = db.get(ProcessingJob, job_id)
            if job is not None:
                job.status = "failed"
                job.completed_at = datetime.now(UTC)
                job.error_message = str(exc)
                db.commit()
        finally:
            with self._lock:
                self._cancel_events.pop(job_id, None)
            db.close()

    def shutdown(self) -> None:
        with self._lock:
            for ev in self._cancel_events.values():
                ev.set()
            if self._executor is not None:
                self._executor.shutdown(wait=True, cancel_futures=False)
                self._executor = None


def save_image_job_records(
    db: Session,
    *,
    job_id: str,
    input_filename: str,
    input_path: Path,
    file_size_bytes: int,
    config: dict[str, Any],
    result: dict[str, Any],
) -> ProcessingJob:
    """Persist a completed synchronous image detection job and its detection records."""
    now = datetime.now(UTC)
    job = ProcessingJob(
        id=job_id,
        input_filename=input_filename,
        input_path=str(input_path),
        media_type="image",
        processing_type="image_detection",
        status="completed",
        created_at=now,
        started_at=now,
        completed_at=now,
        duration_seconds=result["duration_seconds"],
        total_frames=1,
        processed_frames=1,
        progress_percent=100.0,
        processing_fps=(
            round(1.0 / max(0.001, result["duration_seconds"]), 2)
            if result["duration_seconds"] > 0
            else None
        ),
        source_width=result["width"],
        source_height=result["height"],
        file_size_bytes=file_size_bytes,
        detection_count=result["detection_count"],
        unique_tracked_count=0,
        avg_confidence=result["avg_confidence"],
        output_media_path=result.get("output_image_path"),
        output_json_path=result.get("output_json_path"),
        output_csv_path=result.get("output_csv_path"),
        config_json=config,
        summary_json={
            "class_counts": result.get("class_counts", {}),
            "inference_time_ms": result.get("inference_time_ms"),
        },
    )
    db.add(job)
    for det in result.get("detections", []):
        x1, y1, x2, y2 = det["bbox"]
        db.add(
            DetectionRecord(
                job_id=job_id,
                frame_index=0,
                class_id=det["class_id"],
                class_name=det["class_name"],
                confidence=det["confidence"],
                bbox_x1=x1,
                bbox_y1=y1,
                bbox_x2=x2,
                bbox_y2=y2,
                track_id=None,
            )
        )
    db.commit()
    db.refresh(job)
    return job


job_manager = JobManager()
