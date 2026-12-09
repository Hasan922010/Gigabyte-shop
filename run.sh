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

wait_for_prod_ready() {
  local port="${APP_PORT:-80}"
  local base="http://localhost"
  [[ "$port" != "80" ]] && base="http://localhost:${port}"
  local lan_ip
  lan_ip="$(hostname -I 2>/dev/null | awk '{print $1}')"
  local lan_url="http://${lan_ip:-<LAN_IP>}"
  [[ "$port" != "80" ]] && lan_url="${lan_url}:${port}"

  echo "[INFO] Production xizmatlar ishga tushishi kutilmoqda..."
  for _ in $(seq 1 40); do
    if curl -sf "${base}/readyz" >/dev/null 2>&1; then
      echo ""
      echo "=========================================="
      echo " Gigabayte ERP & POS (Production LAN) ishga tushdi!"
      echo " Kompyuter : ${base}"
      echo " Telefon   : ${lan_url}"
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
  prod)
    # Build frontend bundle via cached Node image and pack into cached Nginx image (no slow Docker Hub pull).
    docker run --rm -v "${ROOT_DIR}/frontend:/app" -v gigabyte-shop_frontend_node_modules:/app/node_modules -w /app gigabayte-frontend:latest npm run build 2>/dev/null \
      || docker compose exec -T frontend npm run build 2>/dev/null \
      || true
    if [[ -d "${ROOT_DIR}/frontend/dist" ]]; then
      STAGE_DIR="$(mktemp -d)"
      cp "${ROOT_DIR}/frontend/nginx.conf" "${STAGE_DIR}/nginx.conf"
      cp -r "${ROOT_DIR}/frontend/dist" "${STAGE_DIR}/dist"
      cat > "${STAGE_DIR}/Dockerfile" <<'EOF'
FROM nginx:1.27-alpine
COPY nginx.conf /etc/nginx/conf.d/default.conf
COPY dist /usr/share/nginx/html
EXPOSE 80
CMD ["nginx", "-g", "daemon off;"]
EOF
      docker build -t gigabayte-frontend:prod "${STAGE_DIR}"
      rm -rf "${STAGE_DIR}"
    fi
    PROD_COOKIE_SECURE="${PROD_COOKIE_SECURE:-False}" \
    PROD_ALLOW_LAN_ACCESS="${PROD_ALLOW_LAN_ACCESS:-True}" \
      docker compose -f docker-compose.yml -f docker-compose.prod.yml up -d
    wait_for_prod_ready
    ;;
  prod-down|prod-stop)
    docker compose -f docker-compose.yml -f docker-compose.prod.yml down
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
    echo "Foydalanish: ./run.sh [up|prod|prod-stop|build|stop|restart|logs|test|superuser|status]"
    exit 1
    ;;
esac

