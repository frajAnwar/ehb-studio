@echo off
setlocal EnableExtensions
title EHB.KR Kick Studio Launcher
cd /d "%~dp0"

set "SETUP_MARKER=%~dp0data\.setup-done"
set "OBS_JSON=%APPDATA%\obs-studio\basic\scenes\EHB_KR_Kick_Studio.json"

echo.
echo ====================================================
echo   EHB.KR — KICK BROADCAST STUDIO
echo ====================================================
echo.

if not exist "%SETUP_MARKER%" goto :ASK_FIRST_SETUP
if not exist "%OBS_JSON%" goto :ASK_FIRST_SETUP

echo [OK] OBS Auto-Setup already completed.
echo.
echo   [1] Start Studio ^& Open Admin (auto-starts in 3s)
echo   [2] Re-run OBS Auto-Setup
echo   [3] Open Stinger Transition Generator
echo.
choice /C 123 /N /T 3 /D 1 /M "Select option: "
if errorlevel 3 goto :OPEN_STINGER
if errorlevel 2 goto :RUN_SETUP
goto :START_SERVER

:ASK_FIRST_SETUP
echo [!] EHB.KR OBS Scene Collection is not set up yet.
choice /C YN /M "Run OBS Auto-Setup now (adds EHB.KR Kick Studio collection to OBS)?"
if errorlevel 2 goto :START_SERVER

:RUN_SETUP
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0scripts\setup-obs.ps1"
echo.

:START_SERVER
powershell -NoProfile -ExecutionPolicy Bypass -Command "try { $null = Invoke-RestMethod 'http://localhost:3850/api/info' -TimeoutSec 2; exit 0 } catch { exit 1 }"
if %errorlevel%==0 (
  echo [OK] Server already running on http://localhost:3850
) else (
  echo [..] Starting EHB.KR Broadcast Server on port 3850...
  start "EHB.KR Broadcast Server" /MIN cmd /c "cd /d ""%~dp0"" && node server.js"
  powershell -NoProfile -ExecutionPolicy Bypass -Command "for($i=0;$i -lt 25;$i++){try{$null=Invoke-RestMethod 'http://localhost:3850/api/info' -TimeoutSec 1; exit 0}catch{Start-Sleep -Milliseconds 300}}; exit 1"
)

start "" "http://localhost:3850"
echo [OK] Opened EHB.KR Studio in your browser!
goto :EOF

:OPEN_STINGER
call :START_SERVER_ONLY
start "" "http://localhost:3850/overlays/stinger.html"
goto :EOF

:START_SERVER_ONLY
powershell -NoProfile -ExecutionPolicy Bypass -Command "try { $null = Invoke-RestMethod 'http://localhost:3850/api/info' -TimeoutSec 2; exit 0 } catch { exit 1 }"
if not %errorlevel%==0 (
  start "EHB.KR Broadcast Server" /MIN cmd /c "cd /d ""%~dp0"" && node server.js"
  powershell -NoProfile -ExecutionPolicy Bypass -Command "for($i=0;$i -lt 25;$i++){try{$null=Invoke-RestMethod 'http://localhost:3850/api/info' -TimeoutSec 1; exit 0}catch{Start-Sleep -Milliseconds 300}}; exit 1"
)
goto :EOF
