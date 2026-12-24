# Changelog

Har bosqich oxirida 3–5 qator qo'shiladi.

## Bosqich 0 — Poydevor (2026-11-25)

- pnpm monorepo: web (Next.js 15), api (Fastify + Prisma), bot (grammY), `packages/shared` (Zod).
- ESLint 9 + Prettier, `no-console` qoidasi va log redaktsiyasi sezgir ma'lumot uchun.
- API `GET /health` endpoint (DB'ni `SELECT 1` bilan tekshiradi), web'da bosh sahifa.
- `.env.example`, `CLAUDE.md`, ish qoidalari `docs/BOSQICHLAR.md` da.

### Bosqich 0 — tuzatishlar (2026-11-25)

- Web: Tailwind v4 + shadcn/ui (`components.json`, `Button`, brend placeholder tokenlari, dark tema o'zgaruvchilari).
- `.env.example` PLAN 7-bo'limga moslandi (`TELEGRAM_BOT_TOKEN`, `REDIS_URL`, `ANTHROPIC_API_KEY`, `SECRET_KEY`); bot `TELEGRAM_BOT_TOKEN` ni o'qiydi.
- `CLAUDE.md` to'ldirildi: PLAN 0-bo'lim qoidalari, to'liq stek (Redis/BullMQ, node-cron, Claude API, R2).
- `docs/PLAN.md` va `docs/BOSQICHLAR.md` egasining yangi versiyalari.
- Lokal PostgreSQL 17 ga ulandi (`prisma db push`), `/health` → `{"status":"ok","db":"ok"}`.

## Bosqich 1 — Dizayn tizimi (1-qism, 2026-11-25)

- Brend tokenlari logodan: `apps/web/src/styles/tokens.css` (primary `#03265C`, accent `#7F0B92`, accent-soft `#E0C1E3`, surface-soft `#BBDEFA`), light + dark, Manrope shrifti; favicon logodan.
- Komponentlar: Logo, Sidebar, Topbar (mobil menyu), Card, StatCard, Badge, Tabs, DataTable, EmptyState, grafiklar (Recharts).
- Direktor shell (sidebar tartibi PLAN 5-bo'lim) va Dashboard mock ma'lumot bilan.
- O'quvchi profili — 8 tab (PLAN 3.2); qolgan bo'limlar vaqtincha "keyingi qadamda" sahifasi.

## Bosqich 1 — Dizayn tizimi (2-qism: tuzatishlar + A guruh, 2026-11-27)

- Tuzatishlar: Dashboard sanasi joriy kundan (Toshkent vaqti, o'zbekcha hafta kuni); mobilda o'quvchilar jadvali kartalarga aylanadi (ism, sinf, to'lov belgisi); KPI 2 ustun, AI Xodim ogohlantirishlari KPI'dan keyin; profil tablarining chetlarida fade.
- O'quvchilar ro'yxati: qidiruv (o'quvchi/ota-ona ismi), sinf/fan/to'lov filtrlari, bo'sh holat, qisqa ko'rsatkichlar.
- Moliya: tushum/chiqim grafigi, chiqim tarkibi, qarzdorlar ro'yxati, oylik to'lovlar jadvali (o'quvchi × oy); qarzdorlik raqamlari Dashboard bilan bir xil manbadan.
- O'qituvchilar va Xodimlar: ro'yxat, fan/lavozim, ish soati/smena, oylik holati, oylik to'lov tarixi.
- Umumiy: `Form` (Input/Select/SearchInput), `MobileRow`, StatCard container query (tor kartada ikonka tepada), CardHeader tor ekranda o'raladi.

## Bosqich 1 — Dizayn tizimi (3-qism: B guruh, 2026-11-27)

- Yotoqxona: direktor ko'rinishi (bugungi holat, muammolar, Telegram xabarlar jurnali + qayta yuborish) va mobil-birinchi tarbiyachi smenasi (`/yotoqxona/smena`: katta "Uxladi/Uxlamadi" tugmalari, uxlash/turish/darsga vaqtlari, filtr, haftalik smena jadvali).
- Oshxona: haftalik menyu (kun × nonushta/tushlik/tushki/kechki, bugungi kun belgilanadi), menyu kiritish formasi (kun bo'yicha to'ldirish hisobi), arxiv, "Ota-onalarga yuborish".
- Testlar: natijalar jadvali (fan filtri), mavzu bo'yicha statistika (bar + jadval, 70 ball chegarasi), o'qituvchi uchun test yaratish (fan → mavzu → sozlamalar → savollar).
- "Xabar namunalari" (`/xabar-namunalari`, sidebar pastida "Maket"): ota-ona Telegram'da ko'radigan yotoqxona, menyu va test xabarlari chat ko'rinishida.
- Moliya mock raqamlari bitta manbadan: chiqim = chiqim tarkibi yig'indisi, sof foyda = tushum − chiqim (413 − 290 = 123 mln). `AGENTS.md` (Codex CLI nusxasi) `.gitignore` ga qo'shildi.

## Bosqich 1 — Dizayn tizimi (4-qism: tuzatishlar + C guruh, 2026-11-27)

- Yotoqxona: tungi smena 22:00–08:00; "Uxladi/Uxlamadi" bosilganda vaqt avtomatik "hozir" (tahrirlanadi), xabar 1 daqiqa ichida; "Uxlamadi" uchun tez sabablar (tish og'rig'i, uyqusizlik, sog'lig'i, boshqa). Salomatlik izohlari "Faqat direktor va tarbiyachi" belgisi bilan; ota-onaga faqat neytral qisqa matn.
- AI Markaz: o'quvchi tanlash, diagnostika, kuchli/zaif tomonlar, xulq-atvor, haftalik reja, moslashgan test, xatolar tahlili; IQ va muddat "Taxminiy ko'rsatkich". AI Mentor (`/mentor`): faqat tanlangan 2 fan ochiq, qolganlari qulflangan.
- AI Xodim hisobotlari: kunlik/haftalik/oylik/yillik, anomaliyalar, tavsiyalar, arxiv va direktor Telegram namunasi.
- Sozlamalar: yo'nalishlar va narxlar (2 fan narxi = oylik to'lov), Telegram ulanishi va xabar jadvali, foydalanuvchilar va rollar matritsasi (RBAC).
- Ota-ona kabineti (`/ota-ona`, mobil-birinchi, pastki navigatsiya): farzand tanlash, haftalik AI hisobot, to'lov/qarz, menyu, yotoqxona, testlar. Vaqtinchalik `[bolim]` sahifasi olib tashlandi — barcha bo'limlar tayyor.

### Bosqich 1 — C guruh tuzatishlari (2026-11-27)

- Ota-ona kabinetida IQ ko'rsatilmaydi: ota-onaga faqat `parentInsight` (o'rganish uslubi + tavsiyalar) beriladi; AI Markazda IQ "Faqat direktor va psixolog" belgisi bilan, rollar matritsasiga "IQ (psixometrik baho)" qatori.
- O'rganish uslubi va ota-onaga tavsiyalar: AI Markazda yangi tab, ota-ona "Hisobot" sahifasida va bosh sahifada.
- BOSQICHLAR.md 13-bosqich: "Maket" guruhi va mock ma'lumotlarni production'dan olib tashlash.

### Bosqich 1 — egasi qarorlari bo'yicha tuzatishlar (2026-11-27)

- Yotoqxona: smena 22:00–07:00, qizlar (2-qavat) va o'g'il bolalar (1-qavat) uchun alohida smena — navbatchi + yordamchi; smena jadvalida ikkala guruh. Smena vaqti, bekor qilish oynasi va guruhlar `config/school.ts` da (kodga qotirilmagan).
- "Uxladi/Uxlamadi" bosilgach 5 soniyalik "Bekor qilish" (teskari sanoq): bekor qilinsa avvalgi holat tiklanadi va hech narsa yuborilmaydi; jurnalda "5 soniya kutilmoqda" holati; muammolar matni jurnaldagi haqiqiy yetkazilish holatidan.
- UI matnlari uchun `src/i18n/uz.ts` (`t`): navigatsiya, holat belgilari, yotoqxona, ota-ona qobig'i va o'rganish uslubi bloklari ko'chirildi; qolgan sahifalar keyingi bosqichlarda o'zgartirilganda ko'chiriladi (CLAUDE.md qoidasi).
- BOSQICHLAR.md: 4-bosqichga oylik to'lov qoidasi va "oila chegirmasi — keyinroq"; 6-bosqich qabul sharti bekor qilish oynasiga moslandi (jami ≤ 10 s).

### Bosqich 1 — psixolog roli va umumiy qabul talablari (2026-11-27)

- Psixolog alohida rol (PLAN.md 2-bo'lim, rollar jadvali): o'quvchilar ro'yxati, IQ, xulq-atvor (AI Markaz) va salomatlik izohlari — faqat ko'rish; moliya va xodimlarni ko'rmaydi.
- BOSQICHLAR.md: "B2. Har bosqichning umumiy qabul talablari (2-bosqichdan boshlab)" (a–f); 6-bosqich qabul sharti — "belgilangandan 10 soniya ichida".

### Bosqich 1 — qabul qilindi (2026-11-27)

- Egasi 1-bosqichni qabul qildi. Ochiq qolgan maket ishlari BOSQICHLAR.md "1-bosqichdan ochiq qolganlar" bo'limida.

### Bosqich 1 — dd4a0fc sinovi (2026-11-27)

- Chrome'da sinaldi, konsolda xato yo'q: smena (Uxlamadi → sabab → Bekor qilish → "Bekor qilindi" yozuvi, 1280 va 375 px), Sozlamalar → Yotoqxona (22:00–07:00, 5 soniya, "Xona qo'shish"), AI Markaz → Xulq-atvor va IQ belgisi, ota-ona Hisobot (IQ va "psixometrik" yo'q), rollar jadvalidagi psixolog ustuni.

### Bosqich 1 — darsga tushish qarori (2026-11-27)

- BOSQICHLAR.md: 3-bosqichga davomat moduli (1-dars davomati → «darsga tushish» vaqti avtomatik); 6-bosqichga tungi tarbiyachi vazifalari (uxlash/turish, 07:00 da topshirish, darsga tushish — zaxira sifatida qo'lda) va ertalabgi birlashgan xabar (turdi + darsga tushdi).

### Bosqich 1 — qabul qilindi (2026-11-27)

- Egasi barcha tuzatishlardan keyin 1-bosqichni qabul qildi. `main` ga merge egasining "merge qil" buyrug'i bilan, avval zaxira tag olinadi.

## Bosqich 1b — Kabinetlar maketi (2026-11-27)

- PLAN.md: 9 ta rol (zavuch qo'shildi), O'qituvchi/O'quvchi/Zavuch kabinetlari (3.11), Dars jadvali moduli (3.10), sidebar tartibiga "Dars jadvali"; BOSQICHLAR.md: 1b bo'limi, 3-bosqichga Dars jadvali + davomat, 2-bosqichga 9 ta rol.
- Dars jadvali (`/dars-jadvali`): sinf / o'qituvchi / xona bo'yicha, kun × dars, bugungi kun belgisi; mock o'qituvchilar guruhlaridan to'qnashuvsiz hisoblanadi.
- Kabinetlar (mobil-birinchi, pastki navigatsiya): O'qituvchi (`/oqituvchi`: bugungi darslar, guruhlar, davomat belgilash, test yaratish/baholash, jadval, oylik), O'quvchi (`/oquvchi`: 2 fan va mentor, testlar/natijalar, reja, jadval, menyu), Zavuch (`/zavuch`: jadval, davomat nazorati, o'qituvchilar sifati, akademik holat, testlar nazorati, AI Markaz IQ va xulq-atvorsiz).
- Rollar jadvaliga zavuch ustuni va "Dars jadvali", "Davomat", "O'qituvchilar sifati" qatorlari.

### Bosqich 1b — zavuch: xulq-atvor (umumiy); 1 va 1b qabul (2026-11-27)

- Zavuch uchun "Xulq-atvor (umumiy)" tabi: davomat, intizom, test faolligi; IQ, salomatlik izohlari va psixolog yozuvlari yopiq. Rollar jadvaliga "Xulq-atvor (umumiy)" va "Psixolog yozuvlari" qatorlari; PLAN.md 2-bo'lim moslandi.
- Egasi 1 va 1b bosqichlarini qabul qildi.

## Bosqich 1c — Har rolga alohida kabinet (2026-11-28)

- Marshrutlar `/direktor`, `/zavuch`, `/oqituvchi`, `/oquvchi`, `/ota-ona`: har birida o'z layout (sidebar yoki mobil pastki navigatsiya), bosh sahifa va «Profilim».
- Kabinet bo'limlari alohida marshrutlarga ajratildi (`/oqituvchi/guruhlar`, `/zavuch/sifat` …); `/` joriy rol kabinetiga yo'naltiradi.
- «Maket» guruhi olib tashlandi; rolni almashtirish faqat dev rejimida «Rol: …» tugmasi bilan; boshqa rol sahifasida «Ruxsat yo'q».
- «Xabar namunalari» → Sozlamalar → «Xabar shablonlari» (`#shablonlar` havolasi bilan).

### Bosqich 1c — to'ldirish (2026-11-28)

- AI Markaz → «AI mentorlar»: 9 mentor, xavfsizlik qoidalari, yoqish/o'chirish, kunlik limit, statistika, suhbat tarixi va «Ko'rildi» jurnali.
- Sozlamalar → Telegram → «Xabar jurnali» (filtr, qayta yuborish); yangi shablonlar: to'lov eslatmasi, haftalik AI tahlil.
- Mobilda dev «Rol» tugmasi sarlavhadan suzuvchi kichik tugmaga ko'chdi; yotoqxona «Muammolar» ro'yxati joyida ekani tasdiqlandi.

## Bosqich 2 — Ma'lumotlar bazasi va API asosi (2026-11-28)

- Prisma sxemasi (PLAN 4 + sinflar, xonalar, dars jadvali, davomat), migratsiyalar va DB cheklovlari (o'quvchida ko'pi bilan 2 fan, jadval to'qnashuvlari).
- 9 rolli RBAC (`packages/shared/src/rbac.ts` — API va UI uchun bitta manba), Zod validatsiya, yagona xato formati; dev rolni almashtirish (productionda o'chiq) 1c «Rol» tugmasi bilan birlashtirildi.
- `pnpm seed:sample` / `pnpm seed:reset` (faqat namunaviy yozuvlar); 32 ta avtotest alohida `_test` bazasida.
- Sozlamalar: sinflar, fanlar va narxlar, yotoqxona xonalari va smena — haqiqiy API bilan (yuklanish/xato/bo'sh holat, toast, maydon xatolari); Telegram, Xabar jurnali va Xabar shablonlari — maket.

## Bosqich 3a — O'quvchilar va ota-onalar (2026-11-28)

- O'quvchilar API va sahifasi: ro'yxat (qidiruv, sinf/fan/to'lov filtri, arxiv, sahifalash), qo'shish, tahrirlash, arxivlash; ko'pi bilan 2 ta fan (DB + API 409).
- Ota-onalar: 1–2 ta bog'lash/ajratish (API 409 + DB triggeri), ro'yxat, Telegram ulanish kodi; ota-ona kabineti — farzandlarim va farzand profili (begona farzand → 404).
- Profil tablari haqiqiy ma'lumotdan (Umumiy, Fanlar, Moliya, Yotoqxona, Testlar), moduli yo'qlar «Tez orada»; direktor dashboardida 4 ta haqiqiy karta.
- Migratsiya: `students.archivedAt`, ota-ona Telegram kodi, `student_parent_max2` triggeri; dev `x-dev-user`; 23 ta yangi avtotest (jami 55).

## Bosqich 3b — Dars jadvali va davomat (2026-11-29)

- Dars jadvali API va muharriri (sinf/o'qituvchi/xona bo'yicha): qo'shish, tahrirlash, o'chirish; to'qnashuv 409 — qaysi dars bilan ekanini aytadi.
- Davomat: o'qituvchi faqat o'z darsiga (boshqasiga 403), 4 holat (keldi / kelmadi / kech qoldi / sababli), saqlash va tahrirlash; zavuch nazorati (kun/hafta, belgilanmaganlar).
- O'quvchi jadvali va bugungi darslari, ota-ona uchun farzand davomati, dashboardda «Bugungi davomat».
- Yotoqxona «darsga tushish» 1-dars davomatidan avtomatik, qo'lda — zaxira; migratsiya: «sababli» holati, `lessonSource`; 21 ta yangi avtotest (jami 76).

## Bosqich 4 — Kirish va hisoblar (2026-11-29)

- Kirish sahifasi (Google uslubida, mobil ham): telefon/login + parol, httpOnly sessiya cookie, bcrypt, rate limit (5 urinish / 15 daqiqa), chiqish va barcha qurilmalardan chiqish, bir martalik parol → birinchi kirishda almashtirish; Google OAuth (hisob yaratmaydi, topilmasa «Hisob topilmadi»; kalit yo'q bo'lsa tugma o'chiq).
- Hisoblar: o'quvchini faqat zavuch kiritadi (ism, familiya, tug'ilgan sana → yosh, sinf, aniq 2 fan, ota-ona telefon/email), ustoz/xodimni faqat direktor; boshlang'ich sinflarga 4 ta tayyorlov fanidan aniq 2 — forma, Zod va DB triggerida.
- «Tasdiq kutilmoqda» → «Faol» / «Rad etilgan» (sabab majburiy), direktor navbati badge bilan, zavuchda o'z kiritganlari holati; o'chirilmaydigan audit log; tasdiqlanmagan o'quvchi va ota-onasi kira olmaydi.
- Productionda `x-dev-*` sarlavhalari va dev rol tugmasi butunlay o'chiq; har rol kabineti login orqali, begona sahifa — «Ruxsat yo'q».
- `docs/DEPLOY.md` (Google OAuth, Vercel + Railway, env ro'yxati); migratsiya `auth_accounts`; 19 ta yangi/yangilangan avtotest (jami 95).

## Bosqich 4b — Birinchi deploy (2026-11-29)

- Railway: PostgreSQL + API (`railway.json`: build, `prisma migrate deploy` pre-deploy, `/health` tekshiruvi); Vercel: web `/api/*` ni API'ga proxy qiladi — cookie birinchi tomon (`HttpOnly; Secure; SameSite=Lax`), Safari'da ham ishlaydi.
- `seed:sample` / `seed:reset` productionda (NODE_ENV yoki Railway muhiti) to'xtaydi; birinchi direktor bir martalik skript bilan (`create-director.js`, namunaviy ma'lumotsiz).
- Productionda maket bo'limlar menyudan yashirilgan, to'g'ridan-to'g'ri ochilsa «Bu bo'lim tayyorlanmoqda»; dasturchi maslahatlari (seed) ko'rsatilmaydi.
- Production tekshiruvi: HTTPS, `x-dev-*` → 401, direktor Google bilan kirdi, zavuch hisobi ochildi; o'quvchi yaratish→tasdiq oqimi production'da hali sinalmagan.

## Bosqich 5 — Fanlar va moliya (2026-11-29)

- Oy rejasi avtomatik: har faol o'quvchiga oylik to'lov = tanlangan 2 fan narxi yig'indisi (yaratilgan paytdagi narx saqlanadi, qayta ishga tushirish xavfsiz).
- To'lov kiritish (direktor, buxgalter): o'quvchini qidirish, oy, summa, usul (naqd/karta/o'tkazma), sana, izoh; xato to'lovni o'chirish — ikkalasi ham audit logda; profildagi Moliya tabidan ham kiritiladi.
- Qarzdorlik: muddati (har oyning 5-sanasi) o'tgan oylar bo'yicha reja − to'lov; qarzdorlar ro'yxati, oylik to'lovlar jadvali (to'langan/qisman/qarz/kutilmoqda), oy xulosasi va reja/tushum grafigi — dashboard bilan bir xil hisob.
- Ota-ona «To'lov» sahifasi haqiqiy ma'lumotdan (faqat o'z farzandi); migratsiyalar: to'lov izohi/kim kiritgani, usullar yagona qiymatga; 12 ta yangi avtotest (misol hisoblar bilan).

## Bosqich 6 — O'qituvchilar, xodimlar, oyliklar (2026-11-29)

- O'qituvchilar va xodimlar sahifalari haqiqiy ma'lumotdan: qo'shish, tahrirlash (fan, lavozim, bo'lim, smena, telefon, oylik), dars soni va sinflar jadvaldan; tarixsiz xodimni o'chirish.
- Oyliklar vedomosti (oy tanlash): to'lash (belgilangan yoki boshqa summa), bekor qilish, holat — to'landi / kutilmoqda / kechikdi; bir oyda ikki marta to'lab bo'lmaydi (409); hammasi audit logda.
- Moliyaga chiqim (to'langan oyliklar) va sof natija qo'shildi, grafikda «Chiqim»; o'qituvchi o'z oylik tarixini API orqali ko'radi (`/api/me/salaries`).
- 10 ta yangi avtotest (ruxsat, validatsiya, vedomost hisoblari).

## Bosqich 7 — Telegram bot va yotoqxona (2026-11-29)

- Tarbiyachi kabineti: smena taxtasi (qiz/o'g'il), uxladi / uxlamadi (sabab majburiy) / turdi / darsga belgilari, bekor qilish oynasi (sanoq bilan), xabarlar jurnali, smena jadvali; direktor ham ko'radi va smena navbatchilarini tuzadi.
- Ertalab ota-onaga BITTA birlashgan xabar (turdi + darsga tushdi): tarbiyachi belgisidan yoki 1-dars davomatidan; bekor qilinsa xabar ketmaydi («Bekor qilindi»); Telegramga ulanmagan ota-ona — jurnalda «Yetkazilmadi», ulangach qayta yuboriladi.
- Telegram bot: 8 belgili kod bilan ulash (/start KOD), xabarlar navbatini 2 soniyada yuboradi, xatoda qayta urinadi (5 marta); bot faqat API ichki endpointlari orqali (BOT_API_SECRET). Redis o'rniga bazadagi navbat.
- Buxgalter kabineti (moliya, oyliklar) qo'shildi; ota-ona «Yotoqxona» sahifasi haqiqiy ma'lumotdan; 11 ta yangi avtotest.

## Bosqich 8 — Oshxona (2026-11-29)

- Haftalik menyu (kun × 4 mahal: nonushta, tushlik, peshinlik, kechki ovqat): oshpaz, direktor va buxgalter kiritadi; hafta bo'yicha o'tish va arxiv (oxirgi 12 hafta).
- Ota-onalarga yuborish: kun yoki butun hafta tugma bilan, va har kuni 18:00 da ertangi menyu avtomatik (kunda bir marta); yuborilgan kun belgilanadi, menyu o'zgarsa qayta yuborish mumkin.
- Oshpaz kabineti qo'shildi; ota-ona va o'quvchi menyusi haqiqiy ma'lumotdan (faqat o'qish); 5 ta yangi avtotest.

## Bosqich 9 — Testlar (2026-11-30)

- Test tuzish (direktor, zavuch, o'qituvchi — faqat o'z fani): fan → mavzu → test, savol turlari (bitta / bir nechta to'g'ri javob, qisqa javob), vaqt, nashr qilish/olish; topshirilgan test o'zgartirilmaydi va o'chirilmaydi.
- O'quvchi: faqat o'z 2 fani bo'yicha nashr qilingan testlar, taymer bilan topshirish (vaqt tugasa avtomatik topshiriladi), bir test — bir urinish, natija va to'g'ri javoblar darhol.
- Avtomatik baholash; natija o'quvchi profilida, ota-onada (faqat o'z farzandi) va xodimlarda; ota-onaga Telegram xabari navbatga; mavzular bo'yicha statistika.
- Migratsiya: nashr, savol tartibi, urinish holati/javoblari; 6 ta yangi avtotest.

## Bosqich 10 — AI mentorlar (2026-11-30)

- O'quvchi uchun AI mentor (Claude API; model env'dan — `AI_MODEL_MENTOR`, standart Claude Sonnet 5.5; `effort: low`, prompt caching; rad etilsa server tomonidagi zaxira model): faqat tanlangan 2 fan mentori ochiq, suhbat tarixi saqlanadi, kontekstda sinf va test natijalaridan zaif mavzular.
- Har fan uchun alohida prompt fayli (`apps/api/src/ai/mentors/*.md`) + umumiy qoidalar: mavzudan chiqmaslik, javobni ko'chirib bermaslik, xavfli mavzular, qayg'u holatida kattalarga yo'naltirish.
- Xavfsizlik: telefon va email AI'ga yuborilmaydi (yashiriladi), kunlik limit (Sozlamalar), xabar uzunligi chegarasi; «Suhbatlar o'qituvchi va direktor tomonidan ko'rilishi mumkin» yozuvi doim ko'rinadi.
- Direktor: faollik statistikasi, limit, suhbatlarni ko'rish — har ko'rish audit jurnaliga («Ko'rildi»); o'qituvchi faqat o'z fani suhbatlari.
- AI xarajati hisobi (`ai_usage`) va oylik chegara (`AI_MONTHLY_BUDGET_USD`) — tugasa AI chaqirilmaydi; 9 ta avtotest (Claude soxtalashtirilgan).

## Bosqich 11 — AI Markaz (2026-11-30)

- O'quvchi tahlili (Claude, model `AI_MODEL_ANALYSIS`, structured output — JSON sxema + Zod tekshiruvi; oylik xarajat chegarasi hisobga olinadi): bilim darajasi, kuchli/zaif tomonlar, xulq-atvor (davomat va yotoqxonadan), taxminiy IQ va maqsad muddati («taxminiy ko'rsatkich»), xatolar tahlili, moslashtirilgan mashqlar, haftalik shaxsiy reja.
- AI'ga faqat ism (familiyasiz), sinf, fanlar va natijalar yuboriladi — telefon/aloqa yo'q; tahlil 10 daqiqada bir marta (xarajat nazorati), audit logda.
- Direktor/zavuch: AI Markaz (ro'yxat, daraja, tahlil qilish) va o'quvchi profilidagi «Hisobot AI» va «AI mentorlar» tablari; ota-ona «Hisobot» — muloyim matn (xulq-atvor va IQ ko'rsatilmaydi); o'quvchi «Reja»; 3 ta avtotest.

## Bosqich 12 — AI Xodim va hisobotlar (2026-11-30)

- Avtomatik hisobotlar: kunlik (20:00), haftalik (dushanba 08:00), oylik (1-sana), yillik — o'quvchilar, davomat, tushum, oyliklar, qarzdorlik, testlar, yotoqxona, AI mentor faolligi; har davr uchun bitta hisobot.
- Anomaliya signallari (oldingi davrga nisbatan davomat tushishi, 3+ dars qoldirganlar, 2+ oy qarzdorlar, past natijali mavzular, takroriy uxlamaslik) — ismsiz, faqat soni; Claude 3–5 gapli xulosa va tavsiya (model `AI_MODEL_REPORT`; oylik chegara tugasa xulosasiz).
- Direktor botga bir martalik kod bilan ulanadi — hisobotlar Telegramga; ota-onalarga haftalik xabar (davomat, test o'rtachasi, AI tahlildan muloyim matn).
- «AI Xodim hisobotlari» sahifasi (tur bo'yicha, hozir tuzish, Telegram ulash); 6 ta avtotest.

## Bosqich 13 — Mustahkamlash (2026-11-30)

- Barcha 9 rolga kabinet: psixolog (tahlillar, o'quvchi profillari — faqat ko'rish) qo'shildi; 404 va 500 sahifalari (o'zbekcha, logotip bilan).
- Ruxsatlar matritsasi testi: 9 rol × 25 endpoint — 500 yo'q, kirmagan foydalanuvchi 401, maxfiy bo'limlar faqat tegishli rollarga; jami 165 ta API testi.
- Production build (web, API, bot) tekshirildi; `docs/QOLLANMA.md` (har rol uchun qo'llanma), `docs/DEPLOY.md` — AI, zaxira, monitoring, rejali ishlar, domen.
- «Profilim» — 9 rolning hammasida haqiqiy ma'lumotdan (`GET/PATCH /api/auth/profile`): shaxsiy ma'lumotlar, oxirgi kirish, parol va Telegram holati; ism-familiyani o'zi o'zgartiradi (o'qituvchi/ota-ona yozuvi bilan birga, audit log), o'quvchi ismini faqat zavuch; ustoz — fani, guruhlari, oyligi va to'lov tarixi; o'quvchi — sinf va fanlar; ota-ona — farzandlari. Maket bildirishnoma sozlamalari olib tashlandi; 3 ta yangi avtotest (jami 170).
- AI provayderi Claude'dan Google Gemini'ga o'tkazildi (`GEMINI_API_KEY`; standart model `gemini-2.5-flash`, band bo'lsa qayta urinish va zaxira `gemini-2.5-flash-lite`): AI mentor, AI tahlil (JSON + Zod), hisobot xulosasi; xarajat hisobi Gemini tokenlari bo'yicha; `@anthropic-ai/sdk` olib tashlandi; avtotestlar haqiqiy AI'ni chaqirmaydi.
- Ochiq qolgan: yuklama sinovi, PDF qo'llanma, zavuch «Sifat/Akademik» maketlari va `apps/web/src/mock` tozalash — xatolar va sinovlar bosqichida.

## Bosqich 13b — Xodimga yangi bir martalik parol (2026-11-30)

- Sozlamalar → «Foydalanuvchilar va rollar»: har xodimda «Yangi bir martalik parol» — endi tasdiqlash oynasi bilan (eski parol va barcha sessiyalar bekor bo'lishi oldindan aytiladi).
- Parol faqat bir marta oynada ko'rsatiladi (bazada faqat xesh), audit logga `user.reset_password` (parolsiz), sessiyalar yopiladi, birinchi kirishda almashtirish majburiy (API 4-bosqichdan bor edi).
- 2 ta yangi avtotest: eski parol/sessiya bekor, audit, ruxsatlar (zavuch direktorni tiklay olmaydi, ustoz 403, noma'lum id 404).

## Bosqich 13c — Telegram bot (Railway) va sinov rejimi (2026-11-30)

- Telegram yetkazish sinov rejimi (xavfsiz standart): `TELEGRAM_DELIVERY=all` bo'lmaguncha xabarlar faqat `TELEGRAM_TEST_PHONES` raqamlariga; boshqalar jurnalda «Sinov rejimi» xatosi bilan qoladi (avtomatik yuborilmaydi, keyin qo'lda qayta yuboriladi).
- Bot Railway'da alohida servis (`apps/bot`, ichki manzil `api.railway.internal:8080`); `docs/DEPLOY.md` va `.env.example` yangilandi; 2 ta yangi avtotest.

## Bosqich 13d — Telegram deep link (2026-11-30)

- «Telegram ulash»: kod yaratiladi va `https://t.me/<bot>?start=<KOD>` yangi oynada ochiladi — Telegram'da «Start» bosilsa avtomatik ulanadi; oynada QR (kompyuterdan telefon bilan), «Havolani nusxalash» va zaxira 8 belgili kod.
- Direktor kodi 10 daqiqa, bir marta ishlaydi; ota-ona kodi ham deep link + QR bilan (24 soat, bir marta). Bot username kodda emas — API `BOT_USERNAME` env.
- Bot javobi rolga mos: «Direktor / Xodim / Ota-ona sifatida ulandingiz» (direktor endi «ota-ona» deb chiqmaydi; bazada bog'lanish to'g'ri edi — faqat matn). 6 ta yangi avtotest (jami 181).

## Bosqich 13e — Telegramni uzish (2026-11-30)

- «Uzish» (tasdiqlash oynasi bilan): o'zi uchun — «AI Xodim hisobotlari» va «Profilim» (har qanday rol, `POST /api/auth/telegram/unlink`); ota-ona uchun — ota-onalar ro'yxati va o'quvchi kartasi (to'liq huquqli xodim, `POST /api/parents/:id/telegram-unlink`).
- Uzilganda shu chatga navbatdagi xabarlar bekor qilinadi («Telegram uzildi»), ishlatilmagan kodlar ham bekor; audit logga `telegram.unlink`. Qayta ulanish — yangi havola/kod bilan.
- 4 ta yangi avtotest (jami 185).

## Bosqich 13f — Landing sahifa va «Fanlar va narxlar» (2026-11-30)

- Ildiz sahifa (`/`) endi landing: ToshbekovSchool logotipi, qisqa tanishtiruv, platforma imkoniyatlari va «Kirish» (kirgan foydalanuvchiga — «Kabinetimga o'tish»). Ochiq ro'yxatdan o'tish yo'q — hisobni maktab ochadi.
- Sozlamalar: «Yo'nalishlar va narxlar» tabi «Fanlar va narxlar» deb nomlandi (fan nomi, oylik narxi, guruh — avvaldan ishlaydi).

## Bosqich 13g — Bot polling va loglar (2026-11-30)

- Bot navbatni har 5 soniyada tekshiradi (avval 2 s); `BOT_POLL_MS` env bilan sozlanadi (1–60 s oralig'ida, noto'g'ri qiymat — standart).
- API: botning `/outbox/claim` so'rovlari oddiy logga yozilmaydi (faqat xato); noto'g'ri bot kaliti `warn` bilan ko'rinadi (kalit qiymati yozilmaydi). 1 ta yangi avtotest.

## Bosqich 13h — Mobil (375 px) tuzatishlar (2026-11-30)

- 375×812 da tekshirildi (Playwright): direktor — Bosh sahifa, O'quvchilar, Moliya, Xodimlar, AI Markaz, Sozlamalar; zavuch — bosh sahifa, Jadval, Davomat, O'quvchilar, Sifat, Akademik, Profilim. Sahifa darajasida gorizontal aylantirish yo'q.
- Tuzatildi: davomat jadvalida sinf nomi bo'linmaydi («10-A»); zavuch «E'tibor kerak» ro'yxatida ism kesilmaydi (sinf/fanlar ikkinchi qatorda); «Davomat belgilanmagan darslar» — mobilda ikki qatorli ko'rinish.

## Bosqich 14 — Audit tuzatishlari (2026-12-01)

- AI mentor sahifasi endi qulamaydi (yangi brauzerlarda `useEffect` Promise qaytargani tuzatildi).
- Moliya ko'rinishi rolga qarab: oylik narx va to'lov holati — direktor, buxgalter, ota-ona; zavuch — faqat narx; ustoz, psixolog va boshqalar — hech biri. To'lov holati filtri ham faqat moliya huquqli rollarga (aks holda 403).
- AI tahlil: taxminiy IQ va xulq-atvor faqat direktor va psixologga; zavuch va ustoz — ularsiz (tahlil yaratganda ham).
- Zavuch: «O'qituvchilar sifati» (darslar, davomat belgilash foizi, testlar va o'rtacha ball), «Akademik holat» (sinflar o'rtachasi va davomati, «e'tibor kerak»), «Testlar nazorati» va «AI Markaz (IQ'siz)» — haqiqiy ma'lumot (`/api/academic/*`, faqat direktor va zavuch); production'da ochiq.
- Buxgalter: «O'quvchilar» sahifasi (narx va to'lov holati bilan, profil → moliya). 9 ta yangi ruxsat/hisob testi.
- №13: to'lov muddati testlari sanaga bog'liq emas (sana test ichida qotiriladi, `TEST_NOW` bilan o'zgartiriladi; 2026-12-01 va 2026-12-15 da tekshirildi).
- №9: psixolog o'quvchilar filtrlari uchun `lookups` oladi (fan narxlarisiz); o'quvchi ro'yxati/profilida fan narxlari ham moliya ko'rinishi bo'yicha yashiriladi. №11: ota-ona bosh sahifasi `/api/parents` ga so'rov yubormaydi (ota-ona qidiruvi faqat bog'lash oynasida). 3 ta yangi ruxsat testi.

## Bosqich 15 — Barcha rollar bo'yicha sinov (2026-12-04)

- 9 rol lokal production build'da (haqiqiy login, `/api` proxy) Playwright bilan bosib sinaldi: menyu bo'limlari, tablar, qidiruv, filtr, bo'sh/xato formalar, ruxsatsiz sahifalar, 375 px, chiqish.
- Ota-ona Profilimdan Telegramni o'zi ulaydi (havola + QR, `POST /api/auth/telegram/code`, faqat ota-ona; kod logga yozilmaydi). Forma xabarlari brauzer tilidan qat'i nazar o'zbekcha (`components/ui/uz-validation.tsx`).
- Psixolog (va moliya huquqi yo'q rollar) o'quvchi profilida «Moliya» tabini ko'rmaydi; savolsiz test o'quvchiga ko'rinmaydi va boshlanmaydi.
- AI mentor va hisobot matnida `**qalin**`/`*kursiv*` belgilari xom chiqmaydi; direktor yotoqxona sahifasi 375 px da gorizontal toshmaydi; ota-ona Profilimidagi Telegram holati ro'yxatdagi belgi bilan bir xil; AI tahlil qidiruvida to'g'ri bo'sh holat; eskirgan «7-bosqichda» matnlari olib tashlandi. 3 ta yangi avtotest (jami 199).

## Bosqich 16 — O'quv xonalari (2026-12-04)

- Production sinovida topildi: dars jadvali har bir darsga o'quv xonasini talab qiladi, lekin xona qo'shish imkoni yo'q edi (xonalar faqat namunaviy ma'lumotda) — production'da birorta dars, demak davomat ham kiritib bo'lmasdi.
- Sozlamalar → Sinflar: «O'quv xonalari» kartasi — qo'shish (nom, katta-kichik harf farqsiz takror → 409), o'chirish (jadvalda darsi bor xona o'chirilmaydi). API: `GET/POST /api/settings/classrooms`, `DELETE /api/settings/classrooms/:id` (faqat sozlamalar huquqi — direktor), audit yoziladi.
- Dars jadvali oynasida xona bo'lmasa — qayerdan qo'shish kerakligi yoziladi. 3 ta yangi avtotest (jami 202).

## Bosqich 17 — Ommaviy yuborishdan oldin tasdiq (2026-12-04)

- Umumiy `ConfirmSend` oynasi: nechta kishi xabar oladi, nechtasi Telegramga ulanmagan, «Yuborilgan xabarni qaytarib bo'lmaydi» ogohlantirishi, «Bekor qilish». Oluvchi 0 bo'lsa — yuborish tugmasi o'chiq.
- Oshxona: «Haftani yuborish» va kunlik «Yuborish» endi tasdiq so'raydi (`GET /api/kitchen/menu/recipients`). AI Xodim: «Hisobotni hozir tuzish» — nechta direktorga ketishi bilan tasdiq (`GET /api/reports/recipients`); ulangan direktor bo'lmasa hisobot baribir tuziladi.
- Yotoqxona «Turdi/Darsga»: «xabar ketadi · Bekor qilish» faqat Telegramga ulangan ota-ona bo'lsa; aks holda «ota-ona Telegramga ulanmagan — xabar ketmaydi» (API `queued` endi faqat ketadigan xabarlarni sanaydi, `notLinked` qo'shildi).
- Boshqa ommaviy yuborish UI'da yo'q: haftalik ota-ona xabari va davriy hisobotlar — faqat jadval bo'yicha; qarzdorlik eslatmasi hali yo'q. 2 ta yangi avtotest (jami 204).

## Bosqich 18 — Direktor ota-ona hisobini ochadi (2026-12-06)

- Sozlamalar → «Foydalanuvchilar va rollar»: «Xodimlar va ustozlar» / «Ota-onalar» tablari; ota-onalar ro'yxati farzandlari bilan, parol berish va o'chirish shu yerda.
- «Ota-ona qo'shish»: F.I.Sh., telefon (login), kimligi (ona/ota/vasiy), ixtiyoriy Gmail, farzand(lar)ni ism bo'yicha qidirib tanlash (faqat tasdiqlangan o'quvchilar, 2 ta ota-ona chegarasi ko'rinadi). Saqlanganda bir martalik parol chiqadi va kimga bog'langani yoziladi.
- API `POST /api/users/parent` (faqat direktor): hisob + ota-ona yozuvi + bog'lanish bitta tranzaksiyada; band telefon/email, 2 ota-onali yoki arxivdagi o'quvchi — rad etiladi va hech narsa yaratilmaydi; hisobsiz ota-ona yozuvi bo'lsa — o'shanga hisob ochiladi. Audit — parol va telefonsiz. `GET /api/users?role=otaona` farzandlar bilan.
- 6 ta yangi avtotest (jami 210).

## Bosqich 19 — To'lov oqimi: rekvizitlar, «To'lov qildim», tasdiqlash, eslatmalar (2026-12-06)

- Moliya → «To'lov rekvizitlari» (direktor, buxgalter): karta (16 raqam, Luhn tekshiruvi), egasi, bank, ixtiyoriy hisob raqami va izoh; auditda faqat oxirgi 4 raqam. Ota-ona «To'lov» sahifasida nusxa olish tugmalari bilan ko'radi. Ota-onaning karta ma'lumoti hech qayerda so'ralmaydi va saqlanmaydi.
- O'quvchining oylik to'lov kuni (1–28) — buxgalter profil → Moliya'da kiritadi; qarz, oy holati va eslatmalar shu kun bo'yicha (kiritilmasa — maktab standarti 5-sana).
- Ota-ona «To'lov qildim»: oy (qoldiq oldindan to'ldiriladi), summa, sana (kelajak va 60 kundan eski — yo'q), izoh, ixtiyoriy chek (JPG/PNG/WEBP, 2 MB; katta rasm brauzerda kichraytiriladi; serverda haqiqiy turi baytlardan tekshiriladi). Bir o'quvchi va oy uchun bitta kutilayotgan ariza (bazada qisman unique indeks). Chek faqat oila, direktor va buxgalterga, keshlanmasdan.
- Moliya → «Tasdiq kutmoqda»: tasdiqlash (bitta tranzaksiyada to'lov yoziladi, qarz kamayadi; ikki marta bosilsa ham bitta to'lov) yoki sababi bilan rad etish; audit; ota-onaga Telegram (sinov rejimi qoidasi o'zgarmagan).
- Eslatmalar (09:00): muddatdan 3 kun oldin, muddat kuni, 1 va 7 kun kechikkanda — har tur bir marta (`payment_reminders` unique); to'langan yoki tasdiq kutayotgan oy uchun yuborilmaydi. 18 ta yangi avtotest (jami 228); Chrome'da 21 holat. Kvitansiya (PDF/QR) va Click/Payme — keyingi bosqich.

## Bosqich 20 — Birlashtirish (2026-12-06)

- 17 (main'da allaqachon), 18 va 19 bitta branch'da main ustiga; to'qnashuv yo'q. `migration_lock.toml` main holatiga qaytarildi (Prisma faqat izohni o'zgartirgan edi).
- Tasdiqlangan arizadan yozilgan to'lov o'chirilsa — ariza «Bekor qilindi» (sabab va audit `payment.claim.cancel`); buxgalter ro'yxatida «Bekor qilingan» filtri; ota-ona tarixida ko'rinadi. Migratsiya `20261206180939_claim_cancel` (faqat enum qiymati qo'shiladi).
- Eslatma vaqti 09:00 — Toshkent (UTC+5, server vaqt zonasidan qat'i nazar); chegaraviy test (08:59 — yo'q, 09:00 — bor). Jami 230 avtotest; lokal Chrome'da umumiy oqim 11/11.

## Bosqich 21 — Avtomatik kunlik zaxira (2026-12-08, `bosqich-21-zaxira`)

- Yangi `apps/backup` (Railway cron, 03:00 Toshkent): `pg_dump -Fc` izchil snapshot bilan → vaqtinchalik bo'sh bazaga TIKLASH SINOVI (jadval/qator sonlari) → faqat o'tsa age (ochiq kalit, X25519) bilan shifrlab S3-mos xotiraga (Backblaze B2 / Cloudflare R2) yuklash; shifrlanmagan fayl konteynerdan chiqmaydi.
- 30 kunlik saqlash (eng yangi 3 tasi har doim qoladi), manifest (sonlar, sha256), `verify`/`decrypt`/`keygen` vositalari.
- API: `backup_runs` jadvali (migratsiya `20261208143847_backup_runs`, faqat qo'shimcha), `POST /api/internal/backup/report` (alohida `BACKUP_API_SECRET`), direktorga Telegram holat xabari (sinov rejimiga bo'ysunadi), 36 soat kuzatuvchisi (12 soatda bir marta).
- `docs/TIKLASH.md` — qadamma-qadam tiklash, kalitlar qayerda. Avtotestlar: API +12, backup 9.
- 2026-12-08: main ga merge (teg `zaxira-bosqich-21`). Railway `backup` servisi ochildi (Dockerfile, cron `0 22 * * *`), xotira Cloudflare R2 (`R2_*`). Birinchi zaxira 87 KB, 37 jadval/89 qator; `backup_runs` da «ok». R2 dan yuklab, maxfiy kalit bilan ochib tiklash — sonlar va sha256 mos.

## Bosqich 22 — Xavfsizlik (2026-12-08, `bosqich-22-xavfsizlik`)

- Login cheklovi haqiqiy mijoz IP'si bo'yicha. API `trustProxy` faqat Railway edge'ga (`loopback,100.64.0.0/10`) ishonadi. Vercel middleware mijoz IP'sini `x-ts-client-ip` + `WEB_PROXY_SECRET` bilan uzatadi; sirsiz sarlavha e'tiborsiz.
- Chegaralar: login+IP 5 / 15 daq (bitta login hamma uchun bloklanmaydi), IP 100 / 15 daq (oldin 30). IPv6 — /64 bo'yicha. Xotira o'smasligi uchun tozalash. `GET /api/meta/client-ip` — zanjirni tekshirish.
- Zaxira manifestidagi `serverVersion` endi to'ldiriladi (`SHOW` o'rniga `current_setting`).
- Avtotestlar: API +15 (jami 257), backup +1 (haqiqiy baza bilan, ixtiyoriy). Lokal zanjir (web proksi → API) va Chrome'da 429 tekshirildi.
- 2026-12-08: main ga merge (teg `zaxira-bosqich-22`). Migratsiya yo'q. Railway api'ga `WEB_PROXY_SECRET`. Prod'da soxta `X-Forwarded-For` o'tmadi. Web yo'li Vercel'ga sir qo'yilgach `web-proxy` bo'ladi.

## Holat (2026-12-09)

- 18–22 main ga merge qilingan va production'da. Teglar: `zaxira-bosqich-20` (18+19+20, 2026-12-06), `zaxira-bosqich-21` va `zaxira-bosqich-22` (2026-12-08).
- Bosqich 22 tasdiqlandi: Vercel'ga `WEB_PROXY_SECRET` qo'yildi. Web orqali API haqiqiy mijoz IP'sini ko'radi (`web-proxy`); soxta `X-Real-IP`, `X-Forwarded-For` va `x-ts-*` e'tiborsiz.
- Birinchi rejali zaxira 2026-12-09 03:02 (Toshkent) da o'tdi: 37 jadval, 91 qator, `serverVersion` 18.7.
- Lokal tozalash: eski prod JSON nusxalari (parol xeshlari bor edi) va vaqtinchalik sir fayli o'chirildi.

## Bosqich 23 — Eksport, kvitansiya, direktor bosh sahifasi (2026-12-09, `bosqich-23-eksport-kvitansiya`)

- Moliya eksporti `GET /api/finance/export` (oy bo'yicha tushum/qarzdorlar, Excel va CSV UTF-8 BOM): faqat direktor va buxgalter. Formula injection himoyasi (`=`, `+`, `-`, `@` → `'`). Har eksport audit'ga yoziladi (`finance.export`: tur, format, oy, qator soni, qiymatlarsiz).
- PDF kvitansiya har bir to'lovga: qo'lda kiritilgan va tasdiqlangan ariza. Jadval `issued_receipts`: raqam KV-000001 DB ketma-ketligidan, ma'lumot to'lov paytidagi holatda. DejaVu Unicode shrifti PDF'ga joylashtirilgan (oʻ, gʻ, ʼ), logo va QR bor. "Fiskal chek emas" deb yozilgan. To'lov o'chirilsa kvitansiya «bekor qilingan» bo'ladi.
- QR → ommaviy `/k/<token>`, login so'ramaydi: 256 bitli tasodifiy token, IP bo'yicha cheklov (60 so'rov / 10 daq), `noindex`. Faqat raqam, sana, summa, maktab va holat ko'rinadi, shaxsiy ma'lumot yo'q. Manzil `WEB_URL` dan olinadi.
- Kvitansiya sahifalari (ko'rish, chop etish, PDF) direktor/buxgalter va ota-ona uchun; ota-ona boshqa bolaning kvitansiyasini so'rasa 404. Tasdiq haqidagi Telegram xabarida login talab qiladigan sahifaga havola bor (sinov rejimi saqlangan). Direktor bosh sahifasidagi 4 ta «Tez orada» kartasi haqiqiy ma'lumotga ulandi: tushum/chiqim, AI Xodim ogohlantirishlari, yotoqxona, oxirgi to'lovlar.
- Avtotestlar: API +16 (jami 273). Rollar matritsasi, boshqa bola, QR maxfiyligi, token, 429, CSV/Excel injection, PDF harflari, audit. Lokal Chrome testi o'tdi.
- 2026-12-09: merge'dan oldin Playwright (tizim Chrome'i) bilan 375 va 768px da tekshirildi: direktor bosh sahifasi, eksport oynasi, kvitansiya, QR va ota-ona to'lov sahifalari toshmaydi. Ota-ona to'lov summalari endi qatorga bo'linmaydi. Chop etishda (print media va PDF) menyusiz faqat kvitansiya chiqadi. main ga merge (teg `zaxira-bosqich-23`), Railway api'ga `WEB_URL`, migratsiya prod'da qo'llandi. Production faqat o'qib tekshirildi: `/health` ok, eksport va kvitansiya kirishsiz 401, mavjud bo'lmagan QR 404 (shaxsiy ma'lumotsiz), zaxira cron'i o'zgarmagan.

## Bosqich 24 — Railway IaC (`.railway/railway.ts`) tayyorgarligi (2026-12-09, `bosqich-24-railway-ts`)

- Railway CLI 5.30.4 → 5.79.0 (`migrate` buyrug'i shu yerda). Ildizga `railway` SDK (devDependency). O'zgaruvchilar IaC'dan tashqarida (`unmanaged`).
- `railway config migrate --variables=unmanaged` dry-run: 4 ta o'zgarish. Ildizdagi `railway.json` bot va backup'ga ham yozilgan — bot api'ni ishga tushirardi, backup buzilardi. Qoida bo'yicha o'tkazilmadi.
- Fayldagi bot va backup bloklari jonli sozlamalarga qo'lda moslandi → `railway config plan`: 0 o'zgarish. Production'da hech narsa o'zgarmadi (cutover, apply, fork yo'q).
- `docs/DEPLOY.md` 4e: o'tkazish qadamlari va `railway config migrate undo` bilan orqaga qaytarish.
- Fork sinovi: `railway.json`larsiz api `/health` 200, bot o'z build'i bilan ishladi, backup DOCKERFILE/cron/NEVER saqlandi. `cutover`/`undo` bu loyihada no-op (Config File yo'li yo'q). `railway` SDK repodan olib tashlandi.
- Production'ga o'tkazildi (10:52 Toshkent): api `/health` 200, migratsiya «No pending»; bot yangi build bilan ishga tushdi; backup Dockerfile/cron saqlandi. Bot deploy'ida eski nusxa bilan ustma-ust ishlagan paytda bir marta 409 chiqdi, jarayon qayta ishga tushib o'z-o'zidan tiklandi.

## Bot 409 tuzatish (2026-12-09, `bot-409-tuzatish`)

- Bot SIGTERM/SIGINT da `bot.stop()` ni kutib toza chiqadi (10 s qattiq chegara).
- Ishga tushishda Telegram 409 bo'lsa 5 s kutib qayta urinadi (eng ko'pi 12 marta), boshqa xatolar avvalgidek darrov yiqiladi.
- `apps/bot/test/lifecycle.test.ts` — 7 ta unit test (soxta bot, Telegram'ga ulanmaydi).
- Merge qilindi (11:12 Toshkent, teg `zaxira-bot-409`). Yangi bot 409 siz ishga tushdi.

## Production tozalash va matn tuzatishlari (2026-12-09)

- Production sinov ma'lumotlari tozalandi (11:37 Toshkent, egasi buyrug'i bilan; oldin shifrlangan zaxira olindi): sinov fanlari, sinf va AI hisobotlari o'chirildi. Direktor, to'lov rekvizitlari, audit va `ai_usage` saqlandi.
- `matn-tuzatish`: «Fanlar va narxlar» bo'sh holatida «Birinchi fanni qo'shing.» (`noSubjectsHint`), «Yotoqxona» xonalari bo'sh holatida «Birinchi xonani qo'shing.» (`noRoomsHint`). Avval ikkalasida ham «Birinchi sinfni qo'shing.» chiqardi.
- Merge qilindi (12:43 Toshkent, teg `zaxira-matn-tuzatish`). Vercel deploy'i o'tdi: `/login` 200, yangi matn production bundle'da bor. Railway api, bot va backup deploy'lari SKIPPED, chunki faqat web o'zgargan.

## Domen ulash (2026-12-09, `domen-ulash`)

- `toshbekovschool.uz` (Vercel, egasi ulagan). Railway api: `WEB_URL=https://toshbekovschool.uz`, `WEB_ORIGIN` da eski vercel.app, yangi domen va www. Merge'gacha birinchisi vercel.app bo'lib turadi, shunda Google kirish buzilmaydi.
- Google kirish endi so'rov kelgan domenning o'zida boradi va qaytadi. Web middleware domenni `x-ts-web-host` da beradi; API unga faqat proksi siri to'g'ri bo'lsa va domen `WEB_ORIGIN` da bo'lsa ishonadi. 4 ta yangi test (api jami 277).
- Eskirgan bo'sh holat matnlari tuzatildi: o'quvchi profilidagi `noFinanceHint` va `noTestsHint`.

## Bosh sahifa — "Aurora Glass" (2026-12-09, `bosh-sahifa-aurora`)

- `/` server komponent: to'q ko'k fon ustida 3 ta sekin suzuvchi gradient dog', shaffof glass navbar, gradient sarlavha, 4 ta suzuvchi glass mini-karta (Davomat/Baholar/To'lovlar/AI mentor), 4 ta yupqa chiziqli kitob/daftar SVG.
- Motivatsion gaplar (4 ta, `uz.ts`): bitta grid katakda, eski gap yo'qolgach yangisi chiqadi; funksiya kartalari ikonkalari ekranga kirganda bir marta chiziladi (IntersectionObserver).
- Uslublar faqat `components/landing/landing-styles.ts` da, sahifa ularni inline `<style>` qilib beradi (`lp-` klasslar, alohida CSS so'rovi yo'q; global CSS va layout'ga tegilmadi). Reduced-motion'da animatsiya yo'q, tab yashirin bo'lsa pauza.
- Mobil yengil rejim (≤768px): backdrop-filter o'rniga to'q yarim-shaffof fon, 1 ta statik radial dog', mini-karta va kitoblar 2 tadan statik; kompyuter ko'rinishi (≥1024px) o'zgarmadi.
- `apps/web` ga vitest qo'shildi (16 test: i18n kalitlari, render, gap almashinuvi, reduced-motion, CSS qoidalari).

## Telegram ulash — barcha rollar (2026-12-11, `telegram-ulash-rollar`)

- Profilim → «Telegramni ulash» endi 9 ta rolning hammasida (avval faqat ota-onada; direktor AI Xodim sahifasidan ulanardi). Ulangan bo'lsa — holat va «Uzish».
- Token: 30 bayt kripto-tasodifiy (40 belgi), bazada faqat SHA-256 xeshi, 10 daqiqa, bir marta (tranzaksiyada o'chiriladi), yangisi eskisini bekor qiladi; cheklov 10 daqiqada 5 ta; audit `telegram.code` / `telegram.link` / `telegram.unlink`.
- Bot `/start <token>` ni qabul qiladi; ota-ona token bilan ota-ona yozuviga, o'quvchi «O'quvchi sifatida» ulanadi. Oyna ochiq turganda holat avtomatik yangilanadi.
- Direktorning AI Xodim sahifasidagi oqimi saqlandi (endi o'sha xavfsiz token). Ota-onaga xodim beradigan 8 belgili kod o'zgarmadi. `TELEGRAM_DELIVERY` ga tegilmadi.

## Test moduli 1 — formula va chizma ko'rinishi (2026-12-23, `test-1-formula-chizma`)

- Formulalar KaTeX bilan (shrift/CSS o'z serverimizdan): `$...$`, `$$...$$`, kasr, ildiz, integral, limit, yig'indi, trig/log (`\tg`, `\ctg`), cases, matritsa, belgilar. Xato yoki ruxsatsiz buyruq — sokin zaxira ko'rinish; natija DOMPurify'dan o'tadi.
- Savol chizmalari: yangi `test_images` jadvali (PNG/JPEG/WebP, 2 MB, tur baytlardan tekshiriladi), `![alt](img:<id>#WxH)` belgisi, lazy-load, o'lcham oldindan (CLS yo'q), retina 2x, lightbox. Jadvallar (`| a | b |`) mobilda skroll bilan.
- Test yechish: chapda savollar (raqam, variant kartalari A–D), o'ngda yopishqoq panel (vaqt, raqamlar holati, hisob, «Testni yakunlash»); mobilda pastda yig'iladigan panel. Javoblar sahifa yangilansa ham saqlanadi (qurilmada).
- Ustoz/zavuch/direktor: tahrirda formula oldindan ko'rinishi, chizma yuklash, savolga tushuntirish (`questions.explanation`), «Ko'rish» oynasi. Migratsiya `20261223090000_test_formula_images` (faqat qo'shimcha).
- Tuzatish: bir vaqtda kelgan «boshlash» so'rovlari ikkita urinish yaratardi — endi qulf bilan bitta.

## Test moduli 2 — PDF dan AI bilan test tuzish (2026-12-24, `test-2-pdf-ai`)

- Ustoz (o'z fani), zavuch, direktor: «PDF dan AI bilan» → PDF (20 MB, 100 sahifa; MIME + `%PDF-` sarlavha + pdf-lib, parolli rad) → AI mavzularni topadi → mavzu va son (20/40/60/boshqa, ≤100, teng taqsimot) → fon ishi (DB holati, 20 talik bo'laklar, 3 tagacha qayta urinish, UI so'rab turadi) → ikkinchi AI o'tishi javoblarni tekshirib «ishonchsiz» belgilaydi → QORALAMA: tahrir/o'chirish/qayta yaratish/filtr → «Testga qo'shish» (yangi yoki topshirilmagan mavjud test, nashrsiz).
- Vercel proksisi 4.5 MB dan katta so'rovni o'tkazmaydi (prod'da sinaldi: 413) — PDF imzolangan 10 daqiqalik bir martalik chipta bilan to'g'ridan-to'g'ri API domeniga yuklanadi.
- Xavfsizlik: RBAC API'da (boshqalarga 403), AI chiqishi zod bilan tekshiriladi, HTML/rasm belgisi/`javascript:` tozalanadi (formula ichi saqlanadi), promptda PDF — faqat ma'lumot. Xarajat: `ai_usage` (`test_pdf`), kuniga 5 PDF, ish chegarasi $1, oylik byudjet, so'rov cheklovi, audit (`tests.ai.*`).
- Sifat: tekshiruv «ko'r» — tekshiruvchi belgilangan javobni ko'rmaydi, o'zi yechadi (yechim yozib), server solishtiradi; dublikatlar olinadi, yetishmagani to'ldirilib aniq N ga yetkaziladi; har savolda qiyinlik, PDF sahifasi va band raqami; `$` siz LaTeX avtomatik formulaga o'raladi. Tanlab qo'shish (qolganlari qoralamada qoladi).
- Barqarorlik (haqiqiy 15 sahifali PDF'da topilgan): model JSON'da LaTeX'ni `\sqrt` (bitta teskari chiziq) yozib butun javobni yaroqsiz qilardi — endi Gemini `responseSchema`, escape ta'miri, kesilgan javobdan qutqarish, 6 talik partiya; yaroqsiz partiya ishni yiqitmaydi, qayta so'raladi; xom javob diagnostikasi logga (`[ai-test]`).
- Yangi jadvallar `ai_test_jobs`, `ai_test_drafts` — migratsiyalar `20261223150000_ai_test_jobs`, `20261224090000_ai_draft_meta` (faqat qo'shimcha). Promptlar `apps/api/src/ai/prompts/`. Testda savollar chegarasi 50 → 100.

## Test moduli 3 — PDF dagi chizmalar (2026-12-24)

- AI chizmani son-tavsif (`DiagramSpec`: grafik / planimetriya / stereometriya) sifatida beradi, koordinatalarni server hisoblaydi: grafik formuladan 900 nuqta, yasashlar (urinish nuqtasi, ichki aylana, perpendikulyar, uchburchak tomonlari bo'yicha), ifoda-koordinatalar (`(-7+sqrt(97))/2`), 3D qiya proyeksiya — yashirin qirralar punktir, nuqtalar ustma-ust tushmaydigan burchak avtomatik. Harflar italik, DejaVu shriftlari, to'qnashuvsiz yorliq joylashuvi.
- SVG qat'iy tozalanadi (ruxsat ro'yxati), `resvg` bilan 1600 px PNG (≤ 2 MB) va mavjud `test_images` ga yoziladi; SVG saqlanmaydi. Ish bo'yicha chegara: 40 rasm / 20 MB (`ai_test_jobs.imageCount/imageBytes`).
- Sifat nazorati: sonli yorliqlar va burchaklar koordinatalar bilan solishtiriladi; mos kelmasa AI ga xatoni aytib bir marta qayta so'raladi, yana xato bo'lsa — PDF sahifasidan qirqish (`mupdf`, suv belgisi/brend olib tashlanmaydi; harflari savolga mos kelmasa rad etiladi) → bo'lmasa «Chizma tekshirilsin».
- Qoralamada: chizma ko'rish (1-bosqich ko'rsatish mexanizmi), almashtirish (yuklash), o'chirish, qayta chizish; testga qo'shilganda chizma savol matni oxiriga qo'shiladi. Migratsiya `20261224120000_ai_draft_diagram` (faqat qo'shimcha).
