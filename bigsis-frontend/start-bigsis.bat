@echo off
setlocal EnableExtensions
title BigSis Launcher

rem ===================================================================
rem  BigSis - one-click launcher (backend + frontend + desktop app window)
rem  Double-click this file, or pin a shortcut to it on the Desktop.
rem
rem  Optional modes (from a terminal, or a shortcut with an argument):
rem    start-bigsis.bat apk     build the Android APK and open its folder
rem    start-bigsis.bat video   record the walkthrough video + sample PDF into demo\
rem ===================================================================

set "FRONTEND_DIR=%~dp0"
if "%FRONTEND_DIR:~-1%"=="\" set "FRONTEND_DIR=%FRONTEND_DIR:~0,-1%"
for %%I in ("%FRONTEND_DIR%\..\bigsis-backend") do set "BACKEND_ROOT=%%~fI"
set "APP_URL=http://localhost:5173"
set "MODE=%~1"

if /i "%MODE%"=="apk" goto mode_apk
if /i "%MODE%"=="video" goto mode_video

echo.
echo   BigSis - starting up...
echo   ------------------------------------------

rem ---------- 1. Backend (FastAPI on port 8000) ----------
call :is_listening 8000
if "%LISTENING%"=="1" (
  echo   [backend]  already running on port 8000
  goto frontend
)

set "BACKEND_DIR="
if exist "%BACKEND_ROOT%\main.py" set "BACKEND_DIR=%BACKEND_ROOT%"
if not defined BACKEND_DIR if exist "%BACKEND_ROOT%\vibecheck\main.py" set "BACKEND_DIR=%BACKEND_ROOT%\vibecheck"
if not defined BACKEND_DIR (
  echo   [backend]  main.py not found in "%BACKEND_ROOT%" or its vibecheck folder.
  echo              Continuing without the backend.
  goto frontend
)
echo   [backend]  found: %BACKEND_DIR%

rem Look for an existing virtual environment (venv / .venv) next to main.py or in the backend root.
set "VENV_ACT="
for %%D in ("%BACKEND_DIR%\venv" "%BACKEND_DIR%\.venv" "%BACKEND_ROOT%\venv" "%BACKEND_ROOT%\.venv") do (
  if not defined VENV_ACT if exist "%%~D\Scripts\activate.bat" set "VENV_ACT=%%~D\Scripts\activate.bat"
)

if defined VENV_ACT goto start_backend_venv

rem No venv: use the system Python if it already has the backend packages.
call :find_python
if not defined PY (
  echo   [backend]  Python was not found. Install Python 3.10+ from python.org and run again.
  goto frontend
)
%PY% -c "import fastapi, uvicorn, openai, multipart, dotenv" >nul 2>&1
if not errorlevel 1 goto start_backend_system

rem First run: create .venv and install requirements (one time only).
echo   [backend]  first run: creating .venv and installing requirements (this can take a minute)...
%PY% -m venv "%BACKEND_DIR%\.venv"
if errorlevel 1 (
  echo   [backend]  could not create a virtual environment.
  goto frontend
)
"%BACKEND_DIR%\.venv\Scripts\python.exe" -m pip install --disable-pip-version-check -q -r "%BACKEND_DIR%\requirements.txt"
if errorlevel 1 (
  echo   [backend]  pip install failed - check your internet connection and run again.
  goto frontend
)
set "VENV_ACT=%BACKEND_DIR%\.venv\Scripts\activate.bat"

:start_backend_venv
echo   [backend]  starting with virtual environment...
start "BigSis Backend" /min cmd /k "cd /d "%BACKEND_DIR%" && call "%VENV_ACT%" && uvicorn main:app --host 0.0.0.0 --port 8000"
goto frontend

:start_backend_system
echo   [backend]  starting with system Python...
start "BigSis Backend" /min cmd /k "cd /d "%BACKEND_DIR%" && %PY% -m uvicorn main:app --host 0.0.0.0 --port 8000"
goto frontend

rem ---------- 2. Frontend (Vite on port 5173) ----------
:frontend
cd /d "%FRONTEND_DIR%"
call :is_listening 5173
if "%LISTENING%"=="1" (
  echo   [frontend] already running on port 5173
  goto open_app
)

where npm >nul 2>&1
if errorlevel 1 (
  echo   [frontend] Node.js / npm was not found. Install Node.js 18+ from nodejs.org and run again.
  pause
  exit /b 1
)

call :ensure_packages
if errorlevel 1 (
  pause
  exit /b 1
)

echo   [frontend] starting Vite...
start "BigSis Frontend" /min cmd /k "cd /d "%FRONTEND_DIR%" && npm run dev -- --host --port 5173"

echo   [frontend] waiting for %APP_URL% ...
set /a WAITED=0
:wait_loop
curl -s -o nul "%APP_URL%" >nul 2>&1
if not errorlevel 1 goto open_app
set /a WAITED+=1
if %WAITED% geq 60 (
  echo   [frontend] still not ready after 60 seconds - opening anyway.
  goto open_app
)
ping -n 2 127.0.0.1 >nul
goto wait_loop

