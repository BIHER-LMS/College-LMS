@echo off
echo Starting College LMS Backend (port 4000) and Frontend (port 5173)...
start "College-LMS Backend" cmd /k "cd /d "%~dp0backend" && npm run dev"
start "College-LMS Frontend" cmd /k "cd /d "%~dp0frontend" && npm run dev"
