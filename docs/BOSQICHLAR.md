# ToshbekovSchool — bosqichma-bosqich ish rejasi (v2)
> PLAN.md ni to'ldiradi va uning **Stek** bo'limini almashtiradi. Claude Code har doim shu fayl + PLAN.md ni o'qiydi.

## A. Qaror: TypeScript monorepo (0-bosqichda Claude Code qurgan stek qabul qilindi)
Bitta til (TypeScript), bitta uslub. Django o'rniga Fastify ishlatiladi. Claude Code 0-bosqichda shu stekni qurdi; qayta qurish shart emas.

| Qatlam | Tanlov | Deploy |
|---|---|---|
| Web | Next.js 15 (App Router) + TypeScript + Tailwind + shadcn/ui + Recharts | Vercel |
| API | Fastify + TypeScript + Zod (validatsiya) | Railway |
| DB | PostgreSQL + Prisma ORM | Railway |
| Navbat/rejalar | BullMQ (Redis) + node-cron | Railway |
| Telegram bot | grammY (API bilan bir monorepoda, alohida servis) | Railway |
| AI | Google Gemini API, har agent uchun alohida prompt fayli | — |
| Fayl | Cloudflare R2 | — |

```
toshbekovschool/
  apps/web  apps/api  apps/bot
  packages/shared      # Zod sxemalar, umumiy tiplar
  docs/PLAN.md  docs/BOSQICHLAR.md
  CLAUDE.md
```

## B. Ish qoidalari (har bosqichda bir xil)
1. Har bosqich = alohida branch: `bosqich-N-nomi`. `main` ga **tegilmaydi**.
2. Bosqich tugagach Claude Code Chrome'da o'zi sinaydi, natijani (skrinshot + ro'yxat) ko'rsatadi.
3. O'z branch'iga commit va push qiladi. **Merge** faqat sizning "merge qil" buyrug'ingiz bilan, avval zaxira (tag) olingandan keyin.
4. Deploy ham faqat siz aytganda.
5. Bir vaqtda faqat bitta bosqich. Oldingisi qabul qilinmaguncha keyingisi boshlanmaydi.
6. Har bosqich oxirida `docs/CHANGELOG.md` ga 3–5 qator yoziladi.
7. Sezgir ma'lumot (bolalar, to'lovlar): hech qachon konsolga/logga chiqarilmaydi; secretlar faqat env'da.

## B2. Har bosqichning umumiy qabul talablari (2-bosqichdan boshlab)
1. O'sha bosqich bo'limlarida mock ma'lumot qolmaydi: har tugma, forma va filtr haqiqiy API so'rovi bilan ishlaydi.
2. Har so'rovda yuklanish, xato va bo'sh holat ko'rinadi; xato bo'lsa tushunarli o'zbekcha xabar (toast), sahifa qulamaydi.
3. API'da Zod validatsiya va rol tekshiruvi; har endpoint uchun kamida bitta avtotest (ruxsat va xato holatlari bilan).
4. Chrome'da har bir tugma bosib sinaladi va natija ro'yxati ko'rsatiladi (konsolda xato yo'q).
5. Namunaviy ma'lumot alohida seed skriptda (`pnpm seed:sample`) bo'ladi va tozalanadi (`pnpm seed:reset`), shunda haqiqiy ma'lumotga o'tish oson bo'lsin.
6. Sinflar, fan narxlari, yotoqxona xonalari kodga qotirilmaydi: Sozlamalar sahifasidan tahrirlanadi.

## C. Bosqichlar

### 0 — Poydevor
**Ish:** monorepo, `packages/shared`, ESLint/Prettier, `.env.example`, Prisma ulanish, `/health` endpoint, web'da bo'sh sahifa. Deploy shu bosqichda **qilinmaydi** — egasi aytganda alohida qilinadi.
**Qabul:** web ochiladi (localhost), API `/health` → `ok`, DB ulangan, CLAUDE.md to'liq yozilgan.

