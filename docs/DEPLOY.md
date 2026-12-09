# Deploy va Google bilan kirish (4-bosqich)

> Bu hujjat — qadamlar. **Deploy faqat egasi aytganda** qilinadi (Vercel/Railway `main` ga ulanadi: merge = deploy).
> Kalitlar (Client Secret, `SECRET_KEY`, bot token) **faqat** `.env` va hosting sozlamalarida — repoga, chatga yoki logga yozilmaydi.

## 1. Muhit o'zgaruvchilari (qiymatsiz)

| O'zgaruvchi            | Qayerda             | Nima                                                                                                                                                            |
| ---------------------- | ------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `DATABASE_URL`         | API (Railway)       | PostgreSQL ulanishi (Railway Postgres beradi)                                                                                                                   |
| `REDIS_URL`            | API, bot (Railway)  | Redis (BullMQ, 7-bosqich)                                                                                                                                       |
| `SECRET_KEY`           | API                 | Tasodifiy uzun qator (kelajakdagi imzolar uchun)                                                                                                                |
| `PORT`                 | API                 | Railway o'zi beradi                                                                                                                                             |
| `NODE_ENV`             | API, web            | `production` — dev "Rol" va `x-dev-*` sarlavhalari o'chadi                                                                                                      |
| `WEB_ORIGIN`           | API                 | Web manzili(lari), vergul bilan: `https://<web-domen>` (CORS + Google'dan qaytish)                                                                              |
| `WEB_URL`              | API                 | Kvitansiya QR (`/k/<token>`) va Telegram havolasi uchun asosiy web manzil. Bo'sh — `WEB_ORIGIN` dagi birinchisi. Domen almashsa faqat shu o'zgaradi             |
| `API_PUBLIC_URL`       | API                 | Google redirect URI asosi: proxy bilan `https://<web-domen>` (4-bo'lim)                                                                                         |
| `COOKIE_SAMESITE`      | API                 | `lax` (web va API bitta sayt ostida) yoki `none` (boshqa domenlarda — 4-bo'limga qarang)                                                                        |
| `GOOGLE_CLIENT_ID`     | API                 | Google OAuth Web client ID                                                                                                                                      |
| `GOOGLE_CLIENT_SECRET` | API                 | Google OAuth Web client secret                                                                                                                                  |
| `API_PROXY_TARGET`     | web (Vercel)        | API manzili `https://<api-domen>` — web `/api/*` ni shu yerga uzatadi                                                                                           |
| `NEXT_PUBLIC_API_URL`  | web (dev)           | Mahalliy: `http://localhost:4000` (proxy ishlatilmasa)                                                                                                          |
| `DIRECTOR_EMAIL/PHONE` | API (bir marta)     | Birinchi direktor hisobi (3-bo'lim)                                                                                                                             |
| `GEMINI_API_KEY`       | API                 | Google Gemini (AI mentor, tahlil, hisobot xulosasi)                                                                                                             |
| `TELEGRAM_BOT_TOKEN`   | bot                 | Telegram bot tokeni (@BotFather) — 4b-bo'lim                                                                                                                    |
| `BOT_API_SECRET`       | API va bot          | Bir xil tasodifiy qator (kamida 32 belgi) — bot ichki API'ga shu kalit bilan kiradi                                                                             |
| `API_INTERNAL_URL`     | bot                 | API manzili: Railway ichki `http://api.railway.internal:<PORT>` yoki `https://<api-domen>`                                                                      |
| `WEB_PROXY_SECRET`     | API va web (Vercel) | Bir xil tasodifiy qator (kamida 32 belgi). Web proksi mijozning haqiqiy IP'sini shu sir bilan uzatadi (login cheklovi). Bo'sh bo'lsa API Vercel IP'sini ko'radi |
| `TRUST_PROXY`          | API                 | Odatda BO'SH: productionda Railway edge (`loopback,100.64.0.0/10`). `true`/son qabul qilinmaydi. Favqulodda: `false`                                            |

Mahalliy ishlash: ildizdagi `.env` (namunasi `.env.example`). `GOOGLE_CLIENT_ID/SECRET` bo'lmasa — kirish sahifasida Google tugmasi o'chiq turadi va "hali sozlanmagan" yozuvi chiqadi; telefon/parol bilan kirish ishlaydi.

**Login cheklovi va mijoz IP'si (bosqich 22).** Zanjir: brauzer → Vercel → Railway edge → API.

- API faqat Railway edge'ning `X-Forwarded-For`iga ishonadi. Mijoz yozgan qismlar e'tiborga olinmaydi.
- Vercel orqali kelgan so'rovda haqiqiy IP `x-ts-client-ip` sarlavhasida keladi. Unga faqat `WEB_PROXY_SECRET` to'g'ri bo'lsa ishoniladi.
- Deploy'dan keyin tekshirish: `curl https://<web-domen>/api/meta/client-ip` → `source: "web-proxy"` va sizning IP'ingiz.
  `curl -H "X-Forwarded-For: 1.2.3.4" https://<api-domen>/api/meta/client-ip` → `1.2.3.4` EMAS.
- 2026-12-08 kuzatuvi: to'g'ridan-to'g'ri so'rovda API Railway edge'ning ichki bo'g'ini IP'sini (`79.127.x`) ko'radi, mijozniki emas. Soxtalab bo'lmaydi, lekin to'g'ridan-to'g'ri keluvchilar umumiy chelakka tushadi (ular uchun cheklov qattiqroq). Oddiy foydalanuvchilar web orqali keladi va haqiqiy IP sir bilan uzatiladi.

## 2. Google OAuth sozlash (Google Cloud Console)

1. https://console.cloud.google.com → yuqorida loyiha tanlash → **New project** (masalan, `ToshbekovSchool`).
2. **APIs & Services → OAuth consent screen**:
   - User type: **External** (maktab Google Workspace'da bo'lsa — Internal ham mumkin);
   - App name: `ToshbekovSchool`, support email, logo (ixtiyoriy), developer contact;
   - Scopes: faqat `openid` va `email` (boshqasi kerak emas);
   - Test rejimida bo'lsa — kirishni sinovchi emaillarni **Test users** ga qo'shing; tayyor bo'lgach **Publish app**.
3. **APIs & Services → Credentials → Create credentials → OAuth client ID**:
   - Application type: **Web application**, nom: `ToshbekovSchool web`;
   - **Authorized redirect URIs** (API manzili bilan, web emas):
     - mahalliy: `http://localhost:4000/api/auth/google/callback`
     - production: `https://<web-domen>/api/auth/google/callback` (Vercel proxy orqali — 4-bo'lim)
   - Authorized JavaScript origins shart emas (kirish server orqali).
4. Hosil bo'lgan **Client ID** va **Client secret** ni `.env` (mahalliy) va Railway API servisi o'zgaruvchilariga yozing: `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`.
5. API'ni qayta ishga tushiring → kirish sahifasida "Google bilan davom etish" faollashadi.

**Qoida:** Google bilan kirganda hisob **yaratilmaydi**. Email zavuch/direktor kiritgan hisobdagi emailga mos kelishi kerak; topilmasa — "Hisob topilmadi, maktabga murojaat qiling". Tasdiqlanmagan o'quvchi va uning ota-onasi Google bilan ham kira olmaydi.

## 3. Railway (API + PostgreSQL)

Sozlamalar repoda: `railway.json` (build, pre-deploy migratsiya, start, health-check).

1. Railway → loyiha `toshbekovschool` → **PostgreSQL** + **api** servisi (GitHub repo; 4b-bosqichda branch `bosqich-4b-deploy`, merge'dan keyin `main`).
2. API servisi:
   - Root directory: repo ildizi (pnpm monorepo); config: `railway.json`;
   - Build: `pnpm install --frozen-lockfile --prod=false && pnpm --filter @toshbekov/api build`
   - Pre-deploy (migratsiya): `pnpm --filter @toshbekov/api db:migrate` (= `prisma migrate deploy`)
   - Start: `pnpm --filter @toshbekov/api start`; Health-check: `/health`
3. **Settings → Networking → Generate domain** → `https://<api-domen>`.
4. Tekshiruv: `GET https://<api-domen>/health` → `{ "status": "ok", "db": "ok" }`.

**Namunaviy ma'lumot productionda yo'q:** `seed:sample` va `seed:reset` `NODE_ENV=production` yoki Railway muhitida (`RAILWAY_ENVIRONMENT_NAME`) darhol to'xtaydi (avtotest).

### Birinchi direktor (bir martalik)

1. API servisi o'zgaruvchilariga: `DIRECTOR_EMAIL` (Google hisobi emaili), `DIRECTOR_PHONE` (`+998XXXXXXXXX`), ixtiyoriy `DIRECTOR_NAME`.
2. Terminalda: `railway ssh --service api` → `node apps/api/dist/create-director.js`
   - parolsiz — direktor faqat **Google bilan** kiradi (email mos kelishi kerak);
   - `--password` qo'shilsa — **bir martalik parol** shu terminalga bir marta chiqadi (birinchi kirishda almashtirish majburiy). Uni deploy/pre-deploy buyrug'iga qo'ymang — chiqish logga tushadi.
3. Skript qayta ishga tushirilsa — ikkinchi direktor yaratilmaydi. Boshqa hech qanday foydalanuvchi/sinf/o'quvchi yaratilmaydi: ustoz va xodimlarni (zavuch ham) direktor, o'quvchilarni zavuch kiritadi.

## 4. Vercel (web) va cookie

1. Vercel → loyiha `toshbekovschool-web` → shu repo; Root directory: `apps/web`; Framework: Next.js (pnpm, monorepo ildizidan o'rnatiladi).
2. Environment variables (Production): **`API_PROXY_TARGET=https://<api-domen>`** (Railway manzili).
   - Web brauzerdan `https://<web-domen>/api/*` ga murojaat qiladi, Vercel uni API'ga uzatadi (`next.config.mjs` rewrites).
   - Natija: sessiya cookie'si **web domenida birinchi tomon** — Safari/iPhone ham to'smaydi, CORS kerak emas.
3. API (Railway) o'zgaruvchilari web manziliga moslanadi:
   - `WEB_ORIGIN=https://<web-domen>`
   - `API_PUBLIC_URL=https://<web-domen>` (Google redirect web domeni orqali keladi)
   - `COOKIE_SAMESITE=lax`, `NODE_ENV=production` → cookie `HttpOnly; Secure; SameSite=Lax`.
4. **Google redirect URI (production):** `https://<web-domen>/api/auth/google/callback`
   (mahalliy: `http://localhost:4000/api/auth/google/callback` — o'zgarmaydi).

Muqobil (proxy'siz): `NEXT_PUBLIC_API_URL=https://<api-domen>`, API'da `API_PUBLIC_URL=https://<api-domen>`, `COOKIE_SAMESITE=none` — lekin `*.vercel.app` va `*.up.railway.app` turli saytlar, Safari uchinchi tomon cookie'ni to'sadi. Shuning uchun proxy (yoki bitta o'z domeni) ishlatiladi.

**Maket productionda ko'rinmaydi:** `apps/web/src/config/features.ts` — faqat `LIVE_ROUTES` dagi (haqiqiy API) bo'limlar menyuda; boshqa manzil ochilsa "Bu bo'lim tayyorlanmoqda". Yangi bo'lim haqiqiy bo'lganda shu ro'yxatga qo'shiladi.

## 4b. Telegram bot (alohida Railway servisi)

Bot bazaga ulanmaydi — API'ning ichki endpointlari (`/api/internal/*`, `x-bot-secret`) orqali ishlaydi.
Xabarlar navbati bazada (`notifications_log`): bekor qilish oynasi (Sozlamalar → Yotoqxona, standart 5 s)
o'tgach bot har 2 soniyada olib yuboradi; xato bo'lsa 15/30/45… soniyadan keyin qayta urinadi, 5 urinishdan
keyin "Yetkazilmadi" — jurnaldan qayta yuboriladi. Shuning uchun Redis hozircha kerak emas.

1. @BotFather → yangi bot → token.
2. Railway → New Service → shu repo; Build: `pnpm install --frozen-lockfile --prod=false && pnpm --filter @toshbekov/bot build`, Start: `pnpm --filter @toshbekov/bot start`.
3. Bot servisi o'zgaruvchilari: `TELEGRAM_BOT_TOKEN`, `BOT_API_SECRET`, `API_INTERNAL_URL` (`http://${{api.RAILWAY_PRIVATE_DOMAIN}}:8080`). API servisiga ham xuddi shu `BOT_API_SECRET`.
   - **Deep link:** API'da `BOT_USERNAME` (masalan `ToshbekovEDUbot`) — «Telegram ulash» havola `https://t.me/<bot>?start=<KOD>` va QR beradi; Telegram'da «Start» bosilsa avtomatik ulanadi. Direktor kodi 10 daqiqa, bir marta; ota-ona kodi 24 soat, bir marta. Kodni botga qo'lda yuborish — zaxira.
   - **Polling:** bot navbatni har `BOT_POLL_MS` ms da tekshiradi (standart 5000). API bu oddiy so'rovlarni logga yozmaydi; noto'g'ri bot kaliti — `warn` bilan ko'rinadi.
   - **Sinov rejimi (standart):** API'da `TELEGRAM_DELIVERY=all` qo'yilmaguncha xabarlar faqat `TELEGRAM_TEST_PHONES` dagi raqamlarga (ota-ona yoki xodim) yuboriladi; qolganlari jurnalda «Sinov rejimi» xatosi bilan qoladi va o'zi yuborilmaydi. Ota-onalarga yuborishni yoqish: `TELEGRAM_DELIVERY=all`.
4. Ota-ona ulanishi: zavuch/direktor ota-onalar ro'yxatidan 8 belgili kod oladi → ota-ona botga `/start KOD` yoki kodni yuboradi.

## 4c. AI (Google Gemini API)

API servisiga `GEMINI_API_KEY` (Google AI Studio). Modellar env'da: `AI_MODEL_MENTOR`, `AI_MODEL_REPORT`, `AI_MODEL_ANALYSIS` (bo'sh bo'lsa `AI_MODEL_DEFAULT`, u ham bo'sh bo'lsa `gemini-2.5-flash`). Oylik chegara: `AI_MONTHLY_BUDGET_USD` (taxminiy narx `AI_PRICE_INPUT_PER_MTOK` / `AI_PRICE_OUTPUT_PER_MTOK` bo'yicha hisoblanadi; chegara tugasa mentor va tahlil to'xtaydi, hisobot xulosasiz tuziladi). Kalit bo'lmasa AI mentor,
AI tahlil va hisobot xulosasi o'chiq turadi (qolgan hamma narsa ishlaydi). Xarajat nazorati: mentor — kunlik limit
(AI Markaz → AI mentorlar), tahlil — bir o'quvchiga 10 daqiqada bir marta, hisobot xulosasi — kuniga bitta.
Gemini xavfsizlik filtri to'xtatgan so'rovga mentor muloyim rad javobini beradi; tahlil saqlanmaydi.

## 4d. Zaxira, monitoring, rejali ishlar

- **Zaxira (DB backup):** Railway → Postgres → Backups: kunlik avtomatik zaxirani yoqing. Qo'lda: `pg_dump "$DATABASE_URL" > zaxira.sql`.
- **Xatolar:** API Fastify logida (Railway → api → Logs; sezgir maydonlar `redact` bilan yashirilgan); `/health` 503 bo'lsa — DB.
- **Rejali ishlar API ichida (har daqiqa):** 18:00 — ertangi menyu; 20:00 — kunlik hisobot; dushanba 08:00 — haftalik hisobot + ota-onalarga haftalik xabar; 1-sana — oylik; 1-yanvar — yillik. API bitta nusxada ishlashi kerak (replika 1).
- **Domen:** Vercel → Domains (web). `WEB_ORIGIN` ga barcha web domenlari vergul bilan yoziladi (birinchisi asosiy), `WEB_URL` ga asosiy domen. Proksi orqali kelgan Google kirish so'rov kelgan domenda qoladi: web middleware domenni `x-ts-web-host` da beradi, API unga faqat `WEB_PROXY_SECRET` to'g'ri bo'lsa va domen `WEB_ORIGIN` da bo'lsa ishonadi. Shuning uchun Google Console'da har bir domen uchun `https://<domen>/api/auth/google/callback` redirect URI bo'lishi kerak. Yoki www'ni Vercel'da asosiy domenga yo'naltiring. `API_PUBLIC_URL` faqat proksisiz so'rovlar uchun standart. Sessiya cookie'si domenga bog'langan, shuning uchun yangi domenda qayta kirish kerak.

## 4e. Railway: Config as Code → IaC (`.railway/railway.ts`)

`railway.json` (Config as Code) 2027-01-01 gacha ishlaydi. O'rniga `.railway/railway.ts` (IaC) keladi. Holat (bosqich 24): fayl branch'da tayyor va fork'da sinalgan, production hali **eski** usulda.

- CLI kamida 5.42.1 (`npm install -g @railway/cli@latest`).
- SDK (`railway` npm paketi) repoga qo'shilmagan: u faqat lokal `plan`/`apply` uchun kerak, Railway deploy paytida `railway.ts` ni baholamaydi (fork deploy'lari SDK'siz o'tdi). Shuning uchun `pnpm-lock.yaml` o'zgarmaydi va keraksiz rebuild bo'lmaydi. Lokal: SDK'ni repodan tashqariga o'rnating (`npm i railway@3`) va `.railway/node_modules` ga junction/symlink qiling (git'ga tushmaydi).
- O'zgaruvchilar IaC'ga kiritilmagan (`variables: { managed: false }`): sirlar faylda yo'q, Railway'dagi o'zgaruvchilarga tegilmaydi.
- **Avtomatik `railway config migrate` natijasi ishlatilmaydi.** U ildizdagi `railway.json` ni uchala servisga (api, bot, backup) yozib qo'yadi: bot api'ni ishga tushirardi, backup buziladi. Fayldagi bot va backup bloklari jonli (dashboard) sozlamalarga qo'lda moslangan. `railway config plan` → «already up to date» (0 o'zgarish).
- Windows + Git Bash'da SDK CLI versiyasini `$_` orqali tekshiradi. Shunday ishga tushiring: `_="<railway.exe Windows yo'li>" <railway.exe yo'li> config plan`.

Fork sinovidan (2026-12-09) aniqlangan faktlar:

- Hech bir servisda Config File yo'li yozilmagan (`migrate status`: «No services read Config as Code»). Ildizdagi `railway.json` Railway tomonidan repo ildizidan avtomatik o'qiladi. Shu sababli bot build'ida ham api build buyrug'i ishlardi.
- Shuning uchun `migrate cutover` bu loyihada hech narsa qilmaydi («Nothing to do»), `migrate undo` esa qaytaradigan narsa topmaydi («No cutover snapshot»). Railway yangi Config File yo'lini qo'yishni ham rad etadi (CaC eskirgan), shuning uchun undo'ni fork'da haqiqiy holatda sinab bo'lmaydi.
- **Haqiqiy o'tish — `railway.json` va `apps/backup/railway.json` ni repodan o'chirish.** Fork'da ikkala fayl o'chirilgan branch'dan deploy qilindi: api build/start/preDeploy/healthcheck aynan, `/health` 200 (db ok), migratsiya «No pending»; bot o'z build buyrug'i bilan build qilindi va ishga tushdi; backup DOCKERFILE, cron `0 22 * * *`, restart NEVER saqlandi.

O'tkazish (faqat egasi «o'tkaz» degandan keyin, Toshkent 08:00–20:00 oralig'ida):

1. `main` ga `zaxira-bosqich-24` tegi, push.
2. `railway config plan` (production) → 0 o'zgarish bo'lishi shart.
3. `railway config migrate status`, `railway config migrate cutover` (kutilgan natija: «Nothing to do»).
4. Branch'da `railway.json` va `apps/backup/railway.json` o'chiriladi (`git rm`), merge, push → uchala servis deploy bo'ladi.
5. api `/health`, bot logi, backup sozlamasi (DOCKERFILE, cron, NEVER) va `railway config plan` → 0 tekshiriladi.

Orqaga qaytarish (rollback):

1. `railway config migrate undo` — faqat cutover haqiqatan yo'l saqlagan bo'lsa ishlaydi (`.railway/.cac-migration.json`). Bu loyihada saqlanmaydi, shuning uchun asosiy usul 2-qadam.
2. Fayllarni git'dan tiklang: `git checkout zaxira-bosqich-24 -- railway.json apps/backup/railway.json`, commit, push → Railway ildizdagi `railway.json` ni yana o'qiydi.
3. Tezkor yo'l: Railway → Deployments → oldingi muvaffaqiyatli deploy'ga Rollback.
4. `/health`, bot va backup holatini tekshiring.

## 5. Deploydan keyingi tekshiruv ro'yxati

- [ ] `/health` → ok; migratsiyalar qo'llangan (`prisma migrate status`).
- [ ] Kirish sahifasi: Google tugmasi faol (kalitlar bor), telefon/parol ishlaydi.
- [ ] Productionda "Rol: …" tugmasi yo'q, `x-dev-role` sarlavhasi bilan so'rov → 401.
- [ ] Noma'lum Google email → "Hisob topilmadi".
- [ ] 5 ta noto'g'ri paroldan keyin → "Juda ko'p urinish".
- [ ] Chiqish / barcha qurilmalardan chiqish ishlaydi.
- [ ] Zavuch o'quvchi kiritadi → direktor navbatida ko'rinadi → tasdiqlagach o'quvchi/ota-ona kira oladi.
