"""Phase 6 API & integration tests covering all endpoints, exports, and error handling."""

import time
from pathlib import Path

import cv2
import numpy as np
import pytest
import ultralytics

from backend.app.utils.video import create_video_writer


def _get_bus_bytes(tmp_path: Path) -> bytes:
    assets_dir = Path(ultralytics.__file__).resolve().parent / "assets"
    bus = assets_dir / "bus.jpg"
    if bus.exists():
        return bus.read_bytes()
    img = np.full((320, 320, 3), 100, dtype=np.uint8)
    p = tmp_path / "fallback.jpg"
    cv2.imwrite(str(p), img)
    return p.read_bytes()


def _make_tracking_video_bytes(tmp_path: Path) -> bytes:
    assets_dir = Path(ultralytics.__file__).resolve().parent / "assets"
    bus = assets_dir / "bus.jpg"
    if not bus.exists():
        pytest.skip("Ultralytics bus.jpg asset not found")
    src = cv2.imread(str(bus))
    patch = cv2.resize(src, (320, 240))
    out = tmp_path / "api_track.mp4"
    writer = create_video_writer(out, "mp4", 10.0, (480, 360))
    try:
        for i in range(6):
            frame = np.full((360, 480, 3), 20, dtype=np.uint8)
            x = 10 + i * 22
            frame[60:300, x : x + 320] = patch
            writer.write(frame)
    finally:
        writer.release()
    return out.read_bytes()


def test_models_and_settings_endpoints(client):
    res = client.get("/api/v1/models")
    assert res.status_code == 200
    assert res.json()["loaded"] is True
    assert res.json()["class_count"] == 80

    cls_res = client.get("/api/v1/models/classes")
    assert cls_res.status_code == 200
    assert cls_res.json()["count"] == 80

    bad_load = client.post("/api/v1/models/load", json={"model_name": "../bad.pt"})
    assert bad_load.status_code == 400

    s_res = client.get("/api/v1/settings")
    assert s_res.status_code == 200
    s = s_res.json()
    s["default_confidence"] = 0.4
    s["default_image_size"] = 480
    upd = client.put("/api/v1/settings", json=s)
    assert upd.status_code == 200
    assert upd.json()["default_confidence"] == 0.4
    assert upd.json()["default_image_size"] == 480

    rst = client.post("/api/v1/settings/reset")
    assert rst.status_code == 200
    assert rst.json()["default_confidence"] == 0.25


def test_image_detection_api_and_exports(client, tmp_path: Path):
    img_bytes = _get_bus_bytes(tmp_path)
    res = client.post(
        "/api/v1/detect/image",
        files={"file": ("bus.jpg", img_bytes, "image/jpeg")},
        data={"conf": "0.25", "imgsz": "640", "show_boxes": "true", "show_labels": "true"},
    )
    assert res.status_code == 201
    job = res.json()
    assert job["status"] == "completed"
    assert job["detection_count"] >= 1
    assert job["has_output_media"] is True
    assert job["has_output_json"] is True
    assert job["has_output_csv"] is True

    # Verify media & exports work
    assert client.get(job["output_media_url"]).status_code == 200
    assert client.get(f"/api/v1/exports/jobs/{job['id']}/json").status_code == 200
    assert client.get(f"/api/v1/exports/jobs/{job['id']}/csv").status_code == 200

    # Unsupported extension & corrupted bytes rejected cleanly
    bad_ext = client.post(
        "/api/v1/detect/image",
        files={"file": ("evil.exe", b"123", "application/octet-stream")},
    )
    assert bad_ext.status_code == 400

    corrupt = client.post(
        "/api/v1/detect/image",
        files={"file": ("broken.jpg", b"not-a-jpg", "image/jpeg")},
    )
    assert corrupt.status_code == 400

    # Cleanup
    assert client.delete(f"/api/v1/jobs/{job['id']}").status_code == 204


def test_video_tracking_api_analytics_and_history(client, tmp_path: Path):
    vid_bytes = _make_tracking_video_bytes(tmp_path)
    res = client.post(
        "/api/v1/track/video",
        files={"file": ("bus_motion.mp4", vid_bytes, "video/mp4")},
        data={
            "conf": "0.25",
            "imgsz": "480",
            "tracker": "bytetrack",
            "track_buffer": "15",
            "match_thresh": "0.8",
            "show_boxes": "true",
            "show_labels": "true",
            "show_ids": "true",
            "show_trails": "true",
            "output_format": "mp4",
        },
    )
    assert res.status_code == 202
    job_id = res.json()["id"]

    # Poll until background job finishes
    detail = None
    for _ in range(60):
        poll = client.get(f"/api/v1/jobs/{job_id}")
        assert poll.status_code == 200
        detail = poll.json()
        if detail["status"] in {"completed", "failed", "cancelled"}:
            break
        time.sleep(0.25)

    assert detail is not None
    assert detail["status"] == "completed", detail.get("error_message")
    assert detail["unique_tracked_count"] >= 1
    assert len(detail["tracks"]) >= 1
    assert detail["has_output_csv"] is True
    assert detail["has_output_json"] is True

    # Frame scrubbing, CSV export, and Analytics reflect real tracking job
    frame_res = client.get(f"/api/v1/media/jobs/{job_id}/frames/0")
    assert frame_res.status_code == 200
    assert frame_res.headers["content-type"] == "image/jpeg"

    csv_res = client.get(f"/api/v1/exports/jobs/{job_id}/csv")
    assert csv_res.status_code == 200
    assert "track_id" in csv_res.text

    analytics_res = client.get("/api/v1/analytics")
    assert analytics_res.status_code == 200
    analytics = analytics_res.json()
    assert analytics["summary"]["total_videos_processed"] >= 1
    assert analytics["summary"]["total_unique_tracked_objects"] >= 1
    assert analytics["summary"]["avg_inference_ms"] > 0
    assert len(analytics["performance_timeline"]) >= 1

    csv_analytics = client.get("/api/v1/exports/analytics/csv")
    assert csv_analytics.status_code == 200
    assert "total_objects_detected" in csv_analytics.text

    # Delete cleans up record
    assert client.delete(f"/api/v1/jobs/{job_id}").status_code == 204
    assert client.get(f"/api/v1/jobs/{job_id}").status_code == 404
