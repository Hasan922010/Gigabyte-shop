<<<<<<< HEAD
@echo off
setlocal
chcp 65001 >nul
cd /d "%~dp0"

echo ==========================================
echo   Gigabayte ERP / POS - Windows 11 Local
echo ==========================================
echo.

if not exist "backend\.venv\Scripts\python.exe" (
    echo [XATO] Backend virtual muhit topilmadi. Avval install.bat ni ishga tushiring.
    pause
    exit /b 1
)

if not exist "frontend\node_modules" (
    echo [XATO] Frontend kutubxonalari topilmadi. Avval install.bat ni ishga tushiring.
    pause
    exit /b 1
)

if not exist ".env" (
    echo [XATO] .env fayli topilmadi. Avval install.bat ni ishga tushiring.
    pause
    exit /b 1
)

echo [1/3] Migratsiyalar tekshirilmoqda...
"backend\.venv\Scripts\python.exe" "backend\manage.py" migrate --noinput
if errorlevel 1 (
    echo [XATO] Migratsiya bajarilmadi. .env sozlamalarini tekshiring.
    pause
    exit /b 1
)

echo [2/3] Backend (http://127.0.0.1:8000^) ishga tushirilmoqda...
start "Gigabayte Backend" /D "%~dp0backend" cmd /k ""%~dp0backend\.venv\Scripts\python.exe" -m uvicorn config.asgi:application --host 127.0.0.1 --port 8000 --reload"

echo [3/3] Frontend (http://localhost:5173^) ishga tushirilmoqda...
start "Gigabayte Frontend" /D "%~dp0frontend" cmd /k "npm run dev"

timeout /t 3 /nobreak >nul
start "" "http://localhost:5173"

echo.
echo ==========================================
echo [TAYYOR] Loyiha local rejimda ishga tushdi:
echo   Frontend : http://localhost:5173
echo   Backend  : http://127.0.0.1:8000/api/docs/
echo   Admin    : http://127.0.0.1:8000/admin/
echo.
echo To'xtatish uchun ochilgan Backend va Frontend oynalarini yoping.
echo ==========================================
pause
=======
@echo off
setlocal
chcp 65001 >nul
cd /d "%~dp0"

echo ==========================================
echo   Gigabayte ERP / POS - Windows 11 Local
echo ==========================================
echo.

if not exist "backend\.venv\Scripts\python.exe" (
    echo [XATO] Backend virtual muhit topilmadi. Avval install.bat ni ishga tushiring.
    pause
    exit /b 1
)

if not exist "frontend\node_modules" (
    echo [XATO] Frontend kutubxonalari topilmadi. Avval install.bat ni ishga tushiring.
    pause
    exit /b 1
)

if not exist ".env" (
    echo [XATO] .env fayli topilmadi. Avval install.bat ni ishga tushiring.
    pause
    exit /b 1
)

echo [1/3] Migratsiyalar tekshirilmoqda...
"backend\.venv\Scripts\python.exe" "backend\manage.py" migrate --noinput
if errorlevel 1 (
    echo [XATO] Migratsiya bajarilmadi. .env sozlamalarini tekshiring.
    pause
    exit /b 1
)

echo [2/3] Backend (http://127.0.0.1:8000^) ishga tushirilmoqda...
start "Gigabayte Backend" /D "%~dp0backend" cmd /k ""%~dp0backend\.venv\Scripts\python.exe" -m uvicorn config.asgi:application --host 127.0.0.1 --port 8000 --reload"

echo [3/3] Frontend (http://localhost:5173^) ishga tushirilmoqda...
start "Gigabayte Frontend" /D "%~dp0frontend" cmd /k "npm run dev"

timeout /t 3 /nobreak >nul
start "" "http://localhost:5173"

echo.
echo ==========================================
echo [TAYYOR] Loyiha local rejimda ishga tushdi:
echo   Frontend : http://localhost:5173
echo   Backend  : http://127.0.0.1:8000/api/docs/
echo   Admin    : http://127.0.0.1:8000/admin/
echo.
echo To'xtatish uchun ochilgan Backend va Frontend oynalarini yoping.
echo ==========================================
pause
>>>>>>> 14891ca28f312b428886a75a5908db9a8c43f47c
