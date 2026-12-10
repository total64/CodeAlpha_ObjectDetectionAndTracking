"""Tests for live webcam WebSocket detection, per-session ByteTrack, recording, and cleanup."""

from pathlib import Path

import cv2
import numpy as np
import pytest
import ultralytics

from backend.app.services.tracking.live_camera_service import live_registry


def _bus_frame_sequence(count: int = 5) -> list[bytes]:
    assets_dir = Path(ultralytics.__file__).resolve().parent / "assets"
    bus_path = assets_dir / "bus.jpg"
    if not bus_path.exists():
        pytest.skip("Ultralytics bus.jpg asset not found")

    src = cv2.imread(str(bus_path))
    patch = cv2.resize(src, (320, 240))
    frames: list[bytes] = []
    for i in range(count):
        canvas = np.full((360, 480, 3), 30, dtype=np.uint8)
        x = 10 + i * 20
        canvas[60:300, x : x + 320] = patch
        ok, buf = cv2.imencode(".jpg", canvas, [int(cv2.IMWRITE_JPEG_QUALITY), 85])
        assert ok
        frames.append(buf.tobytes())
    return frames


def test_live_websocket_preview_detection_tracking_and_recording(client):
    frames = _bus_frame_sequence(5)

    with client.websocket_connect("/api/v1/live/ws/cam-session-1") as ws:
        # 1. Preview mode skips AI inference and does not record by default
        ws.send_json({"type": "config", "mode": "preview", "conf": 0.25, "imgsz": 480})
        assert ws.receive_json()["type"] == "config_ack"

        ws.send_bytes(frames[0])
        prev_res = ws.receive_json()
        assert prev_res["mode"] == "preview"
        assert prev_res["detected_count"] == 0
        assert prev_res["recording"]["active"] is False

        # 2. Live detection mode returns real YOLO26n detections
        ws.send_json({"type": "config", "mode": "detection", "conf": 0.25, "imgsz": 480})
        assert ws.receive_json()["type"] == "config_ack"

        ws.send_bytes(frames[0])
        det_res = ws.receive_json()
        assert det_res["mode"] == "detection"
        assert det_res["detected_count"] >= 1
        assert det_res["inference_time_ms"] > 0

        # 3. Live tracking mode with explicit user recording enabled
        ws.send_json(
            {
                "type": "config",
                "mode": "tracking",
                "conf": 0.25,
                "imgsz": 480,
                "track_buffer": 20,
                "match_thresh": 0.8,
                "show_trails": True,
            }
        )
        assert ws.receive_json()["type"] == "config_ack"

        ws.send_json({"type": "recording", "enabled": True, "output_format": "mp4"})
        rec_ack = ws.receive_json()
        assert rec_ack["type"] == "recording_ack"
        assert rec_ack["active"] is True

        last_trk = None
        for f in frames:
            ws.send_bytes(f)
            last_trk = ws.receive_json()
            assert last_trk["mode"] == "tracking"

        assert last_trk is not None
        assert last_trk["unique_tracked_count"] >= 1
        assert len(last_trk["tracks"]) >= 1
        assert last_trk["recording"]["recorded_frames"] == 5

        # 4. Finalize & save recorded session to SQLite + disk
        ws.send_json({"type": "finalize", "save": True})
        fin = ws.receive_json()
        assert fin["type"] == "session_finalized"
        assert fin["saved"] is True
        job_id = fin["summary"]["job_id"]

    # Session cleaned up from active registry after disconnect
    assert live_registry.active_count() == 0

    # Verify saved job, input raw recording, annotated output, CSV, and Analytics
    job_res = client.get(f"/api/v1/jobs/{job_id}")
    assert job_res.status_code == 200
    job = job_res.json()
    assert job["processing_type"] == "live_camera_tracking"
    assert job["has_output_media"] is True
    assert job["has_output_csv"] is True
    assert client.get(f"/api/v1/exports/jobs/{job_id}/input").status_code == 200
    assert client.get(f"/api/v1/exports/jobs/{job_id}/media").status_code == 200

    analytics = client.get("/api/v1/analytics").json()
    assert analytics["summary"]["total_objects_detected"] >= 1

    # Reset tracks & cleanup
    assert client.delete(f"/api/v1/jobs/{job_id}").status_code == 204


def test_live_sessions_maintain_independent_trackers_and_reset(client):
    frames = _bus_frame_sequence(2)
    with client.websocket_connect("/api/v1/live/ws/sess-a") as ws_a:
        with client.websocket_connect("/api/v1/live/ws/sess-b") as ws_b:
            assert live_registry.active_count() == 2

            ws_a.send_json({"type": "config", "mode": "tracking", "imgsz": 480})
            ws_b.send_json({"type": "config", "mode": "tracking", "imgsz": 480})
            ws_a.receive_json()
            ws_b.receive_json()

            ws_a.send_bytes(frames[0])
            res_a = ws_a.receive_json()
            ws_b.send_bytes(frames[0])
            res_b = ws_b.receive_json()

            assert res_a["session_id"] == "sess-a"
            assert res_b["session_id"] == "sess-b"

            ws_a.send_json({"type": "reset_tracks"})
            assert ws_a.receive_json()["type"] == "tracks_reset"

    assert live_registry.active_count() == 0


def test_live_session_without_recording_persists_analytics_on_disconnect(client):
    frames = _bus_frame_sequence(2)
    with client.websocket_connect("/api/v1/live/ws/unrecorded-cam") as ws:
        ws.send_json({"type": "config", "mode": "tracking", "conf": 0.25, "imgsz": 480})
        ws.receive_json()
        ws.send_bytes(frames[0])
        r1 = ws.receive_json()
        assert r1["detected_count"] >= 1

    # Disconnecting without recording must still persist detection/tracking analytics
    jobs = client.get("/api/v1/jobs", params={"processing_type": "live_camera_tracking"}).json()
    assert len(jobs) >= 1
    saved_job = jobs[0]
    assert saved_job["detection_count"] >= 1
    assert saved_job["unique_tracked_count"] >= 1

    analytics = client.get("/api/v1/analytics").json()
    assert analytics["summary"]["total_objects_detected"] >= 1

    assert client.delete(f"/api/v1/jobs/{saved_job['id']}").status_code == 204

