"""Tests for Phase 4: video validation, detection pipeline, cancellation, and error handling."""

from pathlib import Path
from threading import Event

import cv2
import numpy as np
import pytest

from backend.app.services.detection.video_detection import run_video_detection
from backend.app.utils.video import (
    VideoProcessingError,
    compute_target_size,
    create_video_writer,
    inspect_video,
)


def _make_sample_video(
    path: Path,
    *,
    frames: int = 8,
    width: int = 320,
    height: int = 240,
    fmt: str = "mp4",
) -> Path:
    writer = create_video_writer(path, fmt, 15.0, (width, height))
    try:
        for i in range(frames):
            frame = np.full((height, width, 3), 40, dtype=np.uint8)
            x = 20 + i * 20
            cv2.rectangle(frame, (x, 60), (x + 60, 180), (0, 220, 255), -1)
            writer.write(frame)
    finally:
        writer.release()
    return path


def test_compute_target_size_bounds_large_videos():
    assert compute_target_size(1920, 1080, max_width=1280) == (1280, 720)
    assert compute_target_size(640, 480, max_width=1280) == (640, 480)


def test_video_detection_mp4_and_avi(tmp_path: Path):
    mp4_path = _make_sample_video(tmp_path / "sample.mp4", frames=6, fmt="mp4")
    avi_path = _make_sample_video(tmp_path / "sample.avi", frames=6, fmt="avi")

    meta = inspect_video(mp4_path)
    assert meta.width == 320
    assert meta.height == 240
    assert meta.frame_count == 6

    progress_updates: list[tuple[int, int, float, float]] = []
    res_mp4 = run_video_detection(
        mp4_path,
        conf=0.25,
        imgsz=320,
        output_format="mp4",
        output_dir=tmp_path / "out_mp4",
        progress_callback=lambda cur, tot, pct, fps: progress_updates.append((cur, tot, pct, fps)),
    )
    assert res_mp4["cancelled"] is False
    assert res_mp4["processed_frames"] == 6
    assert Path(res_mp4["output_video_path"]).exists()
    assert Path(res_mp4["output_json_path"]).exists()
    assert Path(res_mp4["output_csv_path"]).exists()
    assert len(progress_updates) >= 1

    res_avi = run_video_detection(
        avi_path,
        conf=0.25,
        imgsz=320,
        output_format="avi",
        output_dir=tmp_path / "out_avi",
    )
    assert res_avi["cancelled"] is False
    assert res_avi["processed_frames"] == 6
    assert Path(res_avi["output_video_path"]).suffix == ".avi"


def test_video_detection_cancellation(tmp_path: Path):
    mp4_path = _make_sample_video(tmp_path / "cancel.mp4", frames=10, fmt="mp4")
    cancel_ev = Event()
    cancel_ev.set()

    res = run_video_detection(
        mp4_path,
        imgsz=320,
        output_dir=tmp_path / "out_cancel",
        cancel_event=cancel_ev,
    )
    assert res["cancelled"] is True
    assert res["processed_frames"] == 0


def test_corrupted_video_raises(tmp_path: Path):
    bad = tmp_path / "corrupt.mp4"
    bad.write_bytes(b"corrupted-video-bytes")
    with pytest.raises(VideoProcessingError):
        inspect_video(bad)
