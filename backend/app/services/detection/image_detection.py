"""Image object detection service using YOLO26n on CPU."""

import csv
import json
import time
from collections import Counter
from pathlib import Path
from typing import Any

import cv2

from backend.app.core.config import get_settings
from backend.app.core.logging_config import get_logger
from backend.app.core.security import make_unique_filename, resolve_safe_path
from backend.app.services.detection.model_service import model_service
from backend.app.utils.drawing import draw_annotations

logger = get_logger("image_detection")


class ImageProcessingError(RuntimeError):
    """Raised when an uploaded image cannot be decoded or processed."""


def extract_detections_from_result(result) -> list[dict[str, Any]]:
    """Convert an Ultralytics Results object into structured detection dicts."""
    detections: list[dict[str, Any]] = []
    boxes = getattr(result, "boxes", None)
    if boxes is None or len(boxes) == 0:
        return detections

    names = getattr(result, "names", {}) or {}
    xyxy_list = boxes.xyxy.cpu().tolist()
    conf_list = boxes.conf.cpu().tolist()
    cls_list = boxes.cls.cpu().tolist()
    id_list = boxes.id.int().cpu().tolist() if getattr(boxes, "id", None) is not None else None

    for idx, (coords, conf, cls_idx) in enumerate(zip(xyxy_list, conf_list, cls_list, strict=True)):
        cid = int(cls_idx)
        track_id = int(id_list[idx]) if id_list is not None else None
        detections.append(
            {
                "class_id": cid,
                "class_name": str(names.get(cid, f"class_{cid}")),
                "confidence": round(float(conf), 4),
                "bbox": [round(float(v), 2) for v in coords],
                "track_id": track_id,
            }
        )
    return detections


def run_image_detection(
    input_path: Path,
    *,
    conf: float = 0.25,
    imgsz: int = 640,
    classes: list[int] | None = None,
    show_boxes: bool = True,
    show_labels: bool = True,
    save_output: bool = True,
    output_dir: Path | None = None,
    allow_overwrite: bool = False,
) -> dict[str, Any]:
    """Read image from disk, run YOLO26n detection, optionally save annotated image and JSON."""
    if not input_path.exists() or not input_path.is_file():
        raise ImageProcessingError(f"Input image not found: {input_path.name}")

    image = cv2.imread(str(input_path))
    if image is None or image.size == 0:
        raise ImageProcessingError(
            "Unable to decode image file. It may be corrupted or in an unsupported encoding."
        )

    height, width = image.shape[:2]
    start_time = time.perf_counter()
    results = model_service.predict_image(image, conf=conf, imgsz=imgsz, classes=classes)
    elapsed_sec = time.perf_counter() - start_time

    detections = extract_detections_from_result(results[0]) if results else []
    class_counts = dict(Counter(d["class_name"] for d in detections))
    avg_conf = (
        round(sum(d["confidence"] for d in detections) / len(detections), 4)
        if detections
        else None
    )

    output_image_path: Path | None = None
    output_json_path: Path | None = None
    output_csv_path: Path | None = None

    if save_output:
        settings = get_settings()
        base_out = output_dir or (settings.outputs_path / "images")
        base_out.mkdir(parents=True, exist_ok=True)
        annotated = draw_annotations(
            image,
            detections,
            show_boxes=show_boxes,
            show_labels=show_labels,
            show_ids=False,
            show_trails=False,
        )

        suffix = input_path.suffix.lower()
        out_ext = suffix if suffix in {".jpg", ".jpeg", ".png"} else ".jpg"
        out_name = make_unique_filename(f"det_{input_path.stem}{out_ext}", out_ext)
        candidate = resolve_safe_path(base_out, out_name)
        if candidate.exists() and not allow_overwrite:
            candidate = resolve_safe_path(base_out, make_unique_filename(out_name, out_ext))

        ok = cv2.imwrite(str(candidate), annotated)
        if not ok:
            raise ImageProcessingError("Failed to write annotated output image to disk.")
        output_image_path = candidate

        reports_dir = settings.outputs_path / "reports"
        reports_dir.mkdir(parents=True, exist_ok=True)
        json_name = make_unique_filename(f"det_{input_path.stem}.json", ".json")
        output_json_path = resolve_safe_path(reports_dir, json_name)
        payload = {
            "input_filename": input_path.name,
            "width": width,
            "height": height,
            "inference_time_ms": round(elapsed_sec * 1000, 2),
            "detection_count": len(detections),
            "class_counts": class_counts,
            "detections": detections,
        }
        output_json_path.write_text(json.dumps(payload, indent=2), encoding="utf-8")

        csv_name = make_unique_filename(f"det_{input_path.stem}.csv", ".csv")
        output_csv_path = resolve_safe_path(reports_dir, csv_name)
        with output_csv_path.open("w", newline="", encoding="utf-8") as fp:
            csv_writer = csv.writer(fp)
            csv_writer.writerow(["class_id", "class_name", "confidence", "x1", "y1", "x2", "y2"])
            for det in detections:
                csv_writer.writerow(
                    [
                        det["class_id"],
                        det["class_name"],
                        det["confidence"],
                        *det["bbox"],
                    ]
                )

    logger.info(
        "IMAGE DETECTED: %s | %d OBJECTS | %.1f ms",
        input_path.name,
        len(detections),
        elapsed_sec * 1000,
    )

    return {
        "width": width,
        "height": height,
        "inference_time_ms": round(elapsed_sec * 1000, 2),
        "duration_seconds": round(elapsed_sec, 4),
        "detection_count": len(detections),
        "avg_confidence": avg_conf,
        "class_counts": class_counts,
        "detections": detections,
        "output_image_path": str(output_image_path) if output_image_path else None,
        "output_json_path": str(output_json_path) if output_json_path else None,
        "output_csv_path": str(output_csv_path) if output_csv_path else None,
    }
