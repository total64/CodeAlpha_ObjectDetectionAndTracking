"""Tests for Phase 3: ModelService and YOLO26n image detection pipeline."""

from pathlib import Path

import cv2
import numpy as np
import pytest
import ultralytics

from backend.app.services.detection.image_detection import (
    ImageProcessingError,
    run_image_detection,
)
from backend.app.services.detection.model_service import ModelLoadError, model_service


def _sample_image_path(tmp_path: Path) -> Path:
    assets_dir = Path(ultralytics.__file__).resolve().parent / "assets"
    for candidate in ("bus.jpg", "zidane.jpg"):
        p = assets_dir / candidate
        if p.exists():
            return p
    # Fallback synthetic image if package assets are absent
    img = np.full((480, 640, 3), 120, dtype=np.uint8)
    cv2.rectangle(img, (100, 100), (300, 400), (200, 180, 50), -1)
    out = tmp_path / "synthetic.jpg"
    cv2.imwrite(str(out), img)
    return out


def test_model_service_loads_yolo26n():
    status = model_service.load_model("yolo26n.pt")
    assert status["loaded"] is True
    assert status["name"] == "yolo26n.pt"
    assert status["device"] == "cpu"
    assert status["class_count"] == 80


def test_model_service_rejects_invalid_and_traversal_paths():
    with pytest.raises(ModelLoadError):
        model_service.load_model("../secret.pt")
    with pytest.raises(ModelLoadError):
        model_service.load_model("nonexistent_model.pt")
    with pytest.raises(ModelLoadError):
        model_service.load_model("not_weights.txt")


def test_image_detection_end_to_end(tmp_path: Path):
    img_path = _sample_image_path(tmp_path)
    out_dir = tmp_path / "outputs"

    result = run_image_detection(
        img_path,
        conf=0.25,
        imgsz=640,
        show_boxes=True,
        show_labels=True,
        save_output=True,
        output_dir=out_dir,
    )

    assert result["width"] > 0
    assert result["height"] > 0
    assert result["inference_time_ms"] > 0
    assert result["output_image_path"] is not None
    assert Path(result["output_image_path"]).exists()
    assert result["output_json_path"] is not None
    assert Path(result["output_json_path"]).exists()
    if img_path.name in {"bus.jpg", "zidane.jpg"}:
        assert result["detection_count"] >= 1
        for det in result["detections"]:
            assert 0.25 <= det["confidence"] <= 1.0
            assert len(det["bbox"]) == 4


def test_image_detection_class_filtering(tmp_path: Path):
    img_path = _sample_image_path(tmp_path)
    if img_path.name not in {"bus.jpg", "zidane.jpg"}:
        pytest.skip("Ultralytics sample asset not present")

    # Class 0 is 'person' in COCO
    result = run_image_detection(
        img_path,
        conf=0.25,
        imgsz=640,
        classes=[0],
        save_output=False,
    )
    assert all(det["class_id"] == 0 for det in result["detections"])


def test_image_detection_corrupted_file_raises(tmp_path: Path):
    bad_img = tmp_path / "corrupt.jpg"
    bad_img.write_bytes(b"not-a-valid-jpeg-file")
    with pytest.raises(ImageProcessingError):
        run_image_detection(bad_img, save_output=False)
