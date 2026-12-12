# Deployment Guide

## 1. Local Windows 11 Deployment (Recommended)

### Prerequisites
- Python `3.12+` (verified `3.14.6`)
- Node.js `20+` (verified `v24.11.0`)
- Model weights present at `models/yolo26n.pt`

### Setup & Production Build
```powershell
# 1. Create virtual environment & install pinned Python dependencies
python -m venv .venv
.\.venv\Scripts\pip.exe install -r requirements.txt

# 2. Copy environment template (optional customization)
Copy-Item .env.example .env

# 3. Install frontend packages & build production static bundle
cd frontend
npm install
npm run build
cd ..

# 4. Launch unified production server (API + built HUD SPA on port 8000)
.\.venv\Scripts\python.exe -m src.main
```
Open `http://127.0.0.1:8000` for the web UI and `http://127.0.0.1:8000/docs` for Swagger API docs.

---

## 2. Docker Deployment
Docker configuration files are provided at:
- [docker-compose.yml](../docker-compose.yml)
- [backend/Dockerfile](../backend/Dockerfile)
- [frontend/Dockerfile](../frontend/Dockerfile)
- [frontend/nginx.conf](../frontend/nginx.conf)

Run with Docker Compose (mounts `./models` read-only and `./data` for persistent SQLite + outputs):
```powershell
docker compose up --build
```
- Frontend UI: `http://localhost:3000`
- Backend API: `http://localhost:8000/docs`

---

## 3. Troubleshooting
- **`Model weights not found`:** Verify `models/yolo26n.pt` exists in the `models/` directory.
- **Port 8000 already in use:** Change `API_PORT` in `.env` and restart.
- **Slow video processing on CPU:** Lower `Inference Resolution (imgsz)` to `480` or `320` in Detection Studio / Tracking Analysis / Settings.
- **Database locked or reset needed:** Stop the server and remove `data/database/app.db`; restarting recreates an empty schema automatically.
