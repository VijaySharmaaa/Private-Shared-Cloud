@echo off
echo Starting MediaCloud Backend...
call .venv\Scripts\activate

REM Get port from .env file or use default 8000
for /f "tokens=2 delims==" %%a in ('findstr /C:"DJANGO_PORT" .env 2^>nul') do set DJANGO_PORT=%%a
if not defined DJANGO_PORT set DJANGO_PORT=8000

echo Starting Django on port %DJANGO_PORT%...
python manage.py runserver 0.0.0.0:%DJANGO_PORT%

