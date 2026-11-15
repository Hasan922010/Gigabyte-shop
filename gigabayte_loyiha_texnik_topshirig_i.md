# TEXNIK TOPSHIRIQ (TZ) — v2.0 (To'liq spetsifikatsiya)

**Loyiha nomi:** "Gigabayte" — Kompyuter va texnika savdosi uchun ERP va POS tizimi

**Maqsadli platforma:** Web (Desktop va Mobil brauzerlar uchun to'liq moslashuvchan — Responsive)

**UI/UX Konsepsiyasi:** 1C Enterprise uslubidagi tezkor, minimalist, klaviatura yordamida boshqarishga (hotkeys) moslashgan interfeys.

---

## 1. LOYIHA HAQIDA UMUMIY MA'LUMOT

"Gigabayte" do'konida kompyuter, noutbuk, telefon va ehtiyot qismlar savdosini avtomatlashtirish, seriya raqamlari (S/N, IMEI) bo'yicha ombor hisobini yuritish, valyuta kurslari asosida narx shakllantirish, kassa/nasiya nazorati hamda real vaqt rejimida (real-time) kompyuter va telefon orqali savdo qilish imkonini beruvchi yagona tizim yaratish.

---

## 2. TEXNOLOGIK STEK (TECH STACK)

### Backend:
* **Asosiy freymvork:** Python 3.11+ / Django 5.x + Django REST Framework (DRF)
* **Paketlar boshqaruvi (Package Manager):** `uv` (`pyproject.toml` va `uv.lock` asosida)
* **Real-time va WebSockets:** Django Channels + Daphne / Uvicorn (ASGI)
* **Ma'lumotlar bazasi:** PostgreSQL 15+ (Asosiy ma'lumotlar va ACID tranzaksiyalar uchun)
* **Kesh va Broker:** Redis 7+ (Channels uchun message broker hamda kunlik valyuta kursi va qoldiqlarni keshlash uchun)
* **Fon vazifalari (Background Tasks):** Celery + Celery Beat (Har kuni avtomatik valyuta kursini yangilash uchun)

### Frontend:
* **Asosiy kutubxona:** React 18+ / TypeScript (Vite asosida)
* **State Management:** Zustand + TanStack Query (React Query)
* **UI va Styling:** Tailwind CSS + Ant Design / Shadcn UI (1C uslubidagi zich jadvallar, modallar va formalar uchun moslashtirilgan)
* **Real-time aloqa:** Native WebSocket API (`react-use-websocket`)

---

## 3. LOYIHA STRUKTURASI (ANTIGRAVITY / MONOREPO ARXITEKTURASI)

```text
gigabayte-erp/
├── backend/
│   ├── config/                 # Django asosiy sozlamalari (settings, asgi.py, celery.py, urls.py)
│   ├── apps/
│   │   ├── users/              # Foydalanuvchilar, rollar (Admin, Kassir, Omborchi) va JWT auth
│   │   ├── currency/           # Valyuta kurslari (CBU API integratsiyasi va qo'lda kiritish)
│   │   ├── products/           # Tovarlar katalogi, seriya raqamlari (S/N), narx belgilash
│   │   ├── warehouse/          # Omborlar, boshlang'ich qoldiq, kirim, ko'chirish, inventarizatsiya
│   │   ├── sales/              # Savdo (POS), cheklar, kassa smenalari, mijozlar va nasiya hisobi
│   │   └── realtime/           # WebSocket consumers (qoldiq, narx va kurs o'zgarishlarini tarqatish)
│   ├── core/                   # Umumiy yordamchi funksiyalar, mixinlar, pagination, audit log
│   ├── manage.py
│   ├── pyproject.toml          # uv paketlar ro'yxati
│   └── uv.lock                 # Qulflangan versiyalar
│
├── frontend/
│   ├── src/
│   │   ├── api/                # Axios instance, API endpointlar va WebSocket ulanishlar
│   │   ├── components/         # 1C uslubidagi UI komponentlar (DataGrid, Modals, HotkeyInputs, SerialModal)
│   │   ├── layouts/            # Asosiy oyna, chap menyu (Sidebar), yuqori tablar (1C ochiq oynalar paneli)
│   │   ├── pages/
│   │   │   ├── Dashboard/      # Kunlik savdo, kassa va ombor statistikasi
│   │   │   ├── Currency/       # Valyuta kurslarini boshqarish
│   │   │   ├── Products/       # Tovarlar ro'yxati, S/N tarixi va sotish narxini belgilash hujjati
│   │   │   ├── Warehouse/      # Boshlang'ich qoldiq, Kirim, Ko'chirish, Inventarizatsiya
│   │   │   ├── Finance/        # Kassa smenalari, mijozlar qarzdorligi (Nasiya) va to'lovlar
│   │   │   └── POS/            # Tezkor savdo oynasi (Desktop va Mobil versiya)
│   │   ├── store/              # Global holat (tanlangan ombor, joriy valyuta kursi, ochiq tablar)
│   │   ├── types/              # TypeScript interfeyslar
│   │   └── utils/              # Narx formatlash, valyuta konvertatsiyasi, klaviatura tugmalari (Hotkeys)
│   ├── package.json
│   └── tsconfig.json
│
└── docker-compose.yml          # PostgreSQL, Redis, Backend, Frontend konteynerlari
```

