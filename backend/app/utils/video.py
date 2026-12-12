"""Video inspection, validation, resizing, and VideoWriter helpers."""

from dataclasses import dataclass
from pathlib import Path

import cv2
import numpy as np


class VideoProcessingError(RuntimeError):
    """Raised when a video file is unreadable, corrupted, or cannot be encoded."""


@dataclass(slots=True)
class VideoMetadata:
    width: int
    height: int
    fps: float
    frame_count: int
    duration_sec: float | None
    file_size_bytes: int


def inspect_video(video_path: Path) -> VideoMetadata:
    """Validate a video file with OpenCV and extract metadata."""
    if not video_path.exists() or not video_path.is_file():
        raise VideoProcessingError(f"Video file not found: {video_path.name}")

    cap = cv2.VideoCapture(str(video_path))
    if not cap.isOpened():
        cap.release()
        raise VideoProcessingError(
            "Unable to open video file. It may be corrupted or use an unsupported codec."
        )

    try:
        ret, first_frame = cap.read()
        if not ret or first_frame is None or first_frame.size == 0:
            raise VideoProcessingError("Video contains no readable frames.")

        height, width = first_frame.shape[:2]
        raw_fps = float(cap.get(cv2.CAP_PROP_FPS) or 0.0)
        fps = raw_fps if 0.5 <= raw_fps <= 240.0 else 25.0
        raw_count = int(cap.get(cv2.CAP_PROP_FRAME_COUNT) or 0)
        frame_count = raw_count if raw_count > 0 else 0
        duration = round(frame_count / fps, 3) if frame_count > 0 and fps > 0 else None

        return VideoMetadata(
            width=width,
            height=height,
            fps=round(fps, 2),
            frame_count=frame_count,
            duration_sec=duration,
            file_size_bytes=video_path.stat().st_size,
        )
    finally:
        cap.release()


def compute_target_size(width: int, height: int, max_width: int = 1280) -> tuple[int, int]:
    """Compute even output dimensions bounded by max_width while preserving aspect ratio."""
    if width <= max_width:
        w = width - (width % 2)
        h = height - (height % 2)
        return max(2, w), max(2, h)

    scale = max_width / float(width)
    new_w = int(round(width * scale))
    new_h = int(round(height * scale))
    new_w = max(2, new_w - (new_w % 2))
    new_h = max(2, new_h - (new_h % 2))
    return new_w, new_h


def resize_frame_if_needed(frame: np.ndarray, target_size: tuple[int, int]) -> np.ndarray:
    """Resize frame only when its dimensions differ from target_size."""
    tw, th = target_size
    fh, fw = frame.shape[:2]
    if fw == tw and fh == th:
        return frame
    return cv2.resize(frame, (tw, th), interpolation=cv2.INTER_AREA)


def create_video_writer(
    output_path: Path,
    video_format: str,
    fps: float,
    frame_size: tuple[int, int],
) -> cv2.VideoWriter:
    """Open an OpenCV VideoWriter using supported codecs for MP4 or AVI."""
    fmt = video_format.lower().lstrip(".")
    codecs = ("mp4v",) if fmt == "mp4" else ("XVID", "MJPG")

    output_path.parent.mkdir(parents=True, exist_ok=True)
    for codec in codecs:
        fourcc = cv2.VideoWriter_fourcc(*codec)
        writer = cv2.VideoWriter(str(output_path), fourcc, fps, frame_size)
        if writer.isOpened():
            return writer
        writer.release()

    raise VideoProcessingError(
        f"Failed to initialize video writer for format '.{fmt}' with codecs {codecs}."
    )
