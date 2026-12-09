@echo off
setlocal
chcp 65001 >nul
cd /d "%~dp0"

echo ==========================================
echo   Gigabayte ERP / POS - Windows Docker
echo ==========================================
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

set "BUILD_FLAG="
if /i "%~1"=="--build" set "BUILD_FLAG=--build"

docker image inspect gigabayte-backend:latest >nul 2>&1
if errorlevel 1 set "BUILD_FLAG=--build"
docker image inspect gigabayte-frontend:latest >nul 2>&1
if errorlevel 1 set "BUILD_FLAG=--build"

if defined BUILD_FLAG (
    echo [1/2] Konteynerlar yig'ilmoqda va ishga tushirilmoqda...
) else (
    echo [1/2] Tayyor Docker image'lar bilan tezkor ishga tushirilmoqda...
)

docker compose up -d %BUILD_FLAG%
if errorlevel 1 (
    echo [XATO] Konteynerlarni ishga tushirishda xatolik yuz berdi.
    pause
    exit /b 1
)

echo [2/2] Xizmatlar tayyor bo'lishi kutilmoqda...
powershell -NoProfile -Command "$ok=$false; for($i=0;$i -lt 30;$i++){ try { $r=Invoke-WebRequest -UseBasicParsing -TimeoutSec 2 'http://127.0.0.1:8000/readyz'; if($r.StatusCode -eq 200){ $ok=$true; break } } catch {}; Start-Sleep -Seconds 2 }; if(-not $ok){ Write-Host '[OGOHLANTIRISH] Backend hali toliq tayyor emas, loglarni tekshiring: docker compose logs -f backend' }"

start "" "http://localhost:5173"

set "LAN_IP="
for /f "usebackq delims=" %%I in (`powershell -NoProfile -Command "(Get-NetIPAddress -AddressFamily IPv4 | Where-Object { $_.IPAddress -match '^(192\.168\.|10\.|172\.(1[6-9]|2[0-9]|3[0-1])\.)' -and $_.InterfaceAlias -notmatch 'vEthernet|WSL|Docker|Loopback' } | Select-Object -First 1 -ExpandProperty IPAddress)"`) do set "LAN_IP=%%I"

echo.
echo ==========================================
echo [TAYYOR] Dastur Docker orqali ishga tushdi:
echo   - Kompyuterda:   http://localhost:5173
if defined LAN_IP (
echo   - Telefonda:     http://%LAN_IP%:5173  (bitta Wi-Fi da^)
)
echo   - Backend API:   http://localhost:8000/api/docs/
echo   - Admin panel:   http://localhost:8000/admin/
echo.
echo To'xtatish uchun: stop-windows.bat
echo Qayta yig'ish uchun: start-windows.bat --build
echo ==========================================
pause
