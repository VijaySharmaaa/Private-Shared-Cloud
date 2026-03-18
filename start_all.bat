@echo off
echo Starting MediaCloud...
echo.

REM Get ports from .env or use defaults
if exist backend\.env (
    for /f "tokens=2 delims==" %%a in ('findstr /C:"DJANGO_PORT" backend\.env 2^>nul') do set DJANGO_PORT=%%a
    for /f "tokens=2 delims==" %%a in ('findstr /C:"FRONTEND_PORT" backend\.env 2^>nul') do set FRONTEND_PORT=%%a
)
if not defined DJANGO_PORT set DJANGO_PORT=8000
if not defined FRONTEND_PORT set FRONTEND_PORT=5173

echo Starting Backend (Django) on port %DJANGO_PORT%...
start "MediaCloud Backend" cmd /k "cd backend && call .venv\Scripts\activate && python manage.py runserver 0.0.0.0:%DJANGO_PORT%"
timeout /t 3 /nobreak >nul

echo Starting Celery Worker...
start "MediaCloud Celery" cmd /k "cd backend && call .venv\Scripts\activate && celery -A mediacloud worker --pool=solo --loglevel=info"
timeout /t 3 /nobreak >nul

echo Starting Frontend on port %FRONTEND_PORT%...
set VITE_FRONTEND_PORT=%FRONTEND_PORT%
set VITE_BACKEND_PORT=%DJANGO_PORT%
start "MediaCloud Frontend" cmd /k "cd frontend && set VITE_FRONTEND_PORT=%FRONTEND_PORT% && set VITE_BACKEND_PORT=%DJANGO_PORT% && npm run dev"

echo.
echo All services started!
echo Backend: http://localhost:%DJANGO_PORT%
echo Frontend: http://localhost:%FRONTEND_PORT%
echo.
echo To change ports, edit backend\.env file:
echo   DJANGO_PORT=%DJANGO_PORT%
echo   FRONTEND_PORT=%FRONTEND_PORT%
pause

