# Gigabayte — ERP & POS Tizimi

Kompyuter, noutbuk, telefon va ehtiyot qismlar savdosi uchun 1C uslubidagi ERP va POS tizimi.

## Texnologik Stek
- **Backend:** Python 3.11+ (`uv`), Django 5.x + DRF, Django Channels + Uvicorn (ASGI), PostgreSQL 15+, Redis 7+, Celery + Celery Beat
- **Frontend:** React 18 + TypeScript + Vite, Tailwind CSS, Zustand, TanStack Query, WebSocket (`ws/store/`)

## Ishga tushirish (Docker Compose)

```bash
cp .env.example .env
docker compose up --build -d
docker compose exec backend python manage.py makemigrations
docker compose exec backend python manage.py migrate
docker compose exec backend python manage.py createsuperuser
```

- **Frontend:** `http://localhost:5173`
- **Backend API & Swagger Docs:** `http://localhost:8000/api/docs/`
- **Healthcheck:** `http://localhost:8000/readyz`

## Lokal ishlab chiqish (uv + npm)

### Backend
```bash
cd backend
uv sync
USE_SQLITE=1 USE_INMEMORY_CHANNELS=1 uv run python manage.py test
```

### Frontend
```bash
cd frontend
npm install
npm run dev
npm run build
```
