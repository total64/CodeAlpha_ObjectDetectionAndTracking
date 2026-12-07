"""Sequential CPU-optimized video object detection pipeline."""

import csv
import json
import time
from collections import Counter
from collections.abc import Callable
from pathlib import Path
from threading import Event
from typing import Any

import cv2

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

logger = get_logger("video_detection")

ProgressCallback = Callable[[int, int, float, float], None]


def run_video_detection(
    input_path: Path,
    *,
    conf: float = 0.25,
    imgsz: int = 640,
    classes: list[int] | None = None,
    show_boxes: bool = True,
    show_labels: bool = True,
    output_format: str = "mp4",
    save_output: bool = True,
    output_dir: Path | None = None,
    cancel_event: Event | None = None,
    progress_callback: ProgressCallback | None = None,
) -> dict[str, Any]:
    """Process a prerecorded video frame-by-frame for YOLO26n detection."""
    settings = get_settings()
    meta = inspect_video(input_path)
    target_size = compute_target_size(
        meta.width, meta.height, max_width=settings.max_video_resolution_width
    )

    fmt = output_format.lower().lstrip(".")
    if fmt not in {"mp4", "avi"}:
        fmt = "mp4"

    output_video_path: Path | None = None
    output_json_path: Path | None = None
    output_csv_path: Path | None = None
    writer: cv2.VideoWriter | None = None

    if save_output:
        vid_dir = output_dir or (settings.outputs_path / "videos")
        vid_dir.mkdir(parents=True, exist_ok=True)
        out_name = make_unique_filename(f"det_{input_path.stem}.{fmt}", f".{fmt}")
        output_video_path = resolve_safe_path(vid_dir, out_name)
        writer = create_video_writer(output_video_path, fmt, meta.fps, target_size)

    cap = cv2.VideoCapture(str(input_path))
    if not cap.isOpened():
        if writer is not None:
            writer.release()
        raise VideoProcessingError("Unable to open video capture for detection.")

    class_counts: Counter[str] = Counter()
    confidences: list[float] = []
    confidence_buckets = {"0.00-0.25": 0, "0.25-0.50": 0, "0.50-0.75": 0, "0.75-1.00": 0}
    total_detections = 0
    processed_frames = 0
    cancelled = False
    start_time = time.perf_counter()

    try:
        while True:
            if cancel_event is not None and cancel_event.is_set():
                cancelled = True
                break

            ret, frame = cap.read()
            if not ret or frame is None:
                break

            resized = resize_frame_if_needed(frame, target_size)
            results = model_service.predict_image(
                resized, conf=conf, imgsz=imgsz, classes=classes
            )
            frame_dets = extract_detections_from_result(results[0]) if results else []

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

            if writer is not None:
                annotated = draw_annotations(
                    resized,
                    frame_dets,
                    show_boxes=show_boxes,
                    show_labels=show_labels,
                    show_ids=False,
                    show_trails=False,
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

    duration_sec = round(max(0.001, time.perf_counter() - start_time), 3)
    avg_fps = round(processed_frames / duration_sec, 2) if processed_frames > 0 else 0.0
    avg_inf_ms = round(1000.0 / avg_fps, 1) if avg_fps > 0 else 0.0
    avg_conf = round(sum(confidences) / len(confidences), 4) if confidences else None

    if cancelled:
        if output_video_path and output_video_path.exists():
            output_video_path.unlink(missing_ok=True)
        logger.info("VIDEO DETECTION CANCELLED: %s at frame %d", input_path.name, processed_frames)
        return {
            "cancelled": True,
            "processed_frames": processed_frames,
            "total_frames": meta.frame_count or processed_frames,
            "duration_seconds": duration_sec,
            "processing_fps": avg_fps,
        }

    if save_output:
        reports_dir = settings.outputs_path / "reports"
        reports_dir.mkdir(parents=True, exist_ok=True)
        json_name = make_unique_filename(f"vdet_{input_path.stem}.json", ".json")
        output_json_path = resolve_safe_path(reports_dir, json_name)
        report_payload = {
            "input_filename": input_path.name,
            "processed_frames": processed_frames,
            "source_width": meta.width,
            "source_height": meta.height,
            "output_width": target_size[0],
            "output_height": target_size[1],
            "source_fps": meta.fps,
            "duration_seconds": duration_sec,
            "processing_fps": avg_fps,
            "total_detections": total_detections,
            "avg_confidence": avg_conf,
            "class_counts": dict(class_counts),
            "confidence_buckets": confidence_buckets,
        }
        output_json_path.write_text(json.dumps(report_payload, indent=2), encoding="utf-8")

        csv_name = make_unique_filename(f"vdet_{input_path.stem}.csv", ".csv")
        output_csv_path = resolve_safe_path(reports_dir, csv_name)
        with output_csv_path.open("w", newline="", encoding="utf-8") as fp:
            csv_writer = csv.writer(fp)
            csv_writer.writerow(["class_name", "detection_count"])
            for cls_name, cnt in sorted(class_counts.items(), key=lambda x: (-x[1], x[0])):
                csv_writer.writerow([cls_name, cnt])

    logger.info(
        "VIDEO DETECTION COMPLETE: %s | %d FRAMES | %d DETECTIONS | %.2f FPS",
        input_path.name,
        processed_frames,
        total_detections,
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
        "avg_confidence": avg_conf,
        "class_counts": dict(class_counts),
        "confidence_buckets": confidence_buckets,
        "output_video_path": str(output_video_path) if output_video_path else None,
        "output_json_path": str(output_json_path) if output_json_path else None,
        "output_csv_path": str(output_csv_path) if output_csv_path else None,
    }
