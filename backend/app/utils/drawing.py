"""OpenCV drawing utilities for bounding boxes, labels, tracking IDs, and movement trails."""

from collections.abc import Iterable, Sequence

import cv2
import numpy as np

# BGR palette for crisp contrast on varied imagery
_HUD_PALETTE: list[tuple[int, int, int]] = [
    (255, 216, 0),   # Cyan (#00D8FF in BGR)
    (129, 185, 16),  # Emerald
    (246, 130, 59),  # Electric Blue
    (11, 158, 245),  # Amber
    (153, 72, 236),  # Magenta/Pink
    (241, 102, 99),  # Indigo
    (168, 178, 20),  # Teal
    (68, 68, 239),   # Coral Red
]


def color_for_key(key: int) -> tuple[int, int, int]:
    """Return deterministic BGR color for a class ID or track ID."""
    return _HUD_PALETTE[abs(int(key)) % len(_HUD_PALETTE)]


def draw_annotations(
    frame: np.ndarray,
    detections: Iterable[dict],
    *,
    show_boxes: bool = True,
    show_labels: bool = True,
    show_ids: bool = False,
    show_trails: bool = False,
    trails: dict[int, Sequence[tuple[int, int]]] | None = None,
) -> np.ndarray:
    """Draw bounding boxes, labels/IDs, and movement trails onto a copy of frame."""
    annotated = frame.copy()
    height, width = annotated.shape[:2]
    scale = max(0.45, min(0.85, width / 1280.0))
    thickness = max(1, min(3, round(width / 540.0)))

    if show_trails and trails:
        for track_id, points in trails.items():
            if len(points) < 2:
                continue
            color = color_for_key(track_id)
            pts_list = list(points)
            total = len(pts_list)
            for idx in range(1, total):
                pt1 = pts_list[idx - 1]
                pt2 = pts_list[idx]
                line_thickness = max(1, int(thickness * (0.6 + 0.8 * (idx / total))))
                cv2.line(annotated, pt1, pt2, color, line_thickness, lineType=cv2.LINE_AA)

    for det in detections:
        x1, y1, x2, y2 = (int(round(v)) for v in det["bbox"])
        x1 = max(0, min(width - 1, x1))
        y1 = max(0, min(height - 1, y1))
        x2 = max(0, min(width - 1, x2))
        y2 = max(0, min(height - 1, y2))

        track_id = det.get("track_id")
        color_key = track_id if (show_ids and track_id is not None) else det["class_id"]
        color = color_for_key(color_key)

        if show_boxes:
            cv2.rectangle(annotated, (x1, y1), (x2, y2), color, thickness)
            # Subtle HUD corner ticks for precision visual polish
            corner_len = max(6, min(16, (x2 - x1) // 5, (y2 - y1) // 5))
            if corner_len >= 6:
                cv2.line(annotated, (x1, y1), (x1 + corner_len, y1), (255, 255, 255), thickness)
                cv2.line(annotated, (x1, y1), (x1, y1 + corner_len), (255, 255, 255), thickness)

        parts: list[str] = []
        if show_ids and track_id is not None:
            parts.append(f"#{track_id}")
        if show_labels:
            parts.append(f"{det['class_name']} {det['confidence']:.2f}")

        if parts:
            label = " ".join(parts)
            (tw, th), baseline = cv2.getTextSize(
                label, cv2.FONT_HERSHEY_SIMPLEX, scale, max(1, thickness - 1)
            )
            box_y1 = max(0, y1 - th - baseline - 8)
            box_y2 = max(th + baseline + 8, y1)
            box_x2 = min(width, x1 + tw + 10)
            cv2.rectangle(annotated, (x1, box_y1), (box_x2, box_y2), color, -1)
            cv2.putText(
                annotated,
                label,
                (x1 + 5, box_y2 - baseline - 4),
                cv2.FONT_HERSHEY_SIMPLEX,
                scale,
                (10, 15, 20),
                max(1, thickness - 1),
                lineType=cv2.LINE_AA,
            )

    return annotated
