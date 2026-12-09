# Gigabayte ERP & POS — Windows'da Docker orqali ishlatish va boshqa kompyuterga ko'chirish qo'llanmasi

## 1. Windows kompyuterda birinchi marta ishga tushirish

### Talablar
1. **Docker Desktop for Windows** o'rnatilgan bo'lishi kerak: [docker.com/products/docker-desktop](https://www.docker.com/products/docker-desktop/)
2. O'rnatishdan keyin **Docker Desktop** dasturini oching va pastki chap burchakda **"Engine running"** (yashil) holatiga kelishini kuting.

### Ishga tushirish (qulay 1 kliklik usullar)
- **Tezkor rejim (Dev):** Loyiha papkasidagi **`start-windows.bat`** faylini ikki marta bosing (avtomatik tayyor bo'lishini kutib brauzerda `http://localhost:5173` ni ochadi).
- **Production rejim (Nginx — tez va kam RAM):** **`start-prod-windows.bat`** faylini ikki marta bosing (`http://localhost`).
- **To'xtatish:** **`stop-windows.bat`** faylini ikki marta bosing *(ma'lumotlar bazasi saqlanib qoladi)*.
- **Terminal (PowerShell / CMD) orqali:** Loyiha papkasida quyidagi buyruqni bajaring:
  ```powershell
  copy .env.example .env
  docker compose up -d --build
  ```

### Birinchi admin foydalanuvchi yaratish (agar baza bo'sh bo'lsa)
```powershell
docker compose exec backend python manage.py createsuperuser
```

### Dasturga kirish
Brauzerda oching: **http://localhost:5173**

---

## 2. Boshqa Windows kompyuterga ko'chirish

### A) Internet bor kompyuterga ko'chirish (eng oson usul)
1. Loyiha papkasini (`Gigabyte-shop`) fleshka yoki Git orqali yangi kompyuterga ko'chiring.
2. Yangi kompyuterga **Docker Desktop** o'rnating va ishga tushiring.
3. Yangi kompyuterda **`start-windows.bat`** ni bosing (yoki `docker compose up -d --build`).

### B) Internetsiz kompyuterga ko'chirish (tayyor Docker image'lar bilan)
1. **Eski (hozirgi) kompyuterda** barcha Docker image'larni bitta arxivga saqlang:
   ```powershell
   docker compose build
   docker compose -f docker-compose.yml -f docker-compose.prod.yml build frontend
   docker save -o gigabayte-images.tar gigabayte-backend:latest gigabayte-frontend:latest gigabayte-frontend:prod postgres:15-alpine redis:7-alpine
   ```
2. **`Gigabyte-shop`** papkasini va **`gigabayte-images.tar`** faylini fleshkada yangi kompyuterga ko'chiring (Docker Desktop o'rnatilgan bo'lishi shart).
3. **Yangi kompyuterda** image'larni yuklang va ishga tushiring:
   ```powershell
   docker load -i gigabayte-images.tar
   docker compose up -d --no-build
   ```

---

## 3. Eski kompyuterdagi ma'lumotlar bazasini (tovarlar, savdolar, foydalanuvchilar) ko'chirish

Agar yangi kompyuterga **mavjud ma'lumotlar** ham o'tishi kerak bo'lsa:

1. **Eski kompyuterda** bazadan zaxira nusxa (backup) oling:
   ```powershell
   docker compose exec -T postgres pg_dump -U gigabayte -d gigabayte > backup.sql
   ```
2. `backup.sql` faylini yangi kompyuterdagi loyiha papkasiga ko'chiring.
3. **Yangi kompyuterda** konteynerlar ishga tushgandan so'ng bazaga tiklang:
   ```powershell
   Get-Content backup.sql | docker compose exec -T postgres psql -U gigabayte -d gigabayte
   docker compose restart backend
   ```
   *(CMD ishlatilsa: `docker compose exec -T postgres psql -U gigabayte -d gigabayte < backup.sql`)*

---

## 4. Telefon orqali Wi-Fi (LAN) dan kirib ishlash

1. Telefon va server kompyuter **bitta Wi-Fi tarmog'iga** ulangan bo'lishi kerak.
2. Kompyuterda `start-windows.bat` yoki `start-prod-windows.bat` ni ishga tushiring — oynada **`Telefonda: http://<IP>...`** manzili avtomatik ko'rsatiladi.
3. Shu manzilni telefon brauzerida oching (masalan `http://192.168.0.125:5173` yoki production'da `http://192.168.0.125`).
4. **Agar telefon ulanolmasa**, PowerShell'ni **Administrator** sifatida ochib Windows Firewall ruxsatini bir marta qo'shing:
   ```powershell
   New-NetFirewallRule -DisplayName "Gigabayte POS Dev (5173)" -Direction Inbound -Protocol TCP -LocalPort 5173 -Profile Private -Action Allow
   New-NetFirewallRule -DisplayName "Gigabayte POS Prod (80)" -Direction Inbound -Protocol TCP -LocalPort 80 -Profile Private -Action Allow
   ```
5. **Ilova kabi saqlash (PWA):** Telefonda Chrome → menyu (`⋮`) → **«Bosh ekranga qo'shish»** (iPhone'da Safari → *Ulashish* → **«Bosh ekranga»**).

---

## 5. Kundalik foydali buyruqlar

- **To'xtatish:** `docker compose down` *(ma'lumotlar saqlanib qoladi)*
- **Qayta ishga tushirish:** `docker compose restart`
- **Holatni tekshirish:** `docker compose ps`
- **Loglarni ko'rish:** `docker compose logs -f backend`
