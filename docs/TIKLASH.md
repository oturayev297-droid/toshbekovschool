# Zaxira va tiklash qo'llanmasi

ToshbekovSchool bazasi har kuni avtomatik zaxiralanadi. Bu hujjatda zaxira qanday ishlashi, kalitlar qayerda turishi va bazani qanday tiklash qadamma-qadam yozilgan.

## 1. Qanday ishlaydi

Har kuni **03:00 da (Toshkent)** Railway'dagi alohida `backup` cron servisi ishga tushadi. Jadval: `0 22 * * *` UTC, sozlamasi `apps/backup/railway.json` da.

1. **Nusxa.** `pg_dump -Fc` bazadan to'liq nusxa oladi. Bu tiklash uchun yaroqli format.
   - Nusxa va jadval/qator sonlari bitta snapshot'dan olinadi, shuning uchun ular aynan bir holatga tegishli.
2. **Tiklash sinovi.** Nusxa konteyner ichida vaqtinchalik bo'sh PostgreSQL'ga tiklanadi va har jadvalning qator soni solishtiriladi.
   - Farq bo'lsa, zaxira **tayyor hisoblanmaydi**: fayl yuklanmaydi va direktorga ogohlantirish ketadi.
3. **Shifrlash.** Sinovdan o'tgan nusxa **age** bilan ochiq kalitga shifrlanadi (X25519).
   - Shifrlanmagan nusxa shu zahoti o'chiriladi.
   - Shifrlanmagan fayl konteynerdan tashqariga hech qachon chiqmaydi.
   - Ish tugagach vaqtinchalik papka butunlay o'chiriladi.
4. **Yuklash.** Shifrlangan fayl va uning manifesti Railway'dan **tashqaridagi** S3-mos xotiraga yuklanadi. Asosiy xotira — Cloudflare R2, bucket `toshbekov-zaxira`. Boshqa S3-mos xotira (masalan Backblaze B2) ham ishlaydi.
5. **Eskilarni o'chirish.** 30 kundan eski zaxiralar o'chiriladi.
   - Eng yangi 3 tasi har doim qoladi: zaxira bir necha kun uzilib qolsa ham oxirgi nusxalar yo'qolmaydi.
   - Xotiraning o'zida ham 30 kunlik lifecycle qoidasi bor.
6. **Natija va xabar.** Natija API'ga yuboriladi va `backup_runs` jadvaliga yoziladi. Direktorga Telegram'da qisqa xabar ketadi:
   - muvaffaqiyatli bo'lsa: sana, hajm, jadval va qator soni;
   - xato bo'lsa: darhol ogohlantirish.

   Faylning o'zi hech qachon yuborilmaydi. Telegram sinov rejimi qoidalari amal qiladi.

7. **36 soat kuzatuvi.** API har soat oxirgi muvaffaqiyatli zaxirani tekshiradi. 36 soatdan oshgan bo'lsa ogohlantiradi, 12 soatda ko'pi bilan bir marta.

### Fayllar xotirada qanday saqlanadi

```
<bucket>/zaxira/2026/12/toshbekov-2026-12-08T220000Z.dump.age       ← shifrlangan nusxa
<bucket>/zaxira/2026/12/toshbekov-2026-12-08T220000Z.manifest.json  ← jadval/qator sonlari, sha256, hajm (maxfiy emas)
```

Fayl nomidagi vaqt UTC'da: `T220000Z` = Toshkent vaqti bilan ertasi kuni 03:00.

## 2. Kalitlar qayerda

| Kalit                                                  | Qayerda                                                                                                                           | Kimda |
| ------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------- | ----- |
| **Maxfiy kalit** `AGE-SECRET-KEY-1…` (zaxirani OCHADI) | Faqat egasida: parol menejeri va qog'oz nusxa. Railway'da, repoda, chatda, loglarda **YO'Q**                                      | Egasi |
| Ochiq kalit `age1…` (faqat shifrlaydi)                 | Railway → `backup` servisi → `BACKUP_AGE_RECIPIENT`. Maxfiy kalit faylining sarlavhasida ham yozilgan                             | —     |
| Xotira kalitlari                                       | Railway → `backup` → `R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `R2_BUCKET`. Egasining lokal `.env` ida ham bor | Egasi |
| Natija kaliti                                          | `BACKUP_API_SECRET`: `api` va `backup` servislarida bir xil qiymat                                                                | —     |

> **Muhim:** maxfiy kalitsiz zaxirani hech kim, jumladan siz ham, ocha olmaydi. Kalit yo'qolsa, eski zaxiralar foydasiz bo'lib qoladi. Kalitni kamida ikki joyda saqlang.

## 3. Zaxira ochiladimi — tekshirish (oyda bir marta tavsiya)

Bu tekshiruv bazani o'zgartirmaydi: vaqtinchalik bazaga tiklaydi, sonlarni solishtiradi va hammasini o'chiradi.

Kerak bo'ladi: Node 22, pnpm, PostgreSQL dasturlari (`pg_restore`, `initdb`, `pg_ctl`). Production bazasi 18; 2026-12-08 da PostgreSQL 17 dasturlari bilan ham tiklash sinovi o'tdi. Ishlamasa, 18-versiyani o'rnating.

- Windows'da PostgreSQL o'rnatilgan papkasini `PG_BIN` ga bering, masalan `C:/Program Files/PostgreSQL/18/bin`.

```bash
# Faylni o'zingiz yuklab olgan bo'lsangiz (Cloudflare → R2 → toshbekov-zaxira):
PG_BIN="C:/Program Files/PostgreSQL/18/bin" pnpm --filter @toshbekov/backup verify -- \
  --key "D:/xavfsiz/zaxira-kalit.txt" \
  --file "toshbekov-2026-12-08T220000Z.dump.age" \
  --manifest "toshbekov-2026-12-08T220000Z.manifest.json"

