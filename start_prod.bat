@echo off
echo ============================================
echo   MediaCloud Production Startup
echo ============================================
echo.

:: Build frontend
echo [1/5] Building frontend...
cd frontend
call npm run build
cd ..
echo.

:: Check Redis
echo [2/5] Checking Redis...
redis-cli -p 6399 ping >nul 2>&1
if %ERRORLEVEL% NEQ 0 (
    echo Redis is not running on port 6399. Please start Memurai/Redis first.
    pause
    exit /b 1
)
echo Redis: OK
echo.

:: Start Django (runserver — uvicorn multi-worker has socket bugs on Windows)
echo [3/5] Starting Backend on port 8888...
cd backend
start "MediaCloud Backend" cmd /k "call .venv\Scripts\activate && python manage.py runserver 0.0.0.0:8888"

:: Start Celery worker
echo [4/5] Starting Celery worker...
start "MediaCloud Celery" cmd /k "call .venv\Scripts\activate && celery -A mediacloud worker --pool=solo --loglevel=info"

:: Start Celery beat
echo [5/5] Starting Celery beat...
start "MediaCloud Beat" cmd /k "call .venv\Scripts\activate && celery -A mediacloud beat --loglevel=info"
cd ..

echo.
echo ============================================
echo   All services started!
echo ============================================
echo.
echo   Backend:  http://localhost:8888
echo   Frontend: Caddy serves from frontend/dist
echo.
echo   Option A - Caddy + Tunnel:
echo     caddy run --config Caddyfile
echo     cloudflared tunnel --url http://localhost:8080
echo.
echo   Option B - Direct tunnel:
echo     cloudflared tunnel --url http://localhost:8888
echo.
pause
