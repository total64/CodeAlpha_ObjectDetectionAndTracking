# Testing & Benchmarks Report

## 1. Automated Test Suites

### Backend (`pytest` + `ruff`)
Executed on Windows 11 with Python `3.14.6`, `torch==2.15.0+cpu`, `ultralytics==8.4.223`, `yolo26n.pt`:

| Test Module | Cases | Verified Scope | Status |
| --- | --- | --- | --- |
| `backend/tests/test_health.py` | 2 | Root endpoint, `/api/v1/health` DB/model/`psutil`/logs | Passed |
| `backend/tests/test_image_detection.py` | 5 | Model load, path-traversal/invalid extension guards, real `bus.jpg` detection, class filtering, corrupted image error | Passed |
| `backend/tests/test_video_detection.py` | 4 | Resolution bounding, MP4 & AVI detection + progress + CSV/JSON exports, cancellation, corrupted video error | Passed |
| `backend/tests/test_tracking.py` | 3 | Persistent ByteTrack IDs & trails across moving frames, occlusion frames, unsupported tracker rejection | Passed |
| `backend/tests/test_live_camera.py` | 2 | WebSocket `/api/v1/live/ws/{id}` preview/detection/tracking modes, independent concurrent sessions, `reset_tracks`, explicit recording + SQLite persistence + original/annotated exports, disconnect cleanup | Passed |
| `backend/tests/test_api.py` | 3 | Models/settings CRUD & reset, image API + exports + invalid inputs, async video tracking API polling + frame JPEG + CSV + analytics + delete cleanup | Passed |

**Backend Total:** `19 passed` (`ruff check`: All checks passed).

### Frontend (`vitest` + React Testing Library + `oxlint` + `tsc`)
| Check | Scope | Status |
| --- | --- | --- |
| `npm run test` (`App.test.tsx`) | 3 tests: Top navbar & HUD Dashboard telemetry, Detection Studio `Video`/`Webcam`/`Image` modes & mocked `NotAllowedError` permission error + Retry button, Model Registry/History/Settings reset confirmation | Passed (`3 passed`) |
| `npm run lint` (`oxlint`) | Frontend TypeScript/React files | Passed (`0 errors`) |
| `npm run build` (`tsc -b && vite build`) | Type checking & production Vite bundle | Passed |

> **Camera Hardware Note:** Automated tests verify the WebSocket JPEG inference/tracking/recording pipeline with real `bus.jpg` frames and verify browser permission-denied error UI with mocked `navigator.mediaDevices`. End-to-end physical/virtual webcam hardware capture should be exercised interactively in a desktop browser with a connected camera.

---

## 2. Real CPU Performance Benchmarks (`scripts/benchmark_cpu.py`)

Measured directly on the target Windows 11 CPU-only laptop (`device=cpu`, `yolo26n.pt`):

| Metric | Measured Result |
| --- | --- |
| Process RSS after loading `yolo26n.pt` | `262.6 MB` |
| Single image detection (`bus.jpg`, `imgsz=640`, 5-run avg after warmup) | `65.89 ms` (min `55.40 ms`, max `93.66 ms`) |
| Video ByteTrack (`20` frames, `640x480` -> `imgsz=480`) | `16.08 FPS` (`1.28 s` total), `81` detections, `5` unique tracks |
| Process RSS after tracking | `442.9 MB` |
| System CPU utilization sample | `61.1%` |
