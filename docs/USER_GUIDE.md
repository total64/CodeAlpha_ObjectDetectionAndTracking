# User Guide

## 1. Starting the Application
1. Run `.\.venv\Scripts\python.exe -m src.main` (production unified build at `http://127.0.0.1:8000`) or `.\scripts\start_dev.ps1` (dev mode at `http://localhost:5173`).
2. Navigate between sections using the **top navigation bar**: **Dashboard**, **Detection Studio**, **Tracking Analysis**, **Analytics**, **Model Registry**, **History**, and **Settings**.

## 2. Dashboard
- Monitor **Detection Core** (`AVG FRAME RATE`, `OBJECTS`, `TRACKS`), **System // Resources**, **Perimeter // Live Monitor** radar, **System // Engine** (`YOLO26N`), **System // Logs (`RT-LOG`)**, **Uplink**, and **Recent Activity**.

## 3. Detection Studio (`Video` | `Webcam` | `Image`)
- **Image / Video Upload:** Select `Image` or `Video`, upload a file, tune Confidence / Resolution / Classes / Overlays, click **Running / Start**, compare Original vs. Annotated output, and export Media, JSON, or CSV.
- **Live Camera (`Webcam`):**
  1. Select `Webcam`, choose a camera device, and click **Start Camera** to grant browser permission.
  2. Switch cleanly between **Preview**, **Detect** (`Start Detection`), and **Track** (`Start Tracking`).
  3. Toggle boxes, labels, tracking IDs, and trails in real time, or click **Pause / Resume**, **Reset Tracking IDs**, or **Capture Snapshot (PNG)**.
  4. To save video footage, click **START REC** (recording is off by default and never starts automatically). Clicking **Stop Camera** finalizes and saves the session with **Annotated Video**, **Original Video**, **JSON**, and **CSV** exports.

## 4. Tracking Analysis
- Switch between **Video Upload** (prerecorded `.mp4`/`.avi`/`.mov` or saved jobs) and **Live Camera** (real-time ByteTrack with `Active Tracks`, `Reset IDs`, `Track Information` cards, and live **Track Lifecycle Table**).

## 5. Analytics, Model Registry, History & Settings
- **Analytics:** Filter by time period or job, view class bars, confidence doughnut, and activity trend charts, and export CSV or JSON reports.
- **Model Registry:** View `yolo26n.pt` specs, toggle/search all 80 COCO classes, or safely load compatible `.pt` weights from `models/`.
- **History & Settings:** Search/inspect/delete saved image, video, and recorded webcam jobs, or configure defaults across `General`, `Detection`, `Tracking`, and `Overlays`.
