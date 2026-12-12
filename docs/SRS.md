# Software Requirements Specification (SRS)

## 1. Introduction
### 1.1 Purpose
This document specifies the functional and non-functional requirements for the **Object Detection and Tracking System (VisionTrack AI)**, a local CPU-first web application for analyzing uploaded images, prerecorded videos, and live webcam streams.

### 1.2 Scope
**In Scope:**
- Uploaded image detection (`JPG`, `JPEG`, `PNG`, `BMP`) via `YOLO26n`.
- Prerecorded video detection and ByteTrack multi-object tracking (`MP4`, `AVI`, `MOV`).
- **Live webcam object detection and real-time ByteTrack multi-object tracking** via browser `MediaDevices.getUserMedia` + FastAPI WebSocket streaming, including camera selection, permission handling, pause/resume, snapshot capture, and user-controlled session recording.
- Movement trail rendering, track lifecycle analytics, Recharts visualizations, SQLite persistence, CSV/JSON/media export, model inspection, and configurable settings.

**Out of Scope:**
- External RTSP/IP CCTV camera clusters, distributed cloud inference, facial/biometric recognition, model training from scratch, multi-user authentication.

## 2. Target Environment & Constraints
- **OS:** Windows 11 (CPU-only execution; no NVIDIA CUDA GPU required).
- **Runtime:** Python `3.14.6` + Node.js `v24.11.0`.
- **Offline Operation:** Runs fully locally once dependencies and `models/yolo26n.pt` are installed.
- **Privacy:** User media and webcam streams stay strictly local (`localhost` / `127.0.0.1`), and live camera footage is only recorded when explicitly enabled by the user.

## 3. Functional Requirements Coverage

| ID | Requirement | Implementation |
| --- | --- | --- |
| **FR-01** | Dashboard | Real SQLite stats, `psutil` CPU/RAM/disk telemetry, `RT-LOG`, recent activity |
| **FR-02** | Image Upload | Validated JPG/JPEG/PNG/BMP upload, preview, replace/remove |
| **FR-03** | Video Upload | Validated MP4/AVI/MOV upload, duration/resolution/FPS inspection |
| **FR-04** | Object Detection | Singleton `yolo26n.pt` CPU inference, confidence/imgsz/class filters, toggles |
| **FR-05** | Detection Studio | Unified 3-mode workspace (`Video`, `Webcam`, `Image`), criteria filters, live canvas, snapshot, export |
| **FR-06** | Multi-Object Tracking | Persistent Ultralytics ByteTrack across sequential frames (video & live webcam) + trails |
| **FR-07** | Tracking Analysis | Uploaded video & live camera tracking, active/lost/completed counts, track lifecycle table |
| **FR-08** | Tracking Configuration | Validated ByteTrack `track_buffer`, `match_thresh`, confidence, overlay toggles, `Reset IDs` |
| **FR-09** | Analytics | Real SQL aggregations + Bar/Doughnut/Area charts + period/job filters + CSV/JSON export |
| **FR-10** | Model Management | Model Registry metadata, device status, 80 classes index, safe `.pt` loader |
| **FR-11** | Processing History | SQLite jobs ledger (including saved live sessions), search/filters, inspect, safe delete |
| **FR-12** | Output Management | Unique collision-free filenames under `data/outputs/` (`images/`, `videos/`, `reports/`) |
| **FR-13** | Export | Downloadable annotated/original media, JSON metadata, CSV reports, PNG snapshots, analytics CSV/JSON |
| **FR-14** | Processing Progress | Non-blocking background `ThreadPoolExecutor` for videos; backpressure-controlled WebSocket for live camera |
| **FR-15** | Settings | SQLite-persisted defaults + confirmed reset-to-defaults |
| **FR-16** | Error Handling | Graceful handling for corrupt media, camera permission denied, missing/in-use/disconnected camera, WebSocket errors |
| **FR-17** | Live Webcam Detection | `getUserMedia` camera selection, permission states, throttled JPEG WebSocket inference, real-time bounding boxes/labels/FPS/ms |
| **FR-18** | Live Multi-Object Tracking | Independent per-session `BYTETracker`, persistent IDs & trails, pause/resume, explicit original+annotated recording |

## 4. Non-Functional Requirements Coverage
- **NFR-01 Performance:** Singleton model, bounded video/webcam resolution (`max_video_resolution_width=1280`), single-frame in-flight WebSocket backpressure (~9 FPS throttled capture), no unbounded queues.
- **NFR-02 Reliability & NFR-09 Resource Management:** `try/finally` cleanup for `cv2.VideoCapture`, `cv2.VideoWriter`, `MediaStreamTrack`s, WebSockets, and `LiveCameraSession` entries.
- **NFR-07 Security:** Extension whitelist, size limits, WebSocket frame size cap (`8 MB`), filename sanitization, path traversal blocking via `resolve_safe_path`.
- **NFR-10 Data Integrity:** Failed or cancelled jobs never record as `completed`; unrecorded live sessions leave no orphaned video files on disk.