### 1 — Dizayn tizimi va barcha bo'limlar maketi ← siz ko'rib chiqasiz
**Ish:**
- Logo va brend tokenlari (ranglar logodan), shrift Inter/Manrope, radius, soya, spacing; light tema (+ dark tayyor).
- Umumiy komponentlar: Sidebar, Topbar, Card, StatCard, DataTable, Badge, Tabs, Modal, Form, EmptyState, Chart, Toast.
- Direktor shell (sidebar tartibi PLAN.md 5-bo'lim) va ota-ona mobil shell (pastki navigatsiya).
- **Mock ma'lumot bilan statik sahifalar:** Dashboard, O'quvchilar (ro'yxat + profil 8 tab), O'qituvchilar, Xodimlar, Moliya, Yotoqxona (tarbiyachi smena ko'rinishi + direktor ko'rinishi), Oshxona, Testlar, AI Markaz, AI Mentor chat oynasi, AI Xodim hisobotlari, Sozlamalar.
- Responsive: 375 / 768 / 1280 px.
**Qabul:** barcha sahifa havolalari ishlaydi, mock ma'lumotli, mobilda buzilmaydi, logo hamma joyda, kontrast yaxshi.
**Sizning tekshiruvingiz:** joylashuv, ranglar, bo'lim tartibi, funksiyalar ro'yxati. O'zgarish bo'lsa shu bosqichda tuzatiladi — keyin qimmatroq.

### 1b — Kabinetlar maketi (`bosqich-1-dizayn`)
**Ish:** O'qituvchi, O'quvchi va Zavuch kabinetlari + Dars jadvali sahifasi, mavjud dizayn tilida, mock bilan.
**Qabul:** 375 va 1280 px skrinshotlar; tugmalar mock (haqiqiy API 2-bosqichdan).

### 1c — Har rolga alohida kabinet (`bosqich-1-dizayn`)
- Marshrutlar: `/direktor`, `/zavuch`, `/oqituvchi`, `/oquvchi`, `/ota-ona`. Har birining o'z layout'i (direktor/zavuch/ustoz — sidebar; o'quvchi/ota-ona — mobil pastki navigatsiya), o'z bosh sahifasi va «Profilim» sahifasi.
- Profilim: direktor/zavuch — ism, telefon, bildirishnoma sozlamalari; ustoz — fanlari, guruhlari, oyligi, sertifikatlari; ota-ona — farzandlari, Telegram ulanishi, bildirishnoma sozlamalari; o'quvchi — fanlari, yutuqlari, o'quv maqsadi.
- «Maket» guruhi olib tashlandi. Rolni almashtirish faqat dev rejimida yuqoridagi «Rol: …» tugmasi bilan (productionda ko'rinmaydi, rolni login aniqlaydi — 4-bosqich).
- «Xabar namunalari» → Direktor → Sozlamalar → «Xabar shablonlari».
- Boshqa rol sahifasiga o'tishga urinish «Ruxsat yo'q» sahifasini ko'rsatadi (maketda — brauzerdagi rol bo'yicha; 2-bosqichdan API RBAC ham tekshiradi).
- Qabul: har rol uchun bosh sahifa va Profilim skrinshoti (375 va 1280 px), direktor kabineti tahlili (PLAN 3.1–3.9: bor / qisman / yo'q).
- To'ldirish (`bosqich-1c`): yotoqxona «Muammolar» ro'yxati tekshirildi (joyida); AI Markaz → «AI mentorlar» tabi (9 mentor, qoidalar/xavfsizlik, yoqish/o'chirish, kunlik limit, statistika, suhbat tarixi + «Ko'rildi» jurnali — faqat direktor); Sozlamalar → Telegram → «Xabar jurnali» (kimga, qachon, holat, qayta yuborish); shablonlar: to'lov eslatmasi, haftalik AI tahlil; mobilda dev «Rol» — suzuvchi tugma.

### 2 — Ma'lumotlar bazasi va API asosi
**Ish:** Prisma sxemasi (PLAN.md 4-bo'lim jadvallari), migratsiyalar, seed (30 o'quvchi, 8 o'qituvchi, fanlar), RBAC middleware (PLAN 2-bo'limdagi 9 ta rol: direktor, zavuch, admin/buxgalter, o'qituvchi, tarbiyachi, psixolog, oshpaz, ota-ona, o'quvchi), Zod validatsiya, xatolar formati. Auth hali yo'q — **faqat dev rejimida "rolni almashtirish"** tugmasi (productionda o'chiq).
**Qabul:** har endpoint rolga qarab ruxsat tekshiradi (ota-ona boshqa bolani ko'ra olmasligi testlanadi), seed ishlaydi.

### 3 — O'quvchilar va ota-ona profili
**Ish:** o'quvchi CRUD, qidiruv/filtr, profil tablari (Umumiy, Fanlar, Moliya, Yotoqxona, Testlar bo'sh holat bilan), ota-onani bog'lash, ota-ona ko'rinishi (faqat o'z farzandi). **Dars jadvali moduli** (PLAN 3.10): sinf × kun × dars × fan × o'qituvchi × xona, o'qituvchi/xona to'qnashuvi nazorati. **Davomat moduli:** dars jadvali bo'yicha davomat (o'qituvchi belgilaydi); 1-dars davomati yotoqxonadagi o'quvchining «darsga tushish» vaqti sifatida avtomatik olinadi.
**Qabul:** direktor hamma o'quvchini, ota-ona faqat o'zinikini ko'radi (avtotest); bir o'qituvchi yoki xonaga bir vaqtda ikkita dars qo'yib bo'lmaydi (avtotest); 1-dars davomati belgilanganda «darsga tushish» vaqti yotoqxona yozuvida paydo bo'ladi.

### 3a — O'quvchilar va ota-onalar (`bosqich-3a-oquvchilar`)
3-bosqichning birinchi qismi (dars jadvali va davomat — 3b).
- O'quvchilar: ro'yxat (qidiruv, sinf/fan/to'lov filtri, arxiv, sahifalash), qo'shish, tahrirlash, arxivlash/qaytarish. Bitta o'quvchiga ko'pi bilan 2 ta fan — DB (slot 1/2) va API (409, o'zbekcha xabar).
- Ota-onalar: o'quvchiga 1–2 ota-ona bog'lash/ajratish (API 409 + DB triggeri), ota-onalar ro'yxati, Telegram ulanish kodi (8 belgi, 24 soat; faqat kod — bot 7-bosqichda).
- Profil tablari (Umumiy, Fanlar, Moliya, Yotoqxona, Testlar) haqiqiy ma'lumotdan; moduli yo'qlar (Hisobot AI, AI mentorlar) — «Tez orada».
- Ota-ona kabineti: farzandlarim, farzand tanlash, farzand profili; boshqa farzandga API 404. Qolgan ota-ona sahifalari — «Maket» belgisi bilan.
- Direktor dashboard: o'quvchilar, xodimlar, qarzdorlik, oylik tushum — haqiqiy; qolgan kartalar «Tez orada».
- Dev: `x-dev-user` (aniq foydalanuvchi nomidan; productionda e'tiborsiz).
**Qabul:** ota-ona boshqa farzandni ko'ra olmaydi, 2-fan va 2-ota-ona cheklovlari (avtotest); Chrome'da har tugma.

### 3b — Dars jadvali va davomat (`bosqich-3b-jadval-davomat`)
- Dars jadvali (haftalik shablon; direktor/zavuch): sinf, o'qituvchi yoki xona bo'yicha ko'rinish; dars qo'shish, tahrirlash, o'chirish. To'qnashuv (sinf, o'qituvchi, xona) — 409, o'zbekcha xabar qaysi dars bilan to'qnashganini aytadi; DB unikal cheklovlari ham bor.
- O'qituvchi kabineti: Bugun, Guruhlarim, Davomat (keldi / kelmadi / kech qoldi / sababli; saqlash va tahrirlash), Dars jadvali. Boshqa o'qituvchi darsiga API 403.
- Zavuch: sinflar bo'yicha davomat (kun/hafta), belgilanmagan darslar va shu yerdan belgilash. O'quvchisi yo'q darslar hisobga kirmaydi.
- O'quvchi: haftalik jadval va bugungi darslar (o'z sinfi va 2 ta fani). Ota-ona: farzand profilida «Davomat» tabi.
- Direktor dashboard: «Bugungi davomat» haqiqiy.
- Yotoqxona: «darsga tushish» 1-dars davomatidan avtomatik (keldi — 1-dars boshlanishi; kech qoldi — belgilangan vaqt); davomat bo'lmasa tarbiyachi/direktor qo'lda (zaxira, kelajak sanasi rad etiladi).
**Qabul:** jadval to'qnashuvlari, boshqa o'qituvchi davomati 403, ota-ona faqat o'z farzandi, 1-dars davomatidan «darsga tushish» (avtotest); Chrome'da har tugma.

### 4 — Kirish va hisoblar (auth, hisob yaratish, birinchi deploy)
Avvalgi 12-bosqich (registratsiya va autentifikatsiya) shu yerga ko'chdi.

**Hisoblar — ochiq ro'yxatdan o'tish YO'Q:**
- O'quvchini **zavuch** yaratadi: ism, familiya, tug'ilgan sana (yosh avtomatik hisoblanadi), sinf, **aniq 2 ta fan**, ota-ona telefoni va/yoki emaili.
- Ustoz va xodim hisobini **direktor** yaratadi.
- Ota-ona hisobi o'quvchi yaratilganda kiritilgan telefon/email bo'yicha bog'lanadi (bir ota-onaga bir nechta farzand).

**Tasdiqlash:**
- Yangi o'quvchi holati — «Tasdiq kutilmoqda». Direktor har birini **alohida** tasdiqlaydi yoki **rad etadi (sabab majburiy)**.
- Tasdiqlanmaguncha o'quvchi va uning ota-onasi tizimga kira olmaydi va maktab ma'lumoti ko'rinmaydi (ro'yxatlar, hisobotlar, dashboard — faqat tasdiqlanganlar; zavuch va direktor «Tasdiq kutilmoqda» ro'yxatini ko'radi).
- Tasdiq va rad etish **audit logga** yoziladi: kim, qachon, qaysi o'quvchi, qaror, sabab. Audit log o'chirilmaydi.

**Fanlar (aniq 2 ta):**
- Boshlang'ich sinf (Prezident maktabiga tayyorlov): Matematika, English, Tanqidiy fikrlash, Mantiqiy fikrlash orasidan aniq 2 ta.
- Boshqa sinflar: Sozlamalardagi **faol** fanlardan aniq 2 ta; formada har fanning narxi ko'rsatiladi.
- 2 ta tanlanmaguncha saqlab bo'lmaydi — **forma ham, API ham** (0, 1 yoki 3 ta fan → xato, o'zbekcha xabar).

**Kirish sahifasi (Google uslubida):**
- Toza markaziy karta, logo, «Google bilan davom etish» tugmasi; zaxira — telefon va parol.
- Google bilan kirganda hisob **zavuch kiritgan email/telefon** bo'yicha topiladi; topilmasa: «Hisob topilmadi, maktabga murojaat qiling». Hisob yaratilmaydi.
- Kichik sinf o'quvchilari: ota-ona hisobidan farzand profiliga kirish (alohida login shart emas); zarur bo'lsa maktab bergan login/parol (zavuch beradi va qayta tiklaydi).
- Kirgandan keyin foydalanuvchi o'z rol kabinetiga yo'naltiriladi; boshqa rol sahifasi — «Ruxsat yo'q».

**Xavfsizlik:**
- Sessiya: httpOnly, Secure, SameSite cookie; muddati va yangilanishi; chiqish (joriy qurilmadan va barcha qurilmalardan); parollar faqat xeshlangan (argon2/bcrypt).
- Parolni tiklash (telefon/parol rejimi uchun): bir martalik kod, muddat va urinishlar cheklovi; kirish urinishlariga rate limit.
- `x-dev-user` va dev «Rol: …» almashtirish **productionda o'chiq** — productionda faqat login orqali (avtotest bilan).
- API'dagi rol va foydalanuvchi faqat sessiyadan olinadi; RBAC va «faqat o'z farzandi» qoidalari o'zgarmaydi.

**Birinchi deploy:** web — Vercel, API va PostgreSQL — Railway. Google OAuth sozlash qadamlari hujjatda (`docs/DEPLOY.md`): Google Cloud loyihasi, OAuth consent screen, Client ID/Secret, ruxsat etilgan redirect URI (lokal va production). Kalitlarni egasi `.env` ga va hosting sozlamalariga o'zi yozadi — repoga tushmaydi.

**Qabul:**
- Tasdiqlanmagan o'quvchi va uning ota-onasi kira olmaydi va ma'lumot ko'rmaydi; tasdiq/rad audit logda (avtotest).
- 2 tadan kam yoki ko'p fan bilan o'quvchi saqlanmaydi — API va forma (avtotest + Chrome).
- Google bilan kirish: mavjud email → o'z kabineti; noma'lum email → «Hisob topilmadi» (avtotest — OAuth javobi soxtalashtirilgan holda).
- Productionda dev sarlavhalari va rol almashtirish ishlamaydi (avtotest).
- Chiqish va parolni tiklash ishlaydi; staging/production manzilida Chrome sinovi.

### 5 — Fanlar va moliya
**Ish:** fanlar/yo'nalishlar, narx fan bo'yicha, oylik to'lov rejasi, to'lov kiritish, qarzdorlik hisobi, qarzdorlar ro'yxati. («Aniq 2 ta fan» qoidasi 4-bosqichda yakunlanadi.)
**Qabul:** qarz to'g'ri hisoblanadi (misol hisoblar bilan test).
**Qoida:** oylik to'lov = tanlangan 2 ta fan narxlari yig'indisi.
**Keyinroq:** oila (aka-uka / opa-singil) chegirmasi — hozircha qo'shilmaydi.

### 6 — O'qituvchilar, xodimlar, oyliklar
**Ish:** ro'yxatlar, lavozim/fan, oylik belgilash, oylik to'lov tarixi, moliya hisobotiga qo'shilishi.

### 7 — Telegram bot va yotoqxona
**Ish:** bot, ota-ona bog'lash (bir martalik kod), tarbiyachi smena jadvali, yotoqxona belgilash: tungi tarbiyachi faqat uxlash/turish vaqti va uxladi-uxlamadi ni belgilaydi, 07:00 da smenani topshiradi; «darsga tushish» vaqti 1-dars davomatidan avtomatik olinadi (davomat bo'lmasa tarbiyachi qo'lda belgilashi mumkin — zaxira; 3b da tayyor); **ertalabgi birlashgan xabar** — ota-onaga bitta xabar (turdi + darsga tushdi), 5 soniyalik "Bekor qilish" oynasidan keyin BullMQ (delayed job) orqali ota-onaga xabar (bekor qilinsa hech narsa yuborilmaydi; jurnalda "5 soniya kutilmoqda" holati), qiz va o'g'il bolalar uchun alohida smena va tarbiyachilar (navbatchi + yordamchi), smena vaqti Sozlamalardan, xabar jurnali, qayta urinish (xato bo'lsa).
**Qabul:** ertalab ota-onaga turish va darsga tushish uchun bitta birlashgan xabar boradi (ikkita alohida emas); belgilangandan 10 soniya ichida xabar boradi (5 soniyalik bekor qilish oynasi shu vaqtga kiradi); bekor qilingan belgi uchun xabar ketmaydi va jurnalda "bekor qilindi" holati ko'rinadi; yuborilmasa jurnalda ko'rinadi va qayta uriniladi.

### 8 — Oshxona
**Ish:** haftalik menyu kiritish (kun × 4 ovqat), arxiv, ota-onalarga yuborish (rejali + qo'lda tugma), ota-ona profilida ko'rinish.

### 9 — Testlar
**Ish:** fan → mavzu → test, savol turlari, vaqt, avto-baholash, natija o'quvchi/ota-ona/direktorga, Telegram xabari, mavzu bo'yicha statistika.

### 10 — AI mentorlar
**Ish:** har fan uchun alohida prompt fayli (`apps/api/src/ai/mentors/*.md`), suhbat tarixi, o'quvchi konteksti (daraja, zaif mavzular), faqat tanlangan 2 fan mentori ochiq, boshlang'ich (Prezident maktabi) mentorlari, limit va xavfsizlik filtri, faollik statistikasi.
**Shaffoflik:** o'quvchi mentor oynasida doim ko'rinadigan ochiq yozuv: «Suhbatlar o'qituvchi va direktor tomonidan ko'rilishi mumkin». Direktorning har ko'rishi «Ko'rildi» jurnaliga yoziladi (1c maketi).
**Qabul:** o'quvchi tanlamagan fan mentoriga kira olmaydi; mentor mavzudan chiqmaydi; shaffoflik yozuvi mentor oynasida ko'rinadi.

### 11 — AI Markaz
**Ish:** bilim darajasi diagnostikasi, kuchli/zaif tomonlar, xulq-atvor tahlili (yotoqxona/davomat/test ma'lumotlaridan), IQ va maqsad muddati bahosi (taxminiy ko'rsatkich sifatida), moslashgan testlar, xatolar tahlili, haftalik shaxsiy o'quv rejasi. Ota-onaga ko'rinadigan matn muloyim va konstruktiv.

### 12 — AI Xodim va hisobotlar
**Ish:** kunlik/haftalik/oylik/yillik hisobotlar (node-cron), saytda "Hisobotlar" sahifasi, direktorga Telegram, anomaliya signallari, ota-onalarga haftalik AI tahlil yuborish.

### 13 — Mustahkamlash va ishga tushirish
**Ish:** to'liq rol testlari, yuklama sinovi, zaxira (DB backup), xatolar monitoringi, domen, staging → production (birinchi deploy 4-bosqichda), 404/500 sahifalar.
**Tozalash:** "Maket" guruhini (sidebar: Xabar namunalari, Ota-ona kabineti, AI Mentor havolalari; "Direktor paneli" qaytish havolalari) va mock ma'lumotlarni (`apps/web/src/mock`, "Maket" belgilari) production'dan olib tashlash.
**Yakun:** barcha bo'limlar qanday ishlashi haqida PDF qo'llanma.

## 1-bosqichdan ochiq qolganlar
Maket bo'yicha, 2-bosqichda tegishli bo'lim qurilganda bajariladi:
- Yotoqxona xabarlar jurnalida "Bekor qilindi" holati (tarbiyachi bekor qilganda yozuv tushadi).
- Sozlamalar → "Yotoqxona": smena vaqti, guruhlar va xonalarni tahrirlash (B2-f).
- AI Markaz "Xulq-atvor" tabida "Direktor va psixolog" belgisi.
- ~~Savol: «Darsga tushish» ni kim belgilaydi?~~ Hal qilindi: 1-dars davomatidan avtomatik (3-bosqich), zaxira — tarbiyachi qo'lda; ertalab bitta birlashgan xabar (7-bosqich).

## Holat

| Bosqich | Branch | Holat |
| --- | --- | --- |
| 0 — Poydevor | `bosqich-0-poydevor` | qabul qilindi (deploy keyinroq) |
| 1 — Dizayn tizimi | `bosqich-1-dizayn` | qabul qilindi (2026-11-27; main ga merge qilindi, teg `zaxira-bosqich-1`) |
| 1b — Kabinetlar maketi | `bosqich-1-dizayn` | qabul qilindi (2026-11-27) |
| 1c — Har rolga alohida kabinet | `bosqich-1c` | qabul qilindi (2026-11-28; main ga merge, teg `zaxira-bosqich-1c`) |
| 2 — DB va API asosi | `bosqich-2-baza-api` | qabul qilindi (2026-11-28; main ga merge, teg `zaxira-bosqich-2`) |
| 3a — O'quvchilar va ota-onalar | `bosqich-3a-oquvchilar` | qabul qilindi (2026-11-28; main ga merge, teg `zaxira-bosqich-3a`) |
| 3b — Dars jadvali va davomat | `bosqich-3b-jadval-davomat` | qabul qilindi (2026-11-29; main ga merge, teg `zaxira-bosqich-3b`) |
| 4 — Kirish va hisoblar | `bosqich-4-kirish` | main ga merge (2026-11-30, teg `zaxira-bosqich-13`), production'da — sinov kutilmoqda |
| 4b — Birinchi deploy | `bosqich-4b-deploy` | main ga merge (2026-11-30, teg `zaxira-bosqich-13`), production'da — sinov kutilmoqda |
| 5 — Fanlar va moliya | `bosqich-5-moliya` | main ga merge (2026-11-30, teg `zaxira-bosqich-13`), production'da — sinov kutilmoqda |
| 6 — O'qituvchilar, xodimlar, oyliklar | `bosqich-6-xodimlar` | main ga merge (2026-11-30, teg `zaxira-bosqich-13`), production'da — sinov kutilmoqda |
| 7 — Telegram bot va yotoqxona | `bosqich-7-bot-yotoqxona` | main ga merge (2026-11-30, teg `zaxira-bosqich-13`), production'da — sinov kutilmoqda |
| 8 — Oshxona | `bosqich-8-oshxona` | main ga merge (2026-11-30, teg `zaxira-bosqich-13`), production'da — sinov kutilmoqda |
| 9 — Testlar | `bosqich-9-testlar` | main ga merge (2026-11-30, teg `zaxira-bosqich-13`), production'da — sinov kutilmoqda |
| 10 — AI mentorlar | `bosqich-10-ai-mentorlar` | main ga merge (2026-11-30, teg `zaxira-bosqich-13`), production'da — sinov kutilmoqda; AI — Gemini |
| 11 — AI Markaz | `bosqich-11-ai-markaz` | main ga merge (2026-11-30, teg `zaxira-bosqich-13`), production'da — sinov kutilmoqda; AI — Gemini |
| 12 — AI Xodim va hisobotlar | `bosqich-12-hisobotlar` | main ga merge (2026-11-30, teg `zaxira-bosqich-13`), production'da — sinov kutilmoqda; AI — Gemini |
| 13 — Mustahkamlash | `bosqich-13-mustahkamlash` | main ga merge (2026-11-30, teg `zaxira-bosqich-13`), production'da — sinov kutilmoqda; AI — Gemini |
| 15 — Barcha rollar sinovi | `bosqich-15-rollar-sinov` | main ga merge (2026-12-04, teg `zaxira-bosqich-15`), production'da |
| 16 — O'quv xonalari | `bosqich-16-oquv-xonalari` | main ga merge (2026-12-04, teg `zaxira-bosqich-16`), production'da |
| 17 — Tasdiq oynalari | `bosqich-17-tasdiq-oynalari` | main ga merge (2026-12-04, teg `zaxira-bosqich-17`), production'da |
| 18 — Ota-ona hisobini direktor ochadi | `bosqich-18-ota-ona-hisobi` | 20 orqali main ga merge (2026-12-06, teg `zaxira-bosqich-20`), production'da |
| 19 — To'lov oqimi | `bosqich-19-tolov-oqimi` (18 ustiga) | 20 orqali main ga merge (2026-12-06, teg `zaxira-bosqich-20`), production'da |
| 20 — Birlashtirish (17+18+19) | `bosqich-20-birlashtirish` | main ga merge (2026-12-06, teg `zaxira-bosqich-20`), production'da |
| 21 — Avtomatik kunlik zaxira | `bosqich-21-zaxira` | main ga merge (2026-12-08, teg `zaxira-bosqich-21`), production'da: Railway `backup` cron (03:00 Toshkent), xotira Cloudflare R2. Birinchi zaxira va lokal tiklash sinovi o'tdi; 2026-12-09 03:02 dagi rejali zaxira «ok» |
| 22 — Xavfsizlik: login cheklovi (haqiqiy IP), zaxira manifesti | `bosqich-22-xavfsizlik` | main ga merge (2026-12-08, teg `zaxira-bosqich-22`), production'da. `WEB_PROXY_SECRET` Railway va Vercel'da; 2026-12-09 tekshirildi: web → `web-proxy` va haqiqiy IP, soxta sarlavhalar o'tmaydi |
| 23 — Moliya eksporti, PDF kvitansiya, direktor bosh sahifasi | `bosqich-23-eksport-kvitansiya` | main ga merge (2026-12-09, teg `zaxira-bosqich-23`), production'da. Migratsiya `20261209032937_issued_receipts` (faqat qo'shimcha) qo'llandi; Railway api'da `WEB_URL`. 375/768px va chop etish Playwright bilan tekshirildi |
| 24 — Railway: Config as Code → `.railway/railway.ts` | `bosqich-24-railway-ts` | ✅ Merge qilindi 2026-12-09 (zaxira tegi `zaxira-bosqich-24`). `railway.json` lar o'chirildi, prod plan 0 o'zgarish, api/bot/backup sozlamalari merge'dan oldingisi bilan aynan bir xil |
| Bot 409 tuzatish | `bot-409-tuzatish` | main ga merge (2026-12-09, teg `zaxira-bot-409`), production'da. 409 da qayta urinadi, SIGTERM da toza to'xtaydi |
| Matn tuzatishlari (bo'sh holatlar) | `matn-tuzatish` | main ga merge (2026-12-09, teg `zaxira-matn-tuzatish`), production'da (Vercel). Railway servislari qayta deploy bo'lmadi |
| Domen ulash (`toshbekovschool.uz`) | `domen-ulash` | main ga merge (2026-12-09, teg `zaxira-domen-ulash`), production'da. Google kirish so'rov kelgan domenda; www → asosiy domen (308); `WEB_URL` yangi domen |
| Telegram ulash — barcha rollar | `telegram-ulash-rollar` | main ga merge (2026-12-11, teg `zaxira-telegram-ulash`), production'da. api, bot, backup va Vercel deploy OK; migratsiya yo'q; `TELEGRAM_DELIVERY` o'zgarmadi |

**2026-12-09 holati:** production sinov ma'lumotlari tozalandi. Direktor, rekvizitlar, audit va `ai_usage` saqlangan.

**Ochiq ishlar:**

- 2FA: keyinga qoldirilgan.
- Click/Payme orqali to'lov.
- Chek rasmlarini Postgres'dan Cloudflare R2 ga o'tkazish.
- Rate-limit hisoblagichlarini xotiradan DB/Redis ga o'tkazish (bir nechta nusxa va qayta ishga tushishda saqlanishi uchun).
- Ixtiyoriy: Railway `API_PUBLIC_URL` ni yangi domenga almashtirish. U faqat proksisiz so'rovlarda ishlatiladi.
