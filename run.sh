#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cd "$ROOT_DIR"

if ! command -v docker >/dev/null 2>&1; then
  echo "[XATO] Docker o'rnatilmagan. Avval Docker o'rnating." >&2
  exit 1
fi

if ! docker info >/dev/null 2>&1; then
  echo "[XATO] Docker daemon ga ulanib bo'lmadi. Agar yaqinda o'rnatgan bo'lsangiz: newgrp docker" >&2
  exit 1
fi

if [[ ! -f .env ]]; then
  echo "[INFO] .env topilmadi, .env.example dan nusxa olinmoqda..."
  cp .env.example .env
fi

CMD="${1:-up}"

wait_for_ready() {
  echo "[INFO] Xizmatlar ishga tushishi kutilmoqda..."
  for _ in $(seq 1 30); do
    if curl -sf http://localhost:8000/readyz >/dev/null 2>&1 && curl -sf http://localhost:5173 >/dev/null 2>&1; then
      echo ""
      echo "=========================================="
      echo " Gigabayte ERP & POS ishga tushdi!"
      echo " Frontend : http://localhost:5173"
      echo " Backend  : http://localhost:8000/api/docs/"
      echo " Admin    : http://localhost:8000/admin/"
      echo "=========================================="
      return 0
    fi
    sleep 2
  done
  echo "[OGOHLANTIRISH] Xizmatlar hali to'liq javob bermadi. Holatni tekshirish: ./run.sh logs"
}

case "$CMD" in
  up)
    docker compose up -d
    wait_for_ready
    ;;
  build)
    docker compose up --build -d
    wait_for_ready
    ;;
  stop|down)
    docker compose down
    ;;
  restart)
    docker compose restart
    wait_for_ready
    ;;
  logs)
    docker compose logs -f --tail=100
    ;;
  test)
    docker compose exec backend python manage.py test
    ;;
  superuser)
    docker compose exec backend python manage.py createsuperuser
    ;;
  ps|status)
    docker compose ps
    ;;
  *)
    echo "Foydalanish: ./run.sh [up|build|stop|restart|logs|test|superuser|status]"
    exit 1
    ;;
esac

