@echo off
title MusicBuddy Backend Server
cd /d "%~dp0"
echo Starting FastAPI Backend on http://127.0.0.1:8000 ...
venv\Scripts\python.exe -m uvicorn main:app --reload --host 127.0.0.1 --port 8000
pause
