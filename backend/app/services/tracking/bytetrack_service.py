"""Multi-object tracking pipeline powered by YOLO26n + Ultralytics ByteTrack."""

import csv
import json
import math
import time
import uuid
from collections import Counter, defaultdict, deque
from collections.abc import Callable
from pathlib import Path
from threading import Event
from typing import Any

import cv2
import yaml

from backend.app.core.config import get_settings
from backend.app.core.logging_config import get_logger
from backend.app.core.security import make_unique_filename, resolve_safe_path
from backend.app.services.detection.image_detection import extract_detections_from_result
from backend.app.services.detection.model_service import model_service
from backend.app.utils.drawing import draw_annotations
from backend.app.utils.video import (
    VideoProcessingError,
    compute_target_size,
    create_video_writer,
    inspect_video,
    resize_frame_if_needed,
)

logger = get_logger("bytetrack_service")

ProgressCallback = Callable[[int, int, float, float], None]


def _write_tracker_config(
    temp_dir: Path,
    *,
    track_buffer: int,
    match_thresh: float,
    track_high_thresh: float,
) -> Path:
    """Write a temporary validated ByteTrack YAML configuration file."""
    temp_dir.mkdir(parents=True, exist_ok=True)
    cfg_path = temp_dir / f"bytetrack_{uuid.uuid4().hex[:10]}.yaml"
    cfg = {
        "tracker_type": "bytetrack",
        "track_high_thresh": round(float(track_high_thresh), 4),
        "track_low_thresh": 0.1,
        "new_track_thresh": round(float(track_high_thresh), 4),
        "track_buffer": int(track_buffer),
        "match_thresh": round(float(match_thresh), 4),
        "fuse_score": True,
    }
    cfg_path.write_text(yaml.safe_dump(cfg, sort_keys=False), encoding="utf-8")
    return cfg_path


