@echo off
setlocal
chcp 65001 >nul
cd /d "%~dp0"

echo ==========================================
echo   Gigabayte ERP / POS - Docker To'xtatish
echo ==========================================
echo.

docker info >nul 2>&1
if errorlevel 1 (
    echo [XATO] Docker Desktop ishlamayapti.
    pause
    exit /b 1
)

docker compose -f docker-compose.yml -f docker-compose.prod.yml down
if errorlevel 1 (
    docker compose down
)

echo.
echo [TAYYOR] Barcha konteynerlar to'xtatildi (ma'lumotlar bazasi saqlanib qoldi).
pause
