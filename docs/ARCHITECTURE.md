# System Architecture

## 1. High-Level Overview
The system separates a **React + TypeScript HUD SPA** (`frontend/`) from a modular **FastAPI + SQLAlchemy backend** (`backend/app/`), communicating over REST (`/api/v1/*`) and **WebSocket** (`/api/v1/live/ws/{session_id}`), backed by local **SQLite** (`data/database/app.db`) and filesystem storage (`data/uploads/`, `data/outputs/`).

```text
[ React HUD Frontend (Top Navbar) ]
   ├── REST (HTTP/JSON + Multipart) ──► [ FastAPI Routers (/api/v1) ]
   └── WebSocket (JPEG + JSON) ───────► [ /api/v1/live/ws/{session_id} ]
                                              │
         ┌────────────────────────────────────┼────────────────────────────────────┐
         ▼                                    ▼                                    ▼
[ JobManager (ThreadPool) ]        [ LiveSessionRegistry ]              [ ModelService (Singleton) ]
  (Video Detection/Tracking)         (Per-Session BYTETracker)            (models/yolo26n.pt on CPU)
```

## 2. Real-Time Live Camera Pipeline
1. **Browser Capture (`useLiveCamera.ts`):** Uses `navigator.mediaDevices.enumerateDevices()` and `getUserMedia()` to access the selected camera, attaches the stream to `<video>`, and captures JPEG frames to an offscreen canvas at a throttled rate (`~110ms` interval) with **single-frame in-flight backpressure** (the next frame is only sent after the backend responds).
2. **WebSocket Transport (`/api/v1/live/ws/{session_id}`):** Receives JSON control messages (`config`, `reset_tracks`, `recording`, `finalize`) and binary JPEG frames (`<= 8 MB`).
3. **Per-Session Inference & Tracking (`LiveCameraSession`):**
   - Decodes the JPEG frame with OpenCV and bounds resolution.
   - Runs `ModelService.predict_image(...)` on CPU.
   - In `tracking` mode, feeds detections into the session's **own independent `ultralytics.trackers.byte_tracker.BYTETracker`** instance (never reset per frame, never shared across sessions).
   - Updates bounded movement trails (`deque(maxlen=35)`), track lifecycle summaries, and EMA FPS / inference latency.
   - Only when `recording` is explicitly enabled by the user, writes both original and annotated frames to `.mp4`/`.avi` via `cv2.VideoWriter`.
4. **Live Canvas Rendering (`LiveCameraCanvas.tsx`):** Draws boxes, corner ticks, class labels, confidence scores, `#ID` badges, and motion trails onto a transparent `<canvas>` layered directly over the `<video>` element.

## 3. Backend & Frontend Modules
- **`backend/app/`:** `core/`, `database/`, `models/`, `schemas/`, `services/detection/`, `services/tracking/`, `services/processing/`, `services/analytics/`, `services/storage/`, `utils/`, `api/`.
- **`frontend/src/`:** `layouts/HudLayout.tsx` (top horizontal navigation bar), `hooks/useLiveCamera.ts`, `components/` (`HudCard`, `RadarMonitor`, `LiveCameraCanvas`, `VideoFramePlayer`, `MediaUploadZone`, `ClassSelector`), and `pages/` (`DashboardPage`, `DetectionStudioPage`, `TrackingAnalysisPage`, `AnalyticsPage`, `ModelsPage`, `HistoryPage`, `SettingsPage`).