---

## 4. MA'LUMOTLAR BAZASI SXEMASI (ASOSIY MODELLAR VA MAYDONLAR)

Barcha moliyaviy qiymatlar aniqlikni yo'qotmaslik uchun `DecimalField` tipida saqlanadi.

### 4.1. `Currency` (Valyuta kurslari)
* `id`: UUID / BigAutoField
* `date`: DateField (indexed)
* `cbu_rate`: Decimal(12, 2) — Markaziy bank kursi
* `shop_rate`: Decimal(12, 2) — Do'konning ichki sotuv kursi (asosiy hisob-kitob uchun)
* `source`: CharField (`API` yoki `MANUAL`)
* `created_by`: ForeignKey(User, null=True)
* `created_at`: DateTimeField(auto_now_add=True)

### 4.2. `Products` (Tovarlar va Narxlar)
* **Category:** `id`, `name`, `parent` (ForeignKey self)
* **Product:**
  * `id`: BigAutoField
  * `name`: CharField(255)
  * `sku`: CharField(64, unique=True) — Artikul
  * `barcode`: CharField(64, unique=True, db_index=True) — Shtrix-kod
  * `category`: ForeignKey(Category)
  * `has_serial_number`: BooleanField(default=False) — Noutbuk/telefonlar uchun `True`
  * `warranty_months`: IntegerField(default=12) — Kafolat muddati (oy)
  * `cost_price_usd`: Decimal(12, 2) — Oxirgi kirim tannarxi (USD)
  * `selling_price_usd`: Decimal(12, 2) — Belgilangan sotuv narxi (USD)
  * `fixed_price_uzs`: Decimal(15, 2, null=True) — Agar qat'iy so'mda sotilsa
  * `is_active`: BooleanField(default=True)
* **ProductSerial (Seriya raqamlari / IMEI hisobi):**
  * `id`: BigAutoField
  * `product`: ForeignKey(Product)
  * `serial_number`: CharField(128, unique=True, db_index=True)
  * `warehouse`: ForeignKey(Warehouse, null=True) — Hozir qaysi omborda turgani
  * `status`: CharField (`IN_STOCK`, `SOLD`, `DEFECTIVE`, `IN_TRANSIT`)
  * `purchase_doc`: ForeignKey(WarehouseDocument) — Qaysi hujjat bilan kelgani
  * `sale_item`: ForeignKey(SaleItem, null=True) — Qaysi chek bilan sotilgani

### 4.3. `Warehouse` (Ombor va Hujjatlar)
* **Warehouse:** `id`, `name` (Masalan: *Asosiy ombor*, *Savdo zali*), `is_default`: BooleanField
* **StockBalance (Joriy qoldiqlar):**
  * `warehouse`: ForeignKey(Warehouse)
  * `product`: ForeignKey(Product)
  * `quantity`: IntegerField(default=0)
  * *(Unique constraint: `warehouse` + `product`)*
