@echo off
setlocal
chcp 65001 >nul
cd /d "%~dp0"

echo ==============================================
echo   Gigabayte ERP / POS - Production (Docker)
echo ==============================================
echo.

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

set "APP_PORT=80"
for /f "usebackq tokens=1,* delims==" %%A in (".env") do (
    if /i "%%A"=="APP_PORT" set "APP_PORT=%%B"
)

set "BUILD_FLAG="
if /i "%~1"=="--build" set "BUILD_FLAG=--build"

docker image inspect gigabayte-backend:latest >nul 2>&1
if errorlevel 1 set "BUILD_FLAG=--build"
docker image inspect gigabayte-frontend:prod >nul 2>&1
if errorlevel 1 set "BUILD_FLAG=--build"

if defined BUILD_FLAG (
    echo [1/2] Production konteynerlar yig'ilmoqda va ishga tushirilmoqda...
) else (
    echo [1/2] Production konteynerlar ishga tushirilmoqda...
)

docker compose -f docker-compose.yml -f docker-compose.prod.yml up -d %BUILD_FLAG%
if errorlevel 1 (
    echo [XATO] Production konteynerlarni ishga tushirishda xatolik yuz berdi.
    pause
    exit /b 1
)

if "%APP_PORT%"=="80" (
    set "APP_URL=http://localhost"
) else (
    set "APP_URL=http://localhost:%APP_PORT%"
)

echo [2/2] Xizmatlar tayyor bo'lishi kutilmoqda (%APP_URL%/readyz)...
powershell -NoProfile -Command "$ok=$false; for($i=0;$i -lt 30;$i++){ try { $r=Invoke-WebRequest -UseBasicParsing -TimeoutSec 2 '%APP_URL%/readyz'; if($r.StatusCode -eq 200){ $ok=$true; break } } catch {}; Start-Sleep -Seconds 2 }; if(-not $ok){ Write-Host '[OGOHLANTIRISH] Xizmat hali toliq tayyor emas, loglarni tekshiring: docker compose logs -f' }"

start "" "%APP_URL%"

set "LAN_IP="
for /f "usebackq delims=" %%I in (`powershell -NoProfile -Command "(Get-NetIPAddress -AddressFamily IPv4 | Where-Object { $_.IPAddress -match '^(192\.168\.|10\.|172\.(1[6-9]|2[0-9]|3[0-1])\.)' -and $_.InterfaceAlias -notmatch 'vEthernet|WSL|Docker|Loopback' } | Select-Object -First 1 -ExpandProperty IPAddress)"`) do set "LAN_IP=%%I"
set "LAN_URL="
if defined LAN_IP (
    if "%APP_PORT%"=="80" (
        set "LAN_URL=http://%LAN_IP%"
    ) else (
        set "LAN_URL=http://%LAN_IP%:%APP_PORT%"
    )
)

echo.
echo ==============================================
echo [TAYYOR] Production rejimda ishga tushdi:
echo   - Kompyuterda:   %APP_URL%
if defined LAN_URL (
echo   - Telefonda:     %LAN_URL%  (bitta Wi-Fi da^)
)
echo   - API Docs:      %APP_URL%/api/docs/
echo   - Admin panel:   %APP_URL%/admin/
echo.
echo To'xtatish uchun: stop-windows.bat
echo Qayta yig'ish uchun: start-prod-windows.bat --build
echo ==============================================
pause
