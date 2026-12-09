<<<<<<< HEAD
@echo off
setlocal
chcp 65001 >nul
cd /d "%~dp0"

echo ==========================================
echo   Gigabayte ERP / POS - Windows 11 Install
echo ==========================================
echo.

REM 1. Python 3.11+ tekshiruvi
set "PY_CMD="
where py >nul 2>&1 && (
    py -3 -c "import sys; raise SystemExit(0 if sys.version_info >= (3, 11) else 1)" >nul 2>&1 && set "PY_CMD=py -3"
)
if not defined PY_CMD (
    where python >nul 2>&1 && (
        python -c "import sys; raise SystemExit(0 if sys.version_info >= (3, 11) else 1)" >nul 2>&1 && set "PY_CMD=python"
    )
)
if not defined PY_CMD (
    echo [XATO] Python 3.11 yoki undan yuqori versiya topilmadi.
    echo        Yuklab olish: https://www.python.org/downloads/  ("Add python.exe to PATH" ni belgilang^)
    pause
    exit /b 1
)

REM 2. Node.js / npm tekshiruvi
where npm >nul 2>&1
if errorlevel 1 (
    echo [XATO] Node.js / npm topilmadi.
    echo        Yuklab olish: https://nodejs.org/  (LTS versiya^)
    pause
    exit /b 1
)