* **WarehouseDocument (1C Hujjatlar sarlavhasi):**
  * `id`: BigAutoField
  * `doc_number`: CharField(32, unique=True) — Masalan: `IN-2026-0001`
  * `doc_type`: CharField (`INITIAL_BALANCE`, `RECEIPT`, `TRANSFER`, `INVENTORY`, `WRITE_OFF`, `SURPLUS`)
  * `status`: CharField (`DRAFT` - Qoralama, `POSTED` - Tasdiqlangan, `CANCELLED` - Bekor qilingan)
  * `source_warehouse`: ForeignKey(Warehouse, null=True)
  * `target_warehouse`: ForeignKey(Warehouse, null=True)
  * `exchange_rate`: Decimal(12, 2) — Hujjat tuzilgan vaqtdagi kurs
  * `total_amount_usd`: Decimal(14, 2)
  * `created_by`: ForeignKey(User)
  * `posted_at`: DateTimeField(null=True)
* **WarehouseDocumentItem (Hujjat qatorlari):**
  * `document`: ForeignKey(WarehouseDocument)
  * `product`: ForeignKey(Product)
  * `quantity`: IntegerField — Hujjatdagi soni (Inventarizatsiyada: haqiqiy soni)
  * `system_quantity`: IntegerField(null=True) — Inventarizatsiya vaqtidagi tizim qoldig'i
  * `price_usd`: Decimal(12, 2)
  * `serial_numbers`: JSONField(default=list) — Biriktirilgan S/N ro'yxati

### 4.4. `Sales & Finance` (Savdo, Kassa va Nasiya)
* **Customer (Mijozlar):** `id`, `full_name`, `phone`, `debt_uzs`: Decimal(15, 2), `debt_usd`: Decimal(12, 2)
* **CashShift (Kassa smenasi):**
  * `id`, `cashier`: ForeignKey(User), `opened_at`, `closed_at`, `status` (`OPEN`, `CLOSED`), `opening_cash_uzs`, `closing_cash_uzs`
* **Sale (Savdo cheki):**
  * `id`, `receipt_number`: CharField(32, unique=True), `warehouse`: ForeignKey(Warehouse), `customer`: ForeignKey(Customer, null=True), `cashier`: ForeignKey(User), `shift`: ForeignKey(CashShift)
  * `exchange_rate`: Decimal(12, 2)
  * `total_usd`: Decimal(12, 2), `total_uzs`: Decimal(15, 2), `discount_uzs`: Decimal(15, 2)
  * `paid_cash_uzs`: Decimal(15, 2), `paid_cash_usd`: Decimal(12, 2), `paid_card_uzs`: Decimal(15, 2), `paid_transfer_uzs`: Decimal(15, 2), `debt_uzs`: Decimal(15, 2) — Nasiya qismi
  * `status`: CharField (`COMPLETED`, `RETURNED`)
* **SaleItem:**
  * `sale`: ForeignKey(Sale), `product`: ForeignKey(Product), `quantity`: IntegerField, `price_usd`: Decimal(12, 2), `price_uzs`: Decimal(15, 2), `serial_number`: ForeignKey(ProductSerial, null=True)

---

## 5. FUNKSIONAL TALABLAR VA BIZNES MANTIQ

### 5.1. Valyuta kursini boshqarish (`Currency`)
* **Avtomatik yangilanish:** Celery Beat har kuni soat `08:30` da O'zbekiston Markaziy Banki (CBU API) dan `USD` kursini tortadi. Agar do'kon kursi avtomatik rejimga qo'yilgan bo'lsa, uni yangilaydi.
* **Qo'lda kiritish:** Administrator istalgan vaqtda do'kon sotuv kursini (masalan, bozor kursiga moslab) qo'lda o'zgartira oladi.
* **Real-time sinxronizatsiya:** Kurs o'zgargan zahoti Redis kesh yangilanadi va WebSocket orqali barcha ochiq POS oynalarida so'mdagi narxlar qayta hisoblanadi.

