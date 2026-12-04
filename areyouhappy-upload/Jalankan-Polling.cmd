@echo off
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
  echo Node.js belum tersedia. Instal Node.js versi 22 atau lebih baru.
  pause
  exit /b 1
)
node server.js
pause
