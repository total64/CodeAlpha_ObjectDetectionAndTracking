"""Real CPU performance and memory benchmark script for YOLO26n and ByteTrack."""

import os
import tempfile
import time
from pathlib import Path

import cv2
import numpy as np
import psutil
import ultralytics

from backend.app.services.detection.image_detection import run_image_detection
from backend.app.services.detection.model_service import model_service
from backend.app.services.tracking.bytetrack_service import run_video_tracking
from backend.app.utils.video import create_video_writer


def run_benchmarks() -> None:
    process = psutil.Process(os.getpid())
    model_service.load_default_model()
    mem_after_load_mb = process.memory_info().rss / (1024 * 1024)

    assets_dir = Path(ultralytics.__file__).resolve().parent / "assets"
    bus_img = assets_dir / "bus.jpg"
    assert bus_img.exists(), "bus.jpg asset required for benchmark"

    with tempfile.TemporaryDirectory() as tmp:
        tmp_dir = Path(tmp)
        run_image_detection(bus_img, imgsz=640, save_output=False)
        img_times_ms: list[float] = []
        for _ in range(5):
            res = run_image_detection(bus_img, imgsz=640, save_output=False)
            img_times_ms.append(res["inference_time_ms"])

        src = cv2.imread(str(bus_img))
        patch = cv2.resize(src, (320, 240))
        vid_path = tmp_dir / "bench_track.mp4"
        writer = create_video_writer(vid_path, "mp4", 15.0, (640, 480))
        try:
            for i in range(20):
                frame = np.full((480, 640, 3), 25, dtype=np.uint8)
                x = min(310, 10 + i * 15)
                frame[100:340, x : x + 320] = patch
                writer.write(frame)
        finally:
            writer.release()

        cpu_before = psutil.cpu_percent(interval=None)
        t0 = time.perf_counter()
        trk_res = run_video_tracking(
            vid_path,
            conf=0.25,
            imgsz=480,
            output_dir=tmp_dir / "out",
        )
        total_sec = time.perf_counter() - t0
        cpu_after = psutil.cpu_percent(interval=0.2)
        mem_peak_mb = process.memory_info().rss / (1024 * 1024)

        avg_ms = sum(img_times_ms) / len(img_times_ms)
        print("=== REAL CPU BENCHMARK RESULTS ===")
        print("Model: yolo26n.pt | Device: cpu")
        print(f"RSS after model load: {mem_after_load_mb:.1f} MB")
        print(
            f"Image detection (640px) avg: {avg_ms:.2f} ms "
            f"(min {min(img_times_ms):.2f} ms, max {max(img_times_ms):.2f} ms)"
        )
        print(
            f"Video ByteTrack (20 frames, 640x480 -> imgsz 480): "
            f"{trk_res['processing_fps']:.2f} FPS ({total_sec:.2f}s)"
        )
        print(
            f"Detections: {trk_res['detection_count']} | "
            f"Unique tracks: {trk_res['unique_tracked_count']}"
        )
        print(
            f"RSS after tracking: {mem_peak_mb:.1f} MB | "
            f"System CPU sample: {max(cpu_before, cpu_after):.1f}%"
        )


if __name__ == "__main__":
    run_benchmarks()
