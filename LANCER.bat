@echo off
title Vrai ou Bluff
chcp 65001 >nul
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
  echo Node.js est necessaire : installez-le depuis https://nodejs.org puis relancez.
  pause
  exit /b
)
node server.js
pause