# Yoki to'g'ridan-to'g'ri R2 dan (R2_* qiymatlari ildizdagi .env dan avtomatik o'qiladi):
pnpm --filter @toshbekov/backup verify -- --key "D:/xavfsiz/zaxira-kalit.txt" \
  --s3 "zaxira/2026/12/toshbekov-2026-12-08T220000Z.dump.age"
```

Kutilgan natija: `NATIJA: tiklash sinovi O'TDI`.

Xotira kalitlari ishlayotganini tekshirish: `pnpm --filter @toshbekov/backup smoke`. Bu buyruq test faylni yuklaydi, yuklab olib solishtiradi va o'chiradi.

## 4. Bazani haqiqatda tiklash (qadamma-qadam)

Bu bo'lim baza buzilganda, ma'lumot o'chib ketganda yoki Railway yo'qolganda kerak bo'ladi.

**1. Ishni to'xtating.** Railway'da `api` servisini to'xtating (Settings → Pause yoki replikani 0 ga tushiring). Shunda tiklash paytida yangi yozuvlar tushmaydi.

**2. Kerakli zaxirani tanlang.** Cloudflare → R2 → `toshbekov-zaxira` → `zaxira/YYYY/MM/` papkasidan kerakli sanadagi `.dump.age` va `.manifest.json` fayllarini yuklab oling. Odatda eng yangisi kerak bo'ladi; ma'lumot xato o'chirilgan bo'lsa, o'chirilishidan oldingi kun.

**3. Avval tekshiring.** 3-bo'limdagi `verify` buyrug'i bilan fayl ochilishini va sonlar mosligini tekshiring.

**4. Shifrni oching.**

```bash
pnpm --filter @toshbekov/backup decrypt -- --key "D:/xavfsiz/zaxira-kalit.txt" \
  --file toshbekov-2026-12-08T220000Z.dump.age --out db.dump
```

Rasmiy `age` dasturi bilan ham ochsa bo'ladi: `age -d -i zaxira-kalit.txt -o db.dump fayl.dump.age`.

**5. Yangi bo'sh baza tayyorlang. Eski bazani bevosita ustidan yozmang.**

- **Railway bor bo'lsa:** loyihada yangi PostgreSQL servisi qo'shing (versiya 18) va uning ulanish manzilini oling. Lokal kompyuterdan ulanish uchun vaqtincha TCP Proxy (public URL) yoqing.
- **Railway yo'qolgan bo'lsa:** istalgan PostgreSQL 18 bazasi bo'ladi: yangi Railway akkaunti/loyihasi, Neon, Supabase yoki boshqa.

**6. Tiklang.**

```bash
pg_restore --no-owner --no-acl --exit-on-error --dbname "postgresql://…YANGI_BAZA…" db.dump
```

**7. Sonlarni solishtiring.** Manifestdagi `tables` bilan har jadvalning qator sonini solishtiring. 3-bo'limdagi `verify` buni avtomatik qiladi.

**8. API'ni yangi bazaga ulang.**

- `api` servisida `DATABASE_URL` ni yangi bazaga almashtiring. Railway ichida bo'lsa: `${{YangiPostgres.DATABASE_URL}}`.
- `backup` servisida ham `DATABASE_URL` ni almashtiring.
- `api` ni qayta ishga tushiring. Migratsiyalar `preDeploy` da avtomatik tekshiriladi; zaxirada ular allaqachon bor.

**9. Tekshiring.**

- `GET /health` javobi `{"status":"ok","db":"ok"}` bo'lishi kerak.
- Direktor bilan kirib ko'ring.
- O'quvchilar soni va oxirgi to'lovlarni ko'zdan kechiring.

**10. Tozalang.**

- `db.dump` faylini o'chiring: unda parol xeshlari va bolalar ma'lumotlari ochiq turadi.
- 5-qadamda TCP Proxy yoqqan bo'lsangiz, o'chiring.

**11. Hujjatlashtiring.** Qachon, qaysi zaxiradan va nima uchun tiklanganini yozib qo'ying.

> Tiklangan baza zaxira olingan paytdagi holatda bo'ladi (03:00). Shundan keyin kiritilgan ma'lumotlarni qo'lda qayta kiritish kerak.

## 5. Favqulodda holatlar

