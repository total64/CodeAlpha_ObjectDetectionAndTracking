# Start backend (FastAPI) and frontend (Vite dev server) for local development
$ErrorActionPreference = "Stop"
$Root = Split-Path -Parent $PSScriptRoot

Start-Process powershell -ArgumentList "-NoExit", "-Command", "cd '$Root'; .\.venv\Scripts\python.exe -m src.main"
Start-Process powershell -ArgumentList "-NoExit", "-Command", "cd '$Root\frontend'; npm run dev"
Write-Host "Started Backend (http://127.0.0.1:8000) and Frontend (http://localhost:5173)"