### 5.2. Narx belgilash va Seriya raqamlari (`Products & S/N`)
* **Narx belgilash hujjati:** Tovarlarning `USD` sotuv narxini ustama foizi (`%`) yoki qo'lda kiritish orqali belgilash. Tizim so'mdagi narxni `selling_price_usd * shop_rate` formulasi bilan hisoblab, eng yaqin `1 000` so'mgacha yaxlitlaydi.
* **Seriya raqami (S/N) nazorati:** `has_serial_number=True` bo'lgan tovarlarni kirim qilishda, ko'chirishda va sotishda har bir dona tovar uchun S/N skanerlanishi shart. Sotilgan S/N bazada `SOLD` holatiga o'tadi va kafolat talonida avtomatik chop etiladi.

### 5.3. Ombor hujjatlari (`Warehouse`)
Hujjat **"Tasdiqlash" (Post)** tugmasi bosilgandagina ombor qoldiqlariga ta'sir qiladi:
1. **Boshlang'ich qoldiq:** Tizim ishga tushganda ombordagi mavjud tovarlar va ularning S/N larini kiritish.
2. **Tovar kirim:** Yetkazib beruvchidan kelgan tovarlarni `USD` narxda kirim qilish (o'rtacha tannarxni avtomatik qayta hisoblash bilan).
3. **Ombordan omborga ko'chirish:** *Asosiy ombor -> Savdo zali* o'rtasida tovar va S/N larni o'tkazish.
4. **Inventarizatsiya:** Skaner yoki telefon kamerasi orqali sanash. Farq aniqlansa (kamomad yoki ortiqcha), hujjat tasdiqlanganda avtomatik `WRITE_OFF` (Hisobdan chiqarish) yoki `SURPLUS` (Ortiqcha kirim) tranzaksiyasi bajariladi.

### 5.4. Savdo (POS) va Kassa/Nasiya (`Sales`)
* **Kompyuterda:** Klaviatura tugmalari (`F2` - qidiruv, `F4` - chegirma, `F9` - to'lov oynasi, `Enter` - tasdiqlash) va shtrix-kod skaneri bilan maksimal tezkor ishlash.
* **Telefonda:** Sotuvchi do'kon ichida mijoz yonida turib telefondan qoldiqni ko'rishi, telefon kamerasi (HTML5 Barcode Scanner) orqali shtrix-kod va S/N ni o'qib savatga qo'shishi va savdoni yakunlashi mumkin.
* **Aralash to'lov va Nasiya:** Bitta chekni bir vaqtning o'zida Naqd (so'm/dollar) + Plastik karta + Nasiya (mijoz qarziga yozish) ko'rinishida yopish imkoniyati.
* **Chop etish:** 80mm/58mm termoprinterda chek va kafolat talonini (tovar nomi, S/N, kafolat muddati, sana) chop etish.

---

## 6. REAL-TIME ARXITEKTURA (REDIS + DJANGO CHANNELS)

### 6.1. Redis Kesh Strategiyasi
* `currency:current_rate` — Joriy aktiv USD kursi (TTL: 24 soat, o'zgarganda darhol yangilanadi).
* `stock:warehouse:{warehouse_id}` — Hash jadval (`product_id: quantity`) ko'rinishida barcha tovarlar qoldig'i. Qidiruv va POS oynasi to'g'ridan-to'g'ri Redis'dan o'qiydi.

### 6.2. WebSocket Protokoli (`ws/store/`)
Backend barcha ulangan mijozlarga (Kompyuter va Telefonlarga) quyidagi JSON formatida xabar yuboradi:

1. **Valyuta kursi o'zgarganda:**
```json
{
  "event": "RATE_UPDATED",
  "payload": {
    "shop_rate": 12850.00,
    "updated_at": "2026-11-13T14:20:00Z"
  }
}
```

2. **Tovar qoldig'i o'zgarganda (Savdo, Kirim, Ko'chirishdan so'ng):**
```json
{
  "event": "STOCK_UPDATED",
  "payload": {
    "warehouse_id": 1,
    "items": [
      { "product_id": 45, "new_quantity": 3 },
      { "product_id": 102, "new_quantity": 0 }
    ]
  }
}
```

3. **Narxlar yangilanganda:**
```json
{
  "event": "PRICES_UPDATED",
  "payload": {
    "product_ids": [45, 46, 89]
  }
}
```

### 6.3. Konkurentlik (Race Condition) Himoyasi
Bir vaqtning o'zida 2 ta sotuvchi oxirgi 1 dona qolgan noutbukni sotib yubormasligi uchun savdo tasdiqlanayotganda PostgreSQL darajasida `transaction.atomic()` va `StockBalance.objects.select_for_update()` qo'llaniladi.

---

## 7. UI/UX DIZAYN TALABLARI (1C ENTERPRISE USLUBI)

* **Ko'p oynali interfeys (Tabs):** Yuqori panelda ochilgan hujjatlar (*Savdo #104*, *Tovar kirim #12*, *Tovarlar ro'yxati*) tab ko'rinishida turadi. Bir oynani yopmasdan boshqasiga o'tish mumkin.
* **Zich va aniq jadvallar:** Ortiqcha bo'shliqlar va og'ir animatsiyalarsiz, klaviatura strelkalari (`Up/Down`) bilan qatorlar bo'ylab harakatlanish imkoniyati.
* **Ranglar palitrasi:** Och kulrang fon (`#F4F5F7`), oq ishchi jadvallar (`#FFFFFF`), 1C uslubidagi sariq/oltinrang (`#F5C242`) yoki to'q ko'k (`#1E40AF`) urg'u tugmalari.
* **Mobil moslashuvchanlik:** Telefon ekranida murakkab jadvallar o'rniga ixcham kartochkalar va pastki panelda tezkor tugmalar (`[Skanerlash]`, `[Savat (2)]`, `[To'lov]`) joylashadi.

---

## 8. XAVFSIZLIK VA ROLLAR (RBAC)

| Rol | Ruxsatlar | Cheklovlar |
| :--- | :--- | :--- |
| **Administrator** | Barcha modullar, foyda-zarar hisobotlari, valyuta kursini o'zgartirish, tasdiqlangan hujjatlarni bekor qilish | Cheklov yo'q |
| **Omborchi** | Kirim, ko'chirish, inventarizatsiya hujjatlarini yaratish va tasdiqlash, S/N kiritish | Savdo qilish va foyda hisobotlarini ko'rish yopiq |
| **Kassir / Sotuvchi** | POS savdo oynasi, qoldiq va narxlarni ko'rish, mijozlar bilan hisob-kitob | Tovar tannarxini (`cost_price_usd`) va umumiy foydani ko'ra olmaydi |

---

## 9. ISHLAB CHIQISH BOSQICHLARI (ROADMAP)

1. **1-bosqich (Asos va Backend):** Monorepo strukturasi, Docker Compose, PostgreSQL, Redis, Django Channels sozlash, RBAC va Valyuta moduli (CBU API + Celery).
2. **2-bosqich (Ombor va S/N):** Tovarlar katalogi, Seriya raqamlari hisobi, Narx belgilash, Boshlang'ich qoldiq, Kirim, Ko'chirish va Inventarizatsiya APIlari.
3. **3-bosqich (Frontend 1C UI):** Asosiy layout, ko'p oynali tablar tizimi, jadvallar va ombor hujjatlari interfeysi.
4. **4-bosqich (POS, Kassa va Real-time):** Desktop va Mobil savdo oynasi, kamera orqali skanerlash, aralash to'lov/nasiya, WebSocket sinxronizatsiyasi va chek/kafolat taloni chop etish.
5. **5-bosqich (Testlash va Ishga tushirish):** Yuklama testlari (`select_for_update`), shtrix-kod skaner va termoprinterlarni ulash, do'konda joriy etish.