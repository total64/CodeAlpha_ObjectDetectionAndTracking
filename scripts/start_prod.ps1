# Build frontend and serve the unified production application on port 8000
$ErrorActionPreference = "Stop"
$Root = Split-Path -Parent $PSScriptRoot

Push-Location "$Root\frontend"
npm run build
Pop-Location

Push-Location $Root
.\.venv\Scripts\python.exe -m src.main
Pop-Location