def run_video_tracking(
    input_path: Path,
    *,
    conf: float = 0.25,
    imgsz: int = 640,
    classes: list[int] | None = None,
    tracker_type: str = "bytetrack",
    track_buffer: int = 30,
    match_thresh: float = 0.8,
    track_high_thresh: float = 0.25,
    show_boxes: bool = True,
    show_labels: bool = True,
    show_ids: bool = True,
    show_trails: bool = True,
    trail_length: int = 35,
    output_format: str = "mp4",
    save_output: bool = True,
    output_dir: Path | None = None,
    cancel_event: Event | None = None,
    progress_callback: ProgressCallback | None = None,
) -> dict[str, Any]:
    """Run persistent ByteTrack multi-object tracking across sequential video frames."""
    if tracker_type.lower() != "bytetrack":
        raise ValueError(f"Unsupported tracker '{tracker_type}'. Only 'bytetrack' is integrated.")

    settings = get_settings()
    meta = inspect_video(input_path)
    target_size = compute_target_size(
        meta.width, meta.height, max_width=settings.max_video_resolution_width
    )

    fmt = output_format.lower().lstrip(".")
    if fmt not in {"mp4", "avi"}:
        fmt = "mp4"

    tracker_yaml = _write_tracker_config(
        settings.temp_path,
        track_buffer=track_buffer,
        match_thresh=match_thresh,
        track_high_thresh=track_high_thresh,
    )

    output_video_path: Path | None = None
    output_json_path: Path | None = None
    output_csv_path: Path | None = None
    writer: cv2.VideoWriter | None = None

    if save_output:
        vid_dir = output_dir or (settings.outputs_path / "videos")
        vid_dir.mkdir(parents=True, exist_ok=True)
        out_name = make_unique_filename(f"trk_{input_path.stem}.{fmt}", f".{fmt}")
        output_video_path = resolve_safe_path(vid_dir, out_name)
        writer = create_video_writer(output_video_path, fmt, meta.fps, target_size)

    cap = cv2.VideoCapture(str(input_path))
    if not cap.isOpened():
        if writer is not None:
            writer.release()
        tracker_yaml.unlink(missing_ok=True)
        raise VideoProcessingError("Unable to open video capture for tracking.")

    trails: dict[int, deque[tuple[int, int]]] = defaultdict(lambda: deque(maxlen=trail_length))
    tracks_state: dict[int, dict[str, Any]] = {}
    class_counts: Counter[str] = Counter()
    confidences: list[float] = []
    confidence_buckets = {"0.00-0.25": 0, "0.25-0.50": 0, "0.50-0.75": 0, "0.75-1.00": 0}
    total_detections = 0
    processed_frames = 0
    cancelled = False
    start_time = time.perf_counter()

    # Reset tracker state once at the start of a new video, never per frame
    model_service.reset_tracker()

    try:
        while True:
            if cancel_event is not None and cancel_event.is_set():
                cancelled = True
                break

            ret, frame = cap.read()
            if not ret or frame is None:
                break

            resized = resize_frame_if_needed(frame, target_size)
            results = model_service.track_frame(
                resized,
                conf=conf,
                imgsz=imgsz,
                classes=classes,
                tracker_cfg=str(tracker_yaml),
            )
            frame_dets = extract_detections_from_result(results[0]) if results else []
            frame_time_sec = round(processed_frames / meta.fps, 3) if meta.fps > 0 else 0.0

            for det in frame_dets:
                total_detections += 1
                class_counts[det["class_name"]] += 1
                c = det["confidence"]
                confidences.append(c)
                if c < 0.25:
                    confidence_buckets["0.00-0.25"] += 1
                elif c < 0.50:
                    confidence_buckets["0.25-0.50"] += 1
                elif c < 0.75:
                    confidence_buckets["0.50-0.75"] += 1
                else:
                    confidence_buckets["0.75-1.00"] += 1

                tid = det.get("track_id")
                if tid is not None:
                    x1, y1, x2, y2 = det["bbox"]
                    cx = int(round((x1 + x2) / 2.0))
                    cy = int(round((y1 + y2) / 2.0))
                    trail_pts = trails[tid]
                    step_dist = 0.0
                    if trail_pts:
                        px, py = trail_pts[-1]
                        step_dist = math.hypot(cx - px, cy - py)
                    trail_pts.append((cx, cy))

                    if tid not in tracks_state:
                        tracks_state[tid] = {
                            "track_id": tid,
                            "class_id": det["class_id"],
                            "class_name": det["class_name"],
                            "first_frame": processed_frames,
                            "last_frame": processed_frames,
                            "first_time_sec": frame_time_sec,
                            "last_time_sec": frame_time_sec,
                            "observation_count": 1,
                            "conf_sum": c,
                            "trail_length_px": 0.0,
                        }
                    else:
                        st = tracks_state[tid]
                        st["last_frame"] = processed_frames
                        st["last_time_sec"] = frame_time_sec
                        st["observation_count"] += 1
                        st["conf_sum"] += c
                        st["trail_length_px"] += step_dist
                        st["class_id"] = det["class_id"]
                        st["class_name"] = det["class_name"]

            if writer is not None:
                annotated = draw_annotations(
                    resized,
                    frame_dets,
                    show_boxes=show_boxes,
                    show_labels=show_labels,
                    show_ids=show_ids,
                    show_trails=show_trails,
                    trails=trails,
                )
                writer.write(annotated)

            processed_frames += 1
            should_report = processed_frames % 3 == 0 or processed_frames == meta.frame_count
            if progress_callback and should_report:
                elapsed = max(0.001, time.perf_counter() - start_time)
                cur_fps = round(processed_frames / elapsed, 2)
                pct = (
                    min(99.0, round((processed_frames / meta.frame_count) * 100.0, 1))
                    if meta.frame_count > 0
                    else 0.0
                )
                progress_callback(processed_frames, meta.frame_count, pct, cur_fps)
    finally:
        cap.release()
        if writer is not None:
            writer.release()
        tracker_yaml.unlink(missing_ok=True)
        model_service.reset_tracker()

    duration_sec = round(max(0.001, time.perf_counter() - start_time), 3)
    avg_fps = round(processed_frames / duration_sec, 2) if processed_frames > 0 else 0.0
    avg_inf_ms = round(1000.0 / avg_fps, 1) if avg_fps > 0 else 0.0
    avg_conf = round(sum(confidences) / len(confidences), 4) if confidences else None

    if cancelled:
        if output_video_path and output_video_path.exists():
            output_video_path.unlink(missing_ok=True)
        logger.info("VIDEO TRACKING CANCELLED: %s at frame %d", input_path.name, processed_frames)
        return {
            "cancelled": True,
            "processed_frames": processed_frames,
            "total_frames": meta.frame_count or processed_frames,
            "duration_seconds": duration_sec,
            "processing_fps": avg_fps,
        }

    final_frame_idx = max(0, processed_frames - 1)
    track_summaries: list[dict[str, Any]] = []
    active_count = 0
    lost_count = 0
    completed_count = 0

    for tid in sorted(tracks_state):
        st = tracks_state[tid]
        frames_since_seen = final_frame_idx - st["last_frame"]
        if frames_since_seen == 0:
            t_status = "active"
            active_count += 1
        elif frames_since_seen <= track_buffer:
            t_status = "lost"
            lost_count += 1
        else:
            t_status = "completed"
            completed_count += 1

        obs = st["observation_count"]
        dur = round(max(0.0, st["last_time_sec"] - st["first_time_sec"]), 3)
        track_summaries.append(
            {
                "track_id": tid,
                "class_id": st["class_id"],
                "class_name": st["class_name"],
                "first_frame": st["first_frame"],
                "last_frame": st["last_frame"],
                "first_time_sec": st["first_time_sec"],
                "last_time_sec": st["last_time_sec"],
                "duration_sec": dur,
                "observation_count": obs,
                "avg_confidence": round(st["conf_sum"] / obs, 4),
                "status": t_status,
                "trail_length_px": round(st["trail_length_px"], 1),
            }
        )

    if save_output:
        reports_dir = settings.outputs_path / "reports"
        reports_dir.mkdir(parents=True, exist_ok=True)
        json_name = make_unique_filename(f"trk_{input_path.stem}.json", ".json")
        output_json_path = resolve_safe_path(reports_dir, json_name)
        report_payload = {
            "input_filename": input_path.name,
            "tracker": "bytetrack",
            "processed_frames": processed_frames,
            "source_width": meta.width,
            "source_height": meta.height,
            "output_width": target_size[0],
            "output_height": target_size[1],
            "source_fps": meta.fps,
            "duration_seconds": duration_sec,
            "processing_fps": avg_fps,
            "total_detections": total_detections,
            "unique_tracked_count": len(track_summaries),
            "active_tracks": active_count,
            "lost_tracks": lost_count,
            "completed_tracks": completed_count,
            "avg_confidence": avg_conf,
            "class_counts": dict(class_counts),
            "confidence_buckets": confidence_buckets,
            "tracks": track_summaries,
        }
        output_json_path.write_text(json.dumps(report_payload, indent=2), encoding="utf-8")

        csv_name = make_unique_filename(f"trk_{input_path.stem}.csv", ".csv")
        output_csv_path = resolve_safe_path(reports_dir, csv_name)
        with output_csv_path.open("w", newline="", encoding="utf-8") as fp:
            csv_writer = csv.writer(fp)
            csv_writer.writerow(
                [
                    "track_id",
                    "class_name",
                    "first_frame",
                    "last_frame",
                    "first_time_sec",
                    "last_time_sec",
                    "duration_sec",
                    "observation_count",
                    "avg_confidence",
                    "status",
                    "trail_length_px",
                ]
            )
            for t in track_summaries:
                csv_writer.writerow(
                    [
                        t["track_id"],
                        t["class_name"],
                        t["first_frame"],
                        t["last_frame"],
                        t["first_time_sec"],
                        t["last_time_sec"],
                        t["duration_sec"],
                        t["observation_count"],
                        t["avg_confidence"],
                        t["status"],
                        t["trail_length_px"],
                    ]
                )

    logger.info(
        "BYTETRACK COMPLETE: %s | %d FRAMES | %d UNIQUE TRACKS | %.2f FPS",
        input_path.name,
        processed_frames,
        len(track_summaries),
        avg_fps,
    )

    return {
        "cancelled": False,
        "source_width": meta.width,
        "source_height": meta.height,
        "output_width": target_size[0],
        "output_height": target_size[1],
        "source_fps": meta.fps,
        "source_duration_sec": meta.duration_sec,
        "file_size_bytes": meta.file_size_bytes,
        "processed_frames": processed_frames,
        "total_frames": meta.frame_count or processed_frames,
        "duration_seconds": duration_sec,
        "processing_fps": avg_fps,
        "avg_inference_ms": avg_inf_ms,
        "detection_count": total_detections,
        "unique_tracked_count": len(track_summaries),
        "active_tracks": active_count,
        "lost_tracks": lost_count,
        "completed_tracks": completed_count,
        "avg_confidence": avg_conf,
        "class_counts": dict(class_counts),
        "confidence_buckets": confidence_buckets,
        "tracks": track_summaries,
        "output_video_path": str(output_video_path) if output_video_path else None,
        "output_json_path": str(output_json_path) if output_json_path else None,
        "output_csv_path": str(output_csv_path) if output_csv_path else None,
    }
