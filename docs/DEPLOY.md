# Deploy va Google bilan kirish (4-bosqich)

> Bu hujjat — qadamlar. **Deploy faqat egasi aytganda** qilinadi (Vercel/Railway `main` ga ulanadi: merge = deploy).
> Kalitlar (Client Secret, `SECRET_KEY`, bot token) **faqat** `.env` va hosting sozlamalarida — repoga, chatga yoki logga yozilmaydi.

## 1. Muhit o'zgaruvchilari (qiymatsiz)

| O'zgaruvchi            | Qayerda            | Nima                                                                                     |
| ---------------------- | ------------------ | ---------------------------------------------------------------------------------------- |
| `DATABASE_URL`         | API (Railway)      | PostgreSQL ulanishi (Railway Postgres beradi)                                            |
| `REDIS_URL`            | API, bot (Railway) | Redis (BullMQ, 7-bosqich)                                                                |
| `SECRET_KEY`           | API                | Tasodifiy uzun qator (kelajakdagi imzolar uchun)                                         |
| `PORT`                 | API                | Railway o'zi beradi                                                                      |
| `NODE_ENV`             | API, web           | `production` — dev "Rol" va `x-dev-*` sarlavhalari o'chadi                               |
| `WEB_ORIGIN`           | API                | Web manzili(lari), vergul bilan: `https://<web-domen>` (CORS + Google'dan qaytish)       |
| `API_PUBLIC_URL`       | API                | API'ning tashqi manzili: `https://<api-domen>` (Google redirect URI shundan)             |
| `COOKIE_SAMESITE`      | API                | `lax` (web va API bitta sayt ostida) yoki `none` (boshqa domenlarda — 4-bo'limga qarang) |
| `GOOGLE_CLIENT_ID`     | API                | Google OAuth Web client ID                                                               |
| `GOOGLE_CLIENT_SECRET` | API                | Google OAuth Web client secret                                                           |
| `NEXT_PUBLIC_API_URL`  | web (Vercel)       | API manzili: `https://<api-domen>`                                                       |
| `ANTHROPIC_API_KEY`    | API                | Claude (10–12-bosqichlar)                                                                |
| `TELEGRAM_BOT_TOKEN`   | bot                | Telegram bot (7-bosqich)                                                                 |

Mahalliy ishlash: ildizdagi `.env` (namunasi `.env.example`). `GOOGLE_CLIENT_ID/SECRET` bo'lmasa — kirish sahifasida Google tugmasi o'chiq turadi va "hali sozlanmagan" yozuvi chiqadi; telefon/parol bilan kirish ishlaydi.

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
     - production: `https://<api-domen>/api/auth/google/callback`
   - Authorized JavaScript origins shart emas (kirish server orqali).
4. Hosil bo'lgan **Client ID** va **Client secret** ni `.env` (mahalliy) va Railway API servisi o'zgaruvchilariga yozing: `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`.
5. API'ni qayta ishga tushiring → kirish sahifasida "Google bilan davom etish" faollashadi.

**Qoida:** Google bilan kirganda hisob **yaratilmaydi**. Email zavuch/direktor kiritgan hisobdagi emailga mos kelishi kerak; topilmasa — "Hisob topilmadi, maktabga murojaat qiling". Tasdiqlanmagan o'quvchi va uning ota-onasi Google bilan ham kira olmaydi.

## 3. Railway (API + PostgreSQL)

1. Railway → **New project** → **Deploy from GitHub repo** → shu repo, branch `main`.
2. **Add → Database → PostgreSQL** — `DATABASE_URL` API servisiga ulanadi (Variables → Reference).
3. API servisi:
   - Root directory: repo ildizi (pnpm monorepo);
   - Build: `pnpm install --frozen-lockfile && pnpm --filter @toshbekov/api build`
   - Pre-deploy (migratsiya): `pnpm --filter @toshbekov/api exec prisma migrate deploy`
   - Start: `pnpm --filter @toshbekov/api start`
   - Variables: 1-bo'limdagi API o'zgaruvchilari (`NODE_ENV=production`, `WEB_ORIGIN`, `API_PUBLIC_URL`, `COOKIE_SAMESITE`, `GOOGLE_*`, `SECRET_KEY`).
4. **Settings → Networking → Generate domain** (yoki o'z domeningiz) → shu manzil `API_PUBLIC_URL` va Google redirect URI'ga yoziladi.
5. Tekshiruv: `GET https://<api-domen>/health` → `{ "status": "ok", "db": "ok" }`.
6. Birinchi direktor hisobi: production bazada namunaviy seed ishlatilmaydi. Direktor hisobini bir marta qo'lda yaratish (alohida skript — 13-bosqichda; hozircha Railway konsolida `prisma` orqali), keyin u ustoz va xodim hisoblarini, zavuch esa o'quvchilarni kiritadi.

## 4. Vercel (web)

1. Vercel → **Add New → Project** → shu repo, branch `main`.
2. Root directory: `apps/web`; Framework: Next.js; Install: `pnpm install` (monorepo ildizidan).
3. Environment variables: `NEXT_PUBLIC_API_URL=https://<api-domen>`.
4. Domen ulangach — o'sha manzilni API'dagi `WEB_ORIGIN` ga yozing.

**Sessiya cookie'si va domenlar:**

- **Tavsiya:** web va API bitta sayt ostida (masalan `app.maktab.uz` va `api.maktab.uz`) — `COOKIE_SAMESITE=lax`, cookie `Secure` (productionda avtomatik).
- Agar web `*.vercel.app`, API `*.up.railway.app` da bo'lsa (turli saytlar) — `COOKIE_SAMESITE=none` (cookie `Secure` bo'ladi); ba'zi brauzerlar uchinchi tomon cookie'larini cheklaydi, shuning uchun o'z domeni afzal.

## 5. Deploydan keyingi tekshiruv ro'yxati

- [ ] `/health` → ok; migratsiyalar qo'llangan (`prisma migrate status`).
- [ ] Kirish sahifasi: Google tugmasi faol (kalitlar bor), telefon/parol ishlaydi.
- [ ] Productionda "Rol: …" tugmasi yo'q, `x-dev-role` sarlavhasi bilan so'rov → 401.
- [ ] Noma'lum Google email → "Hisob topilmadi".
- [ ] 5 ta noto'g'ri paroldan keyin → "Juda ko'p urinish".
- [ ] Chiqish / barcha qurilmalardan chiqish ishlaydi.
- [ ] Zavuch o'quvchi kiritadi → direktor navbatida ko'rinadi → tasdiqlagach o'quvchi/ota-ona kira oladi.