rem ---------- 3. Open as a desktop app window ----------
:open_app
rem Set BIGSIS_NO_OPEN=1 to start the servers without opening a window.
if defined BIGSIS_NO_OPEN goto after_open
set "BROWSER="
if exist "%ProgramFiles(x86)%\Microsoft\Edge\Application\msedge.exe" set "BROWSER=%ProgramFiles(x86)%\Microsoft\Edge\Application\msedge.exe"
if not defined BROWSER if exist "%ProgramFiles%\Microsoft\Edge\Application\msedge.exe" set "BROWSER=%ProgramFiles%\Microsoft\Edge\Application\msedge.exe"
if not defined BROWSER if exist "%ProgramFiles%\Google\Chrome\Application\chrome.exe" set "BROWSER=%ProgramFiles%\Google\Chrome\Application\chrome.exe"
if not defined BROWSER if exist "%ProgramFiles(x86)%\Google\Chrome\Application\chrome.exe" set "BROWSER=%ProgramFiles(x86)%\Google\Chrome\Application\chrome.exe"
if not defined BROWSER if exist "%LocalAppData%\Google\Chrome\Application\chrome.exe" set "BROWSER=%LocalAppData%\Google\Chrome\Application\chrome.exe"

if defined BROWSER (
  start "" "%BROWSER%" --app=%APP_URL% --window-size=430,860
) else (
  start "" "%APP_URL%"
)

:after_open

echo.
echo   BigSis is running:  %APP_URL%
call :show_lan_ip
echo   Backend and frontend run in the minimized "BigSis Backend" / "BigSis Frontend" windows.
echo   Close those windows to stop the servers.
echo.
ping -n 6 127.0.0.1 >nul
exit /b 0

rem ===================== optional modes =====================
:mode_apk
cd /d "%FRONTEND_DIR%"
call :ensure_packages || (pause & exit /b 1)
echo   [android]  building the APK (web build + Capacitor sync + Gradle)...
call npm run android:apk
if errorlevel 1 (
  echo   [android]  build failed. Needs JDK 17+ and the Android SDK - see README "Build the APK".
  pause
  exit /b 1
)
set "APK=%FRONTEND_DIR%\android\app\build\outputs\apk\debug\app-debug.apk"
echo.
echo   APK ready: %APK%
echo   Copy it to the phone and tap it to install.
explorer.exe /select,"%APK%"
pause
exit /b 0

:mode_video
cd /d "%FRONTEND_DIR%"
call :ensure_packages || (pause & exit /b 1)
echo   [video]    one-time browser download for the recorder (if needed)...
call npx playwright install chromium
call npm run build || (pause & exit /b 1)
echo   [video]    recording the walkthrough (about 2 minutes)...
call npm run demo:video
if errorlevel 1 (
  echo   [video]    recording failed.
  pause
  exit /b 1
)
explorer.exe "%FRONTEND_DIR%\demo"
pause
exit /b 0

rem ===================== helpers =====================
rem Installs npm packages on first run, and again whenever package.json / package-lock.json changed
rem (new dependencies such as the PDF libraries are picked up automatically).
:ensure_packages
where npm >nul 2>&1
if errorlevel 1 (
  echo   [frontend] Node.js / npm was not found. Install Node.js 18+ from nodejs.org and run again.
  exit /b 1
)
set "NEED_INSTALL=0"
if not exist "%FRONTEND_DIR%\node_modules\.package-lock.json" set "NEED_INSTALL=1"
if "%NEED_INSTALL%"=="0" (
  node -e "const f=require('fs'),m=p=>{try{return f.statSync(p).mtimeMs}catch(e){return 0}};process.exit(Math.max(m('package.json'),m('package-lock.json'))>m('node_modules/.package-lock.json')?1:0)"
  if errorlevel 1 set "NEED_INSTALL=1"
)
if "%NEED_INSTALL%"=="1" (
  echo   [frontend] installing / updating packages...
  call npm install --no-fund --no-audit
  if errorlevel 1 (
    echo   [frontend] npm install failed - check your internet connection and run again.
    exit /b 1
  )
)
exit /b 0

:is_listening
set "LISTENING=0"
netstat -ano -p TCP | findstr /R /C:":%~1 .*LISTENING" >nul 2>&1
if not errorlevel 1 set "LISTENING=1"
exit /b 0

:find_python
set "PY="
where py >nul 2>&1
if not errorlevel 1 (
  py -3 -c "import sys" >nul 2>&1
  if not errorlevel 1 set "PY=py -3"
)
if defined PY exit /b 0
where python >nul 2>&1
if not errorlevel 1 (
  python -c "import sys" >nul 2>&1
  if not errorlevel 1 set "PY=python"
)
exit /b 0

:show_lan_ip
for /f "tokens=2 delims=:" %%A in ('ipconfig ^| findstr /R /C:"IPv4"') do (
  for /f "tokens=* delims= " %%B in ("%%A") do (
    echo   On your phone ^(same Wi-Fi^):  http://%%B:5173
    exit /b 0
  )
)
exit /b 0