| Holat                                      | Nima qilish kerak                                                                                                                                                                                                     |
| ------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Maxfiy kalit sizib chiqdi                  | 7-bo'limdagi kabi yangi kalit juftligi yarating va `BACKUP_AGE_RECIPIENT` ni yangilang. Eski zaxiralar eski kalit bilan ochiladi va 30 kunda o'zi o'chib ketadi; xavf katta bo'lsa, ularni xotiradan qo'lda o'chiring |
| Maxfiy kalit yo'qoldi                      | Eski zaxiralarni ochib bo'lmaydi. Darhol yangi juftlik yarating va `BACKUP_AGE_RECIPIENT` ni yangilang. Keyingi zaxiradan boshlab yana himoyadasiz                                                                    |
| Xotira kalitlari sizib chiqdi              | Cloudflare → R2 → Manage API tokens'da o'sha tokenni o'chiring, yangisini yarating va `backup` servisiga kiriting. Fayllar shifrlangan, maxfiy kalitsiz o'qib bo'lmaydi                                               |
| "Zaxira OLINMADI" xabari keldi             | Railway → `backup` → Deployments → oxirgi ishning logi. Xabarda qaysi bosqich yiqilgani yozilgan                                                                                                                      |
| "36 soatdan beri zaxira yo'q" xabari keldi | `backup` servisi to'xtatilgan, cron o'chgan yoki natija API'ga yetmayapti. Railway'da servis holatini tekshiring. Qo'lda ishga tushirish uchun servisda "Run now" ni bosing                                           |

## 6. Sozlash: bir martalik, merge paytida

> **Holat:** 2026-12-08 da o'rnatildi (main `d87f68e`, teg `zaxira-bosqich-21`). Birinchi zaxira: `zaxira/2026/12/toshbekov-2026-12-08T162022Z.dump.age` — 87 KB, 37 jadval, 89 qator. Tiklash sinovi o'tdi; lokalda maxfiy kalit bilan ochib tiklandi, sonlar va sha256 mos.

**Railway `backup` servisi:**

- **Manba va sozlama:**
  - Source: shu repo, `main` branch.
  - Railway yangi servislarga Config-as-code (`railway.json`) ni qo'llamaydi. Shuning uchun sozlamalar servisning o'zida qo'lda beriladi (`apps/backup/railway.json` dagi qiymatlar):
    - Builder: Dockerfile, yo'li `apps/backup/Dockerfile` (Root Directory bo'sh — kontekst repo ildizi).
    - Cron Schedule `0 22 * * *`, Restart Policy `Never`.
    - Watch paths: `apps/backup/**`, `packages/shared/**`, `pnpm-lock.yaml`.
  - Ildizdagi `railway.json` — `api` niki; `backup` servisiga ta'sir qilmaydi.
  - Diqqat: cron servisi har deploy'da bir marta darhol ishlaydi (yangi kod bilan qo'shimcha zaxira — zararsiz).
- **O'zgaruvchilar:**
  - `DATABASE_URL=${{Postgres.DATABASE_URL}}` (ichki tarmoq).
  - `BACKUP_AGE_RECIPIENT=age1…` (faqat ochiq kalit).
  - `R2_ACCOUNT_ID` (32 belgi, 0–9 va a–f), `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `R2_BUCKET`: egasining `.env` idan.
    Endpoint avtomatik hosil qilinadi: `https://<R2_ACCOUNT_ID>.r2.cloudflarestorage.com`.
  - Boshqa S3-mos xotira uchun R2_* o'rniga: `BACKUP_S3_ENDPOINT`, `BACKUP_S3_REGION`, `BACKUP_S3_BUCKET`, `BACKUP_S3_ACCESS_KEY_ID`, `BACKUP_S3_SECRET_ACCESS_KEY`.
  - `BACKUP_PREFIX=zaxira/` (ixtiyoriy).
  - `API_INTERNAL_URL=http://${{api.RAILWAY_PRIVATE_DOMAIN}}:8080`.
  - `BACKUP_API_SECRET` — `api` servisidagi bilan bir xil.

**Railway `api` servisi:** `BACKUP_API_SECRET` (kamida 16 belgi, tasodifiy).

**Xotira:**

- Bucket **Private** bo'lsin.
- Lifecycle qoidasi:
  - **R2:** bucket → Settings → Object lifecycle rules → "Delete objects after 30 days". Bu qoida allaqachon qo'yilgan.
  - **B2 ishlatilsa:** Lifecycle Settings → custom rule: prefiks `zaxira/`, "Days till hide" = 31, "Days till delete" = 1. B2'da S3 orqali o'chirilgan fayl avval "yashiriladi"; bu qoida yashirilgan nusxalarni ham o'chiradi.
- Kalit faqat shu bucket uchun, ruxsati "Read and Write".

## 7. Kalit juftligini yaratish

```bash
pnpm --filter @toshbekov/backup keygen -- "C:/Users/<siz>/Desktop/zaxira-maxfiy-kalit.txt"
```

Ekranga faqat **ochiq** kalit chiqadi; uni `BACKUP_AGE_RECIPIENT` ga qo'ying. Maxfiy kalit faqat faylga yoziladi. Faylni parol menejeriga va qog'ozga ko'chiring, keyin o'chiring.
