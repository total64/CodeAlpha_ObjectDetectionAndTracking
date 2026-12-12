# API Documentation

Base URL: `http://127.0.0.1:8000/api/v1` (Interactive Swagger UI at `http://127.0.0.1:8000/docs`).

## Health & Telemetry
- `GET /health` — Returns service status, SQLite connectivity, active model load status, CPU/RAM/disk metrics, and recent `RT-LOG` events.

## Live Camera WebSocket & Session Endpoints
- `WS /live/ws/{session_id}` — Real-time bidirectional webcam pipeline:
  - **Client -> Server (JSON text frames):**
    - `{"type": "config", "mode": "preview|detection|tracking", "conf": 0.25, "imgsz": 480, "classes": [0], "track_buffer": 30, "match_thresh": 0.8, "show_boxes": true, "show_labels": true, "show_ids": true, "show_trails": true}`
    - `{"type": "recording", "enabled": true, "output_format": "mp4"}`
    - `{"type": "reset_tracks"}`
    - `{"type": "finalize", "save": true}`
  - **Client -> Server (Binary):** JPEG-encoded webcam frame (`<= 8 MB`).
  - **Server -> Client (JSON):** `frame_result` containing `detections`, `trails`, `tracks`, `inference_time_ms`, `processing_fps`, `detected_count`, `unique_tracked_count`, `active_tracks`, and `recording` status.
- `GET /live/status` — Returns `{"active_sessions": <int>}`.
- `POST /live/sessions/{session_id}/finalize?save=true` — Finalizes and optionally persists an active session.

## Models
- `GET /models` — Active model metadata, device, 80 classes, and available `.pt` files in `models/`.
- `GET /models/classes` — Supported class IDs and names.
- `POST /models/load` — Body: `{"model_name": "yolo26n.pt"}`.

## Image & Prerecorded Video Detection
- `POST /detect/image` (`multipart/form-data`) — Returns `201 Created` (`JobDetailResponse`).
- `POST /detect/video` (`multipart/form-data`) — Returns `202 Accepted` (`JobSummaryResponse`).

## Prerecorded Video Tracking
- `POST /track/video` (`multipart/form-data`) — Enqueues ByteTrack video job; returns `202 Accepted`.

## Jobs, Media & Exports
- `GET /jobs`, `GET /jobs/{job_id}`, `POST /jobs/{job_id}/cancel`, `DELETE /jobs/{job_id}`
- `GET /media/jobs/{job_id}/input`, `/output`, `/frames/{frame_index}`, `/stream`
- `GET /exports/jobs/{job_id}/{kind}` — `kind` in `media` (annotated), `input` (original/raw recording), `json`, `csv`.
- `GET /exports/analytics` — Aggregated analytics JSON export.

## Analytics & Settings
- `GET /analytics` — Query params: `days`, `job_id`.
- `GET /settings`, `PUT /settings`, `POST /settings/reset`.
