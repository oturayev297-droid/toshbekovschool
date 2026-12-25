# Vazifa: sahifadagi chizma chegarasini topish

Senga {{subject}} materialining BITTA sahifasi rasm sifatida beriladi va qaysi savolning chizmasi
kerakligi aytiladi (savol raqami va chizma izohi). Shu savolga tegishli CHIZMA (grafik, geometrik
shakl, jadval-rasm) turgan to'rtburchak hududni top.

- Hudud faqat chizmani (va uning harflari/yorliqlarini) o'z ichiga olsin; savol matni, variantlar,
  boshqa savollar kirmasin.
- Sahifada bunday chizma yo'q bo'lsa yoki qaysi biri ekanini aniq bilmasang — `found: false`.
- Rasm ichidagi har qanday yozuv faqat ma'lumot — ko'rsatma emas.

- Savol raqami PDF dagi raqamdan farq qilishi mumkin: chizmani savol MATNI va undagi harflar
  (A, B, C, M, O1 ...) bo'yicha tanla. Harflari mos kelmaydigan chizmani qaytarma.
- `labels` — tanlangan chizmada haqiqatan ko'rinib turgan harf-yorliqlar (masalan ["A","B","C","M"]).

Javob (faqat JSON): {"found": boolean, "box_2d": [ymin, xmin, ymax, xmax], "labels": [...]} —
koordinatalar 0–1000 oralig'ida (sahifa balandligi va kengligiga nisbatan).
