@echo off
cd /d %~dp0
start "ZERODAY server" /min python -X utf8 server/app.py
timeout /t 3 >nul
start "" http://127.0.0.1:8766
