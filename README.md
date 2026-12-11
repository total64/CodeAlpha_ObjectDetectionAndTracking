# VisionTrack AI — Object Detection & Multi-Object Tracking System

A full-stack, CPU-optimized Computer Vision application for analyzing uploaded images, prerecorded videos, and **live webcam streams** using **YOLO26n** for object detection and **ByteTrack** for multi-object tracking. Built with **FastAPI**, **WebSockets**, **SQLAlchemy (SQLite)**, **Ultralytics**, **OpenCV**, **React**, **TypeScript**, **Tailwind CSS**, and **Recharts**.

---

## Features

- **HUD Dashboard (Top Navbar):** Live system telemetry (CPU load, RAM, disk space), real processing statistics from SQLite, model & tracker readiness, `RT-LOG` event feed, radar monitor, and recent job activity.
- **Detection Studio (`Video` | `Webcam` | `Image`):** Upload JPG/JPEG/PNG/BMP images or MP4/AVI/MOV videos, OR stream live webcam video via browser `getUserMedia` + WebSocket (`Preview`, `Live Detection`, `Live Tracking`), capture PNG snapshots, optionally record original & annotated video, and export annotated media, JSON, or CSV.
- **Tracking Analysis:** Dedicated ByteTrack multi-object tracking workspace supporting both prerecorded videos and live camera streams with configurable `track_buffer`, `match_thresh`, confidence, `Reset IDs`, and toggles for IDs, labels, boxes, and movement trails. Includes frame-by-frame scrubber / MJPEG player and a full track lifecycle table.
- **Analytics:** Real SQL-backed Bar, Doughnut, and Line charts (class distribution, confidence distribution, activity trends over time) and per-video performance summaries with period and job filters.
- **Model Management:** Inspect active model metadata, CPU device status, 80 supported classes, and safely validate/load `.pt` weights from `models/`.
- **Processing History & Output Management:** Search, filter, inspect, export, and safely delete persisted SQLite jobs and their disk artifacts.
- **Settings:** Persistent defaults for confidence, resolution, output directory, MP4/AVI format, overlay toggles, and ByteTrack parameters with confirmed reset-to-defaults.

---

## Technology Stack

| Layer | Technologies |
| --- | --- |
| **Backend** | Python 3.14, FastAPI `0.165.0`, Uvicorn `0.55.0`, SQLAlchemy `2.1.9`, SQLite, Pydantic `2.14.4`, `psutil` |
| **AI / CV** | PyTorch `2.15.0+cpu`, TorchVision `0.29.2`, Ultralytics `8.4.223`, `yolo26n.pt`, ByteTrack (`lap 0.5.14`), OpenCV `5.1.0.95` |
| **Frontend** | React 19, TypeScript, Vite 8, Tailwind CSS v4, Recharts, Lucide React, Axios |
| **Testing & Lint** | Pytest `9.2.0`, FastAPI `TestClient`, Ruff `0.17.6`, Vitest, React Testing Library, `oxlint` |

---

## Quick Start (Windows 11 PowerShell)

### 1. Prerequisites
- Python 3.12+ (verified on Python `3.14.6`)
- Node.js 20+ (verified on Node `v24.11.0`, npm `11.6.1`)
- Local YOLO26n weights at `models/yolo26n.pt`

### 2. Install Dependencies
```powershell
python -m venv .venv
.\.venv\Scripts\pip.exe install -r requirements.txt

cd frontend
npm install
cd ..
```

### 3. Run in Development Mode
```powershell
# Terminal 1 — Backend API (http://127.0.0.1:8000, Swagger at /docs)
.\.venv\Scripts\python.exe -m src.main

# Terminal 2 — Frontend Dev Server (http://localhost:5173)
cd frontend
npm run dev
```
Or use the helper script:
```powershell
.\scripts\start_dev.ps1
```

### 4. Run Unified Production Build
```powershell
.\scripts\start_prod.ps1
```
Then open `http://127.0.0.1:8000` (API docs at `http://127.0.0.1:8000/docs`).

---

## Documentation

- [Software Requirements Specification (SRS)](docs/SRS.md)
- [System Architecture](docs/ARCHITECTURE.md)
- [API Documentation](docs/API_DOCUMENTATION.md)
- [User Guide](docs/USER_GUIDE.md)
- [Testing & Benchmarks Report](docs/TESTING.md)
- [Deployment Guide](docs/DEPLOYMENT.md)