REM 3. Local Windows .env yaratish (agar mavjud bo'lmasa)
if not exist ".env" (
    echo [1/4] Local .env fayli yaratilmoqda (SQLite + InMemory rejim^)...
    %PY_CMD% -c "import secrets; from pathlib import Path; Path('.env').write_text(f'# Local Windows 11 config\nDJANGO_SECRET_KEY={secrets.token_hex(32)}\nDJANGO_DEBUG=True\nDJANGO_ALLOWED_HOSTS=localhost,127.0.0.1\nCORS_ALLOWED_ORIGINS=http://localhost:5173,http://127.0.0.1:5173\nUSE_SQLITE=True\nUSE_INMEMORY_CHANNELS=True\nREDIS_URL=\nCBU_USD_API_URL=https://cbu.uz/uz/arkhiv-kursov-valyut/json/USD/\nCURRENCY_AUTO_SYNC=True\n', encoding='utf-8')"
    if errorlevel 1 (
        echo [XATO] .env faylini yaratib bo'lmadi.
        pause
        exit /b 1
    )
) else (
    echo [1/4] .env fayli mavjud - o'zgartirilmadi.
)

REM 4. Backend virtualenv va Python kutubxonalari
echo [2/4] Backend virtual muhit (.venv^) va Python kutubxonalari o'rnatilmoqda...
if not exist "backend\.venv\Scripts\python.exe" (
    %PY_CMD% -m venv "backend\.venv"
    if errorlevel 1 (
        echo [XATO] Python venv yaratishda xatolik.
        pause
        exit /b 1
    )
)

"backend\.venv\Scripts\python.exe" -m pip install --upgrade pip
if errorlevel 1 (
    echo [XATO] pip yangilashda xatolik.
    pause
    exit /b 1
)

"backend\.venv\Scripts\python.exe" -c "import subprocess, sys, tomllib; deps = tomllib.load(open('backend/pyproject.toml', 'rb'))['project']['dependencies']; subprocess.check_call([sys.executable, '-m', 'pip', 'install', *deps])"
if errorlevel 1 (
    echo [XATO] Backend kutubxonalarini o'rnatishda xatolik.
    pause
    exit /b 1
)

REM 5. Ma'lumotlar bazasi migratsiyalari
echo [3/4] Ma'lumotlar bazasi migratsiyalari qo'llanmoqda...
"backend\.venv\Scripts\python.exe" "backend\manage.py" migrate --noinput
if errorlevel 1 (
    echo [XATO] Migratsiyalarni qo'llashda xatolik. Agar PostgreSQL ishlatsangiz, servis yoqilganini tekshiring.
    pause
    exit /b 1
)

REM 6. Frontend npm kutubxonalari
echo [4/4] Frontend kutubxonalari (npm^) o'rnatilmoqda...
pushd "frontend"
if exist "package-lock.json" (
    call npm ci
    if errorlevel 1 call npm install
) else (
    call npm install
)
if errorlevel 1 (
    popd
    echo [XATO] Frontend kutubxonalarini o'rnatishda xatolik.
    pause
    exit /b 1
)
popd

echo.
echo ==========================================
echo [TAYYOR] Barcha kutubxonalar o'rnatildi!
echo   1. Admin yaratish (birinchi marta):
echo      backend\.venv\Scripts\python.exe backend\manage.py createsuperuser
echo   2. Loyihani ishga tushirish:
echo      run.bat
echo ==========================================
pause
=======
@echo off
setlocal
chcp 65001 >nul
cd /d "%~dp0"

echo ==========================================
echo   Gigabayte ERP / POS - Windows 11 Install
echo ==========================================
echo.

REM 1. Python 3.11+ tekshiruvi
set "PY_CMD="
where py >nul 2>&1 && (
    py -3 -c "import sys; raise SystemExit(0 if sys.version_info >= (3, 11) else 1)" >nul 2>&1 && set "PY_CMD=py -3"
)
if not defined PY_CMD (
    where python >nul 2>&1 && (
        python -c "import sys; raise SystemExit(0 if sys.version_info >= (3, 11) else 1)" >nul 2>&1 && set "PY_CMD=python"
    )
)
if not defined PY_CMD (
    echo [XATO] Python 3.11 yoki undan yuqori versiya topilmadi.
    echo        Yuklab olish: https://www.python.org/downloads/  ("Add python.exe to PATH" ni belgilang^)
    pause
    exit /b 1
)

REM 2. Node.js / npm tekshiruvi
where npm >nul 2>&1
if errorlevel 1 (
    echo [XATO] Node.js / npm topilmadi.
    echo        Yuklab olish: https://nodejs.org/  (LTS versiya^)
    pause
    exit /b 1
)

REM 3. Local Windows .env yaratish (agar mavjud bo'lmasa)
if not exist ".env" (
    echo [1/4] Local .env fayli yaratilmoqda (SQLite + InMemory rejim^)...
    %PY_CMD% -c "import secrets; from pathlib import Path; Path('.env').write_text(f'# Local Windows 11 config\nDJANGO_SECRET_KEY={secrets.token_hex(32)}\nDJANGO_DEBUG=True\nDJANGO_ALLOWED_HOSTS=localhost,127.0.0.1\nCORS_ALLOWED_ORIGINS=http://localhost:5173,http://127.0.0.1:5173\nUSE_SQLITE=True\nUSE_INMEMORY_CHANNELS=True\nREDIS_URL=\nCBU_USD_API_URL=https://cbu.uz/uz/arkhiv-kursov-valyut/json/USD/\nCURRENCY_AUTO_SYNC=True\n', encoding='utf-8')"
    if errorlevel 1 (
        echo [XATO] .env faylini yaratib bo'lmadi.
        pause
        exit /b 1
    )
) else (
    echo [1/4] .env fayli mavjud - o'zgartirilmadi.
)

REM 4. Backend virtualenv va Python kutubxonalari
echo [2/4] Backend virtual muhit (.venv^) va Python kutubxonalari o'rnatilmoqda...
if not exist "backend\.venv\Scripts\python.exe" (
    %PY_CMD% -m venv "backend\.venv"
    if errorlevel 1 (
        echo [XATO] Python venv yaratishda xatolik.
        pause
        exit /b 1
    )
)

"backend\.venv\Scripts\python.exe" -m pip install --upgrade pip
if errorlevel 1 (
    echo [XATO] pip yangilashda xatolik.
    pause
    exit /b 1
)

"backend\.venv\Scripts\python.exe" -c "import subprocess, sys, tomllib; deps = tomllib.load(open('backend/pyproject.toml', 'rb'))['project']['dependencies']; subprocess.check_call([sys.executable, '-m', 'pip', 'install', *deps])"
if errorlevel 1 (
    echo [XATO] Backend kutubxonalarini o'rnatishda xatolik.
    pause
    exit /b 1
)

REM 5. Ma'lumotlar bazasi migratsiyalari
echo [3/4] Ma'lumotlar bazasi migratsiyalari qo'llanmoqda...
"backend\.venv\Scripts\python.exe" "backend\manage.py" migrate --noinput
if errorlevel 1 (
    echo [XATO] Migratsiyalarni qo'llashda xatolik. Agar PostgreSQL ishlatsangiz, servis yoqilganini tekshiring.
    pause
    exit /b 1
)

REM 6. Frontend npm kutubxonalari
echo [4/4] Frontend kutubxonalari (npm^) o'rnatilmoqda...
pushd "frontend"
if exist "package-lock.json" (
    call npm ci
    if errorlevel 1 call npm install
) else (
    call npm install
)
if errorlevel 1 (
    popd
    echo [XATO] Frontend kutubxonalarini o'rnatishda xatolik.
    pause
    exit /b 1
)
popd

echo.
echo ==========================================
echo [TAYYOR] Barcha kutubxonalar o'rnatildi!
echo   1. Admin yaratish (birinchi marta):
echo      backend\.venv\Scripts\python.exe backend\manage.py createsuperuser
echo   2. Loyihani ishga tushirish:
echo      run.bat
echo ==========================================
pause
>>>>>>> 14891ca28f312b428886a75a5908db9a8c43f47c
