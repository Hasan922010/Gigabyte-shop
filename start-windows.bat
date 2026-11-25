@echo off
chcp 65001 >nul
echo ==========================================
echo   Gigabayte ERP / POS - Windows Docker
echo ==========================================

if not exist ".env" (
    if exist ".env.example" (
        powershell -NoProfile -Command "$k = [guid]::NewGuid().ToString('N') + [guid]::NewGuid().ToString('N'); (Get-Content '.env.example') -replace '^DJANGO_SECRET_KEY=.*', ('DJANGO_SECRET_KEY=' + $k) | Set-Content '.env'"
        echo [OK] .env fayli yangi maxfiy kalit bilan yaratildi.
    )
)

docker info >nul 2>&1
if errorlevel 1 (
    echo [XATO] Docker Desktop ishlamayapti! Avval Docker Desktop ni ishga tushiring.
    pause
    exit /b 1
)

echo Konteynerlar yig'ilmoqda va ishga tushirilmoqda...
docker compose up -d --build
if errorlevel 1 (
    echo [XATO] Konteynerlarni ishga tushirishda xatolik yuz berdi.
    pause
    exit /b 1
)

echo.
echo [TAYYOR] Dastur ishga tushdi:
echo   - Web interfeys: http://localhost:5173
echo   - Backend API:   http://localhost:8000
echo.
pause
