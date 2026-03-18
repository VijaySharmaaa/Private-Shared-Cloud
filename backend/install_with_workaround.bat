@echo off
echo Installing MediaCloud dependencies...
echo.
echo Step 1: Installing core dependencies (without insightface)...
call venv\Scripts\activate
pip install -r requirements-core.txt

echo.
echo Step 2: Attempting to install insightface...
echo If this fails due to file locking, wait 30 seconds and try:
echo   pip install insightface==0.7.3
echo.
timeout /t 5 /nobreak >nul
pip install insightface==0.7.3

if %ERRORLEVEL% EQU 0 (
    echo.
    echo Success! All packages installed.
) else (
    echo.
    echo insightface installation failed (likely file locking).
    echo The system will work without face recognition.
    echo.
    echo To install insightface later:
    echo   1. Close all Python processes and IDEs
    echo   2. Wait 30 seconds
    echo   3. Run: pip install insightface==0.7.3
)

pause


