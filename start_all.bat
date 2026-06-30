@echo off
echo ============================================
echo   MediaCloud - Starting All Services
echo ============================================
echo.

REM Get ports from .env or use defaults
if exist backend\.env (
    for /f "tokens=2 delims==" %%a in ('findstr /C:"DJANGO_PORT" backend\.env 2^>nul') do set DJANGO_PORT=%%a
    for /f "tokens=2 delims==" %%a in ('findstr /C:"FRONTEND_PORT" backend\.env 2^>nul') do set FRONTEND_PORT=%%a
)
if not defined DJANGO_PORT set DJANGO_PORT=8888
if not defined FRONTEND_PORT set FRONTEND_PORT=6969

echo [1/4] Starting Backend (Django) on port %DJANGO_PORT%...
start "MediaCloud Backend" cmd /k "cd backend && call .venv\Scripts\activate && python manage.py runserver 0.0.0.0:%DJANGO_PORT%"
timeout /t 3 /nobreak >nul

echo [2/4] Starting Celery Worker...
start "MediaCloud Celery" cmd /k "cd backend && call .venv\Scripts\activate && celery -A mediacloud worker --pool=solo --loglevel=info"
timeout /t 2 /nobreak >nul

echo [3/4] Starting Celery Beat...
start "MediaCloud Beat" cmd /k "cd backend && call .venv\Scripts\activate && celery -A mediacloud beat --loglevel=info"
timeout /t 2 /nobreak >nul

echo [4/5] Starting Frontend on port %FRONTEND_PORT%...
start "MediaCloud Frontend" cmd /k "cd frontend && npm run dev"
timeout /t 3 /nobreak >nul

echo [5/5] Starting Cloudflare Tunnel...
start "Cloudflare Tunnel" cmd /k "cloudflared tunnel --url http://localhost:%FRONTEND_PORT%"

echo.
echo ============================================
echo   All services started!
echo ============================================
echo.
echo   Backend:   http://localhost:%DJANGO_PORT%
echo   Frontend:  http://localhost:%FRONTEND_PORT%
echo   Celery:    Worker + Beat running
echo.
echo   To expose via tunnel:
echo     cloudflared tunnel --url http://localhost:%FRONTEND_PORT%
echo.
pause
