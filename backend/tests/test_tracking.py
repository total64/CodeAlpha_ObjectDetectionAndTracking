"""Tests for Phase 5: ByteTrack multi-object tracking across real moving object frames."""

from pathlib import Path

import cv2
import numpy as np
import pytest
import ultralytics

from backend.app.services.tracking.bytetrack_service import run_video_tracking
from backend.app.utils.video import create_video_writer


def _build_moving_bus_video(path: Path, frames: int = 10, include_occlusion: bool = False) -> Path:
    assets_dir = Path(ultralytics.__file__).resolve().parent / "assets"
    bus_path = assets_dir / "bus.jpg"
    if not bus_path.exists():
        pytest.skip("Ultralytics bus.jpg asset not found")

    src = cv2.imread(str(bus_path))
    assert src is not None
    # Resize bus image into a smaller patch and pan it smoothly across a 640x480 canvas
    patch = cv2.resize(src, (360, 280))
    canvas_w, canvas_h = 640, 480
    writer = create_video_writer(path, "mp4", 10.0, (canvas_w, canvas_h))
    try:
        for i in range(frames):
            frame = np.full((canvas_h, canvas_w, 3), 25, dtype=np.uint8)
            if include_occlusion and i in (4, 5):
                # Blank frames simulate temporary disappearance / occlusion
                writer.write(frame)
                continue
            x = min(canvas_w - 360, 10 + i * 24)
            y = 100
            frame[y : y + 280, x : x + 360] = patch
            writer.write(frame)
    finally:
        writer.release()
    return path


def test_bytetrack_persistent_multi_object_tracking(tmp_path: Path):
    vid_path = _build_moving_bus_video(tmp_path / "moving_bus.mp4", frames=10)
    res = run_video_tracking(
        vid_path,
        conf=0.25,
        imgsz=480,
        track_buffer=15,
        match_thresh=0.8,
        track_high_thresh=0.25,
        show_boxes=True,
        show_labels=True,
        show_ids=True,
        show_trails=True,
        output_dir=tmp_path / "out",
    )

    assert res["cancelled"] is False
    assert res["processed_frames"] == 10
    assert res["detection_count"] >= 5
    assert res["unique_tracked_count"] >= 1
    assert Path(res["output_video_path"]).exists()
    assert Path(res["output_json_path"]).exists()
    assert Path(res["output_csv_path"]).exists()

    # Verify at least one track persisted across multiple consecutive frames with movement
    multi_frame_tracks = [t for t in res["tracks"] if t["observation_count"] >= 3]
    assert len(multi_frame_tracks) >= 1
    assert any(t["trail_length_px"] > 0 for t in multi_frame_tracks)


def test_bytetrack_handles_occlusion_and_disappearance(tmp_path: Path):
    vid_path = _build_moving_bus_video(
        tmp_path / "occluded_bus.mp4", frames=10, include_occlusion=True
    )
    res = run_video_tracking(
        vid_path,
        conf=0.25,
        imgsz=480,
        track_buffer=10,
        match_thresh=0.8,
        output_dir=tmp_path / "out_occ",
    )
    assert res["cancelled"] is False
    assert res["processed_frames"] == 10
    assert res["unique_tracked_count"] >= 1


def test_bytetrack_rejects_unsupported_tracker(tmp_path: Path):
    vid_path = _build_moving_bus_video(tmp_path / "bad_trk.mp4", frames=3)
    with pytest.raises(ValueError, match="Unsupported tracker"):
        run_video_tracking(vid_path, tracker_type="deepsort", save_output=False)
