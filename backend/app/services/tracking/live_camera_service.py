"""Live webcam frame inference, per-session persistent ByteTrack, and optional recording."""

import csv
import json
import math
import time
import uuid
from collections import Counter, defaultdict, deque
from datetime import UTC, datetime
from pathlib import Path
from threading import Lock
from types import SimpleNamespace
from typing import Any

import cv2
import numpy as np
from ultralytics.trackers.byte_tracker import BYTETracker

from backend.app.core.config import get_settings
from backend.app.core.logging_config import get_logger
from backend.app.core.security import make_unique_filename, resolve_safe_path
from backend.app.database.session import get_session_factory
from backend.app.models.db_models import ProcessingJob, TrackSummary
from backend.app.services.detection.image_detection import extract_detections_from_result
from backend.app.services.detection.model_service import model_service
from backend.app.services.storage.settings_service import (
    get_or_create_settings,
    resolve_output_dir,
)
from backend.app.utils.drawing import draw_annotations
from backend.app.utils.video import compute_target_size, create_video_writer

logger = get_logger("live_camera")


class LiveCameraSession:
    """Isolated real-time detection/tracking state for one active webcam WebSocket."""

    def __init__(self, session_id: str) -> None:
        self.session_id = session_id
        self.created_at = datetime.now(UTC)
        self.started_at = datetime.now(UTC)
        self.lock = Lock()

        # Configurable parameters
        self.mode: str = "detection"  # preview | detection | tracking
        self.conf: float = 0.25
        self.imgsz: int = 480
        self.classes: list[int] | None = None
        self.track_buffer: int = 30
        self.match_thresh: float = 0.8
        self.show_boxes: bool = True
        self.show_labels: bool = True
        self.show_ids: bool = True
        self.show_trails: bool = True

        # Per-session independent ByteTrack state (never shared, never reset per frame)
        self._tracker: BYTETracker = self._create_tracker()
        self.trails: dict[int, deque[tuple[int, int]]] = defaultdict(
            lambda: deque(maxlen=35)
        )
        self.tracks_state: dict[int, dict[str, Any]] = {}

        # Metrics
        self.frame_index: int = 0
        self.total_detections: int = 0
        self.class_counts: Counter[str] = Counter()
        self.confidences: list[float] = []
        self.confidence_buckets = {
            "0.00-0.25": 0,
            "0.25-0.50": 0,
            "0.50-0.75": 0,
            "0.75-1.00": 0,
        }
        self.inference_times_ms: list[float] = []
        self.last_frame_ts: float | None = None
        self.ema_fps: float = 0.0
        self.frame_width: int = 0
        self.frame_height: int = 0

        # Explicit user-controlled recording
        self.recording_enabled: bool = False
        self.output_format: str = "mp4"
        self.recorded_frames: int = 0
        self.raw_video_path: Path | None = None
        self.annotated_video_path: Path | None = None
        self._raw_writer: cv2.VideoWriter | None = None
        self._annotated_writer: cv2.VideoWriter | None = None
        self.finalized: bool = False

    def _create_tracker(self) -> BYTETracker:
        args = SimpleNamespace(
            track_high_thresh=max(0.1, min(0.95, float(self.conf))),
            track_low_thresh=0.1,
            new_track_thresh=max(0.1, min(0.95, float(self.conf))),
            track_buffer=int(self.track_buffer),
            match_thresh=float(self.match_thresh),
            fuse_score=True,
        )
        return BYTETracker(args)

    def reset_tracks(self) -> None:
        """Explicitly reset ByteTrack IDs when requested by the user."""
        with self.lock:
            self._tracker = self._create_tracker()
            self.trails.clear()
            self.tracks_state.clear()
            logger.info("LIVE SESSION %s TRACK IDS RESET BY USER", self.session_id[:8])

    def update_config(self, payload: dict[str, Any]) -> None:
        """Apply validated runtime configuration changes without resetting active tracks."""
        with self.lock:
            if "mode" in payload and payload["mode"] in {"preview", "detection", "tracking"}:
                self.mode = payload["mode"]
            if "conf" in payload:
                self.conf = max(0.05, min(0.95, float(payload["conf"])))
            if "imgsz" in payload and int(payload["imgsz"]) in {320, 480, 640, 800, 960}:
                self.imgsz = int(payload["imgsz"])
            if "classes" in payload:
                raw_cls = payload["classes"]
                self.classes = [int(c) for c in raw_cls] if raw_cls else None
            if "show_boxes" in payload:
                self.show_boxes = bool(payload["show_boxes"])
            if "show_labels" in payload:
                self.show_labels = bool(payload["show_labels"])
            if "show_ids" in payload:
                self.show_ids = bool(payload["show_ids"])
            if "show_trails" in payload:
                self.show_trails = bool(payload["show_trails"])

            reinit_tracker = False
            if "track_buffer" in payload:
                tb = max(1, min(120, int(payload["track_buffer"])))
                if tb != self.track_buffer:
                    self.track_buffer = tb
                    reinit_tracker = True
            if "match_thresh" in payload:
                mt = max(0.1, min(0.99, float(payload["match_thresh"])))
                if abs(mt - self.match_thresh) > 1e-4:
                    self.match_thresh = mt
                    reinit_tracker = True
            if reinit_tracker:
                self._tracker.max_frames_lost = self.track_buffer
                self._tracker.args.track_buffer = self.track_buffer
                self._tracker.args.match_thresh = self.match_thresh

    def set_recording(self, enabled: bool, output_format: str = "mp4") -> None:
        """Enable or disable explicit user-triggered recording."""
        with self.lock:
            fmt = output_format.lower().lstrip(".")
            if fmt in {"mp4", "avi"}:
                self.output_format = fmt
            if enabled == self.recording_enabled:
                return
            self.recording_enabled = enabled
            if not enabled:
                self._close_writers()
                logger.info(
                    "LIVE RECORDING PAUSED/STOPPED (%s, %d FRAMES)",
                    self.session_id[:8],
                    self.recorded_frames,
                )
            else:
                logger.info("LIVE RECORDING ENABLED (%s)", self.session_id[:8])

    def _ensure_writers(self, width: int, height: int) -> None:
        if self._raw_writer is not None and self._annotated_writer is not None:
            return
        settings = get_settings()
        settings.uploads_path.mkdir(parents=True, exist_ok=True)
        out_dir = settings.outputs_path / "videos"
        out_dir.mkdir(parents=True, exist_ok=True)

        fmt = self.output_format if self.output_format in {"mp4", "avi"} else "mp4"
        raw_name = make_unique_filename(f"webcam_raw_{self.session_id[:8]}.{fmt}", f".{fmt}")
        ann_name = make_unique_filename(f"webcam_ann_{self.session_id[:8]}.{fmt}", f".{fmt}")
        self.raw_video_path = resolve_safe_path(settings.uploads_path, raw_name)
        self.annotated_video_path = resolve_safe_path(out_dir, ann_name)

        fps = max(8.0, min(20.0, self.ema_fps if self.ema_fps >= 4.0 else 12.0))
        self._raw_writer = create_video_writer(self.raw_video_path, fmt, fps, (width, height))
        self._annotated_writer = create_video_writer(
            self.annotated_video_path, fmt, fps, (width, height)
        )

    def _close_writers(self) -> None:
        if self._raw_writer is not None:
            self._raw_writer.release()
            self._raw_writer = None
        if self._annotated_writer is not None:
            self._annotated_writer.release()
            self._annotated_writer = None

    def process_frame_bytes(self, jpeg_bytes: bytes) -> dict[str, Any]:
        """Decode one JPEG webcam frame, run inference/tracking, and return telemetry."""
        arr = np.frombuffer(jpeg_bytes, dtype=np.uint8)
        frame = cv2.imdecode(arr, cv2.IMREAD_COLOR)
        if frame is None or frame.size == 0:
            raise ValueError("Failed to decode webcam JPEG frame.")

        settings = get_settings()
        fh, fw = frame.shape[:2]
        tw, th = compute_target_size(fw, fh, max_width=settings.max_video_resolution_width)
        if fw != tw or fh != th:
            frame = cv2.resize(frame, (tw, th), interpolation=cv2.INTER_AREA)

        with self.lock:
            self.frame_width = tw
            self.frame_height = th
            now_perf = time.perf_counter()
            if self.last_frame_ts is not None:
                dt = max(0.005, now_perf - self.last_frame_ts)
                inst_fps = 1.0 / dt
                self.ema_fps = (
                    inst_fps if self.ema_fps == 0.0 else (0.7 * self.ema_fps + 0.3 * inst_fps)
                )
            self.last_frame_ts = now_perf

            detections: list[dict[str, Any]] = []
            inference_ms = 0.0
            elapsed_sec = round((datetime.now(UTC) - self.started_at).total_seconds(), 3)

            if self.mode == "detection":
                t0 = time.perf_counter()
                results = model_service.predict_image(
                    frame, conf=self.conf, imgsz=self.imgsz, classes=self.classes
                )
                inference_ms = round((time.perf_counter() - t0) * 1000.0, 2)
                self.inference_times_ms.append(inference_ms)
                detections = extract_detections_from_result(results[0]) if results else []
                self._record_detection_metrics(detections)

            elif self.mode == "tracking":
                t0 = time.perf_counter()
                # Run detector slightly lower than conf for ByteTrack second-stage matching
                det_conf = min(self.conf, 0.15)
                results = model_service.predict_image(
                    frame, conf=det_conf, imgsz=self.imgsz, classes=self.classes
                )
                boxes = getattr(results[0], "boxes", None) if results else None
                names = getattr(results[0], "names", {}) if results else {}

                if boxes is not None and len(boxes) > 0:
                    tracked = self._tracker.update(boxes.cpu().numpy(), img=frame)
                    for row in tracked:
                        x1, y1, x2, y2, tid, score, cls_idx, _ = row.tolist()
                        score_f = float(score)
                        if score_f < self.conf:
                            continue
                        cid = int(cls_idx)
                        track_id = int(tid)
                        cls_name = str(names.get(cid, f"class_{cid}"))
                        det = {
                            "class_id": cid,
                            "class_name": cls_name,
                            "confidence": round(score_f, 4),
                            "bbox": [
                                round(float(x1), 2),
                                round(float(y1), 2),
                                round(float(x2), 2),
                                round(float(y2), 2),
                            ],
                            "track_id": track_id,
                        }
                        detections.append(det)
                        self._update_track_state(det, elapsed_sec)
                else:
                    # Advance tracker state with empty detections so lost tracks age properly
                    has_boxes = results and getattr(results[0], "boxes", None) is not None
                    empty = results[0].boxes.cpu().numpy() if has_boxes else None
                    if empty is not None:
                        self._tracker.update(empty, img=frame)

                inference_ms = round((time.perf_counter() - t0) * 1000.0, 2)
                self.inference_times_ms.append(inference_ms)
                self._record_detection_metrics(detections)

            if self.recording_enabled:
                self._ensure_writers(tw, th)
                assert self._raw_writer is not None and self._annotated_writer is not None
                self._raw_writer.write(frame)
                annotated = draw_annotations(
                    frame,
                    detections,
                    show_boxes=self.show_boxes,
                    show_labels=self.show_labels,
                    show_ids=(self.mode == "tracking" and self.show_ids),
                    show_trails=(self.mode == "tracking" and self.show_trails),
                    trails=self.trails,
                )
                self._annotated_writer.write(annotated)
                self.recorded_frames += 1

            current_frame_idx = self.frame_index
            self.frame_index += 1

            trails_payload = (
                {
                    str(tid): [list(pt) for pt in pts]
                    for tid, pts in self.trails.items()
                    if len(pts) >= 2
                }
                if self.mode == "tracking" and self.show_trails
                else {}
            )

            track_rows = self._build_track_summaries(current_frame_idx)
            active_now = sum(1 for d in detections if d.get("track_id") is not None)

            return {
                "type": "frame_result",
                "session_id": self.session_id,
                "frame_index": current_frame_idx,
                "mode": self.mode,
                "inference_time_ms": inference_ms,
                "processing_fps": round(self.ema_fps, 1),
                "frame_width": tw,
                "frame_height": th,
                "detected_count": len(detections),
                "unique_tracked_count": len(self.tracks_state),
                "active_tracks": active_now,
                "detections": detections,
                "trails": trails_payload,
                "tracks": track_rows,
                "recording": {
                    "active": self.recording_enabled,
                    "recorded_frames": self.recorded_frames,
                },
            }

    def _record_detection_metrics(self, detections: list[dict[str, Any]]) -> None:
        for det in detections:
            self.total_detections += 1
            self.class_counts[det["class_name"]] += 1
            c = det["confidence"]
            self.confidences.append(c)
            if c < 0.25:
                self.confidence_buckets["0.00-0.25"] += 1
            elif c < 0.50:
                self.confidence_buckets["0.25-0.50"] += 1
            elif c < 0.75:
                self.confidence_buckets["0.50-0.75"] += 1
            else:
                self.confidence_buckets["0.75-1.00"] += 1

    def _update_track_state(self, det: dict[str, Any], elapsed_sec: float) -> None:
        tid = det["track_id"]
        x1, y1, x2, y2 = det["bbox"]
        cx = int(round((x1 + x2) / 2.0))
        cy = int(round((y1 + y2) / 2.0))
        pts = self.trails[tid]
        step_dist = math.hypot(cx - pts[-1][0], cy - pts[-1][1]) if pts else 0.0
        pts.append((cx, cy))

        if tid not in self.tracks_state:
            self.tracks_state[tid] = {
                "track_id": tid,
                "class_id": det["class_id"],
                "class_name": det["class_name"],
                "first_frame": self.frame_index,
                "last_frame": self.frame_index,
                "first_time_sec": elapsed_sec,
                "last_time_sec": elapsed_sec,
                "observation_count": 1,
                "conf_sum": det["confidence"],
                "trail_length_px": 0.0,
            }
        else:
            st = self.tracks_state[tid]
            st["last_frame"] = self.frame_index
            st["last_time_sec"] = elapsed_sec
            st["observation_count"] += 1
            st["conf_sum"] += det["confidence"]
            st["trail_length_px"] += step_dist
            st["class_id"] = det["class_id"]
            st["class_name"] = det["class_name"]

    def _build_track_summaries(self, current_frame_idx: int) -> list[dict[str, Any]]:
        rows: list[dict[str, Any]] = []
        for tid in sorted(self.tracks_state):
            st = self.tracks_state[tid]
            gap = current_frame_idx - st["last_frame"]
            if gap == 0:
                status = "active"
            elif gap <= self.track_buffer:
                status = "lost"
            else:
                status = "completed"
            obs = st["observation_count"]
            rows.append(
                {
                    "track_id": tid,
                    "class_id": st["class_id"],
                    "class_name": st["class_name"],
                    "first_frame": st["first_frame"],
                    "last_frame": st["last_frame"],
                    "first_time_sec": st["first_time_sec"],
                    "last_time_sec": st["last_time_sec"],
                    "duration_sec": round(max(0.0, st["last_time_sec"] - st["first_time_sec"]), 3),
                    "observation_count": obs,
                    "avg_confidence": round(st["conf_sum"] / obs, 4),
                    "status": status,
                    "trail_length_px": round(st["trail_length_px"], 1),
                }
            )
        return rows

    def finalize_and_save(self, save_to_history: bool = True) -> dict[str, Any] | None:
        """Release writers and optionally persist live session summary, metadata, and videos."""
        with self.lock:
            self._close_writers()
            if self.finalized:
                return None
            self.finalized = True

            has_media = bool(
                self.recorded_frames > 0
                and self.annotated_video_path
                and self.annotated_video_path.exists()
            )
            has_activity = self.total_detections > 0 or has_media
            if not save_to_history or not has_activity:
                if self.raw_video_path and self.raw_video_path.exists():
                    self.raw_video_path.unlink(missing_ok=True)
                if self.annotated_video_path and self.annotated_video_path.exists():
                    self.annotated_video_path.unlink(missing_ok=True)
                return None

            completed_at = datetime.now(UTC)
            duration_sec = round(max(0.001, (completed_at - self.started_at).total_seconds()), 3)
            avg_conf = (
                round(sum(self.confidences) / len(self.confidences), 4)
                if self.confidences
                else None
            )
            avg_inf_ms = (
                round(sum(self.inference_times_ms) / len(self.inference_times_ms), 2)
                if self.inference_times_ms
                else 0.0
            )
            track_rows = self._build_track_summaries(max(0, self.frame_index - 1))
            active_tracks = sum(1 for t in track_rows if t["status"] == "active")
            lost_tracks = sum(1 for t in track_rows if t["status"] == "lost")
            completed_tracks = sum(1 for t in track_rows if t["status"] == "completed")

            session_factory = get_session_factory()
            db = session_factory()
            try:
                app_settings = get_or_create_settings(db)
                reports_dir = resolve_output_dir(app_settings.output_directory) / "reports"
                reports_dir.mkdir(parents=True, exist_ok=True)

                json_name = make_unique_filename(f"webcam_{self.session_id[:8]}.json", ".json")
                json_path = resolve_safe_path(reports_dir, json_name)
                proc_type = (
                    "live_camera_tracking"
                    if (self.mode == "tracking" or len(track_rows) > 0)
                    else "live_camera_detection"
                )
                json_payload = {
                    "session_id": self.session_id,
                    "processing_type": proc_type,
                    "processed_frames": self.frame_index,
                    "recorded_frames": self.recorded_frames,
                    "duration_seconds": duration_sec,
                    "avg_processing_fps": round(self.ema_fps, 2),
                    "avg_inference_time_ms": avg_inf_ms,
                    "total_detections": self.total_detections,
                    "unique_tracked_count": len(track_rows),
                    "avg_confidence": avg_conf,
                    "class_counts": dict(self.class_counts),
                    "confidence_buckets": self.confidence_buckets,
                    "tracks": track_rows,
                }
                json_path.write_text(json.dumps(json_payload, indent=2), encoding="utf-8")

                csv_name = make_unique_filename(f"webcam_{self.session_id[:8]}.csv", ".csv")
                csv_path = resolve_safe_path(reports_dir, csv_name)
                with csv_path.open("w", newline="", encoding="utf-8") as fp:
                    writer = csv.writer(fp)
                    if track_rows:
                        writer.writerow(
                            [
                                "track_id",
                                "class_name",
                                "first_frame",
                                "last_frame",
                                "duration_sec",
                                "observation_count",
                                "avg_confidence",
                                "status",
                                "trail_length_px",
                            ]
                        )
                        for t in track_rows:
                            writer.writerow(
                                [
                                    t["track_id"],
                                    t["class_name"],
                                    t["first_frame"],
                                    t["last_frame"],
                                    t["duration_sec"],
                                    t["observation_count"],
                                    t["avg_confidence"],
                                    t["status"],
                                    t["trail_length_px"],
                                ]
                            )
                    else:
                        writer.writerow(["class_name", "detection_count"])
                        for cls_name, cnt in self.class_counts.most_common():
                            writer.writerow([cls_name, cnt])

                job_id = uuid.uuid4().hex
                job = ProcessingJob(
                    id=job_id,
                    input_filename=f"webcam_session_{self.session_id[:8]}.{self.output_format}",
                    input_path=(
                        str(self.raw_video_path)
                        if (self.raw_video_path and self.raw_video_path.exists())
                        else str(json_path)
                    ),
                    media_type="video",
                    processing_type=proc_type,
                    status="completed",
                    created_at=self.created_at,
                    started_at=self.started_at,
                    completed_at=completed_at,
                    duration_seconds=duration_sec,
                    total_frames=self.recorded_frames or self.frame_index,
                    processed_frames=self.recorded_frames or self.frame_index,
                    progress_percent=100.0,
                    processing_fps=round(self.ema_fps, 2) if self.ema_fps > 0 else None,
                    source_width=self.frame_width or None,
                    source_height=self.frame_height or None,
                    source_fps=round(self.ema_fps, 2) if self.ema_fps > 0 else 12.0,
                    source_duration_sec=duration_sec,
                    file_size_bytes=(
                        self.annotated_video_path.stat().st_size
                        if (self.annotated_video_path and self.annotated_video_path.exists())
                        else json_path.stat().st_size
                    ),
                    detection_count=self.total_detections,
                    unique_tracked_count=len(track_rows),
                    avg_confidence=avg_conf,
                    output_media_path=(
                        str(self.annotated_video_path)
                        if (self.annotated_video_path and self.annotated_video_path.exists())
                        else None
                    ),
                    output_json_path=str(json_path),
                    output_csv_path=str(csv_path),
                    config_json={
                        "mode": self.mode,
                        "conf": self.conf,
                        "imgsz": self.imgsz,
                        "classes": self.classes,
                        "track_buffer": self.track_buffer,
                        "match_thresh": self.match_thresh,
                    },
                    summary_json={
                        "class_counts": dict(self.class_counts),
                        "confidence_buckets": self.confidence_buckets,
                        "inference_time_ms": avg_inf_ms,
                        "active_tracks": active_tracks,
                        "lost_tracks": lost_tracks,
                        "completed_tracks": completed_tracks,
                    },
                )
                db.add(job)
                for t in track_rows:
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
                logger.info(
                    "LIVE SESSION SAVED: %s | JOB=%s | DET=%d | TRACKS=%d",
                    self.session_id[:8],
                    job_id[:8],
                    self.total_detections,
                    len(track_rows),
                )
                return {"job_id": job_id, **json_payload}
            finally:
                db.close()


class LiveSessionRegistry:
    """Thread-safe registry managing active WebSocket camera sessions."""

    def __init__(self) -> None:
        self._lock = Lock()
        self._sessions: dict[str, LiveCameraSession] = {}

    def get_or_create(self, session_id: str) -> LiveCameraSession:
        with self._lock:
            if session_id not in self._sessions:
                self._sessions[session_id] = LiveCameraSession(session_id)
            return self._sessions[session_id]

    def get(self, session_id: str) -> LiveCameraSession | None:
        with self._lock:
            return self._sessions.get(session_id)

    def remove(self, session_id: str) -> LiveCameraSession | None:
        with self._lock:
            return self._sessions.pop(session_id, None)

    def active_count(self) -> int:
        with self._lock:
            return len(self._sessions)


live_registry = LiveSessionRegistry()
