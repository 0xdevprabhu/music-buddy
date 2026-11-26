@echo off
title MusicBuddy Launcher
cd /d "%~dp0"
echo ==============================================
echo   Launching MusicBuddy Full-Stack Application
echo ==============================================
echo.
echo Starting Backend (FastAPI on http://127.0.0.1:8000)...
start "MusicBuddy Backend" cmd /k "cd /d %~dp0backend && venv\Scripts\python.exe -m uvicorn main:app --reload --host 127.0.0.1 --port 8000"

echo Starting Frontend (Next.js on http://localhost:3000)...
start "MusicBuddy Frontend" cmd /k "cd /d %~dp0frontend && npm.cmd run dev"

echo.
echo Both servers are launching!
echo Backend:  http://127.0.0.1:8000
echo Frontend: http://localhost:3000
echo.
pause
