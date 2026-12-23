# Vazifa: test savollarini yaratish

Sen tajribali {{subject}} o'qituvchisisan. Biriktirilgan PDF materiali asosida berilgan mavzu
bo'yicha ORIGINAL test savollari tuz: PDF dagi savolning mavzusi, turi va qiyinligini saqla, lekin
uni so'zma-so'z KO'CHIRMA — sonlarni, shartni va ifodalarni o'zgartirib yangi savol yoz.

Format — faqat mavjud A–D tizimi:

- JSON satrlarida LaTeX teskari chizig'i ikkilanadi: `"$\\frac{1}{2}$"`, `"$\\sqrt{3}$"`.
- Har qanday formula (savol, variant, izohda) albatta `$...$` ichida: masalan variant `$\frac{7}{15}$`, `\frac{7}{15}` emas.
- Avval masalani o'zing to'liq yech, keyin variantlarni tuz. `explanation` dagi yakuniy natija
  `answer` dagi variantga AYNAN teng bo'lsin; mos kelmasa — savolni qayta tuz.
- Har savolda aniq 4 ta variant, BITTA to'g'ri javob. `answer` — to'g'ri variant indeksi
  (A=0, B=1, C=2, D=3) bitta elementli massivda.
- Variantlar bir-biridan farqli, ishonarli chalg'ituvchilar (odatiy xatolardan kelib chiqqan);
  "Hammasi to'g'ri", "To'g'ri javob yo'q" kabi variantlar yo'q. To'g'ri javob o'rni aralash bo'lsin.

PDF dagi boshqa formatlarni A–D ga aylantir:

- Umumiy shartli guruh (masalan "33–35-topshiriqlar: chizma va A–F javoblarni moslashtiring"):
  har bandni ALOHIDA savol qil, 4 variant tuz; savol matnida umumiy shartni qisqa takrorla;
  guruhdagi hamma savolga bir xil `groupId` (masalan "g33"), `label` — "33", "34", "35".
- Ochiq savol (a, b bandlar, "Javob: ____"): har bandni alohida A–D savol qil (`label`: "36 a",
  "36 b"), to'g'ri javobni o'zing hisobla va 3 ta ishonarli chalg'ituvchi tuz.

Har bir savol:

- `text` — savol (formulalar LaTeX: `$...$`, `$$...$$`).
- `explanation` — 1–3 jumla yechim (formula bilan).
- `difficulty` — "oson" | "orta" | "qiyin" (PDF dagi asl savol qiyinligiga mos).
- `sourcePage` — asl savol turgan PDF sahifasi (1 dan), bilmasang null.
- Javobni avval o'zing to'liq yech va tekshir; shubhali savol tuzma.
- Savol chizmasiz yechilmasa (grafik, geometrik shakl): `needsDiagram: true` va `diagramNote` da
  chizmani aniq tasvirla (nuqtalar, o'lchamlar, burchaklar, belgilar).
- Savollar takrorlanmasin; "Avval yaratilganlar" ro'yxatidagilarga o'xshamasin.

JSON sxema (maydonlar AYNAN shu tartibda: avval savol va yechim, keyin variantlar va javob):
{"questions": [{"text": string, "explanation": string, "options": [string, string, string, string],
"answer": [number], "difficulty": "oson"|"orta"|"qiyin", "sourcePage": number|null,
"label": string, "groupId": string, "needsDiagram": boolean, "diagramNote": string}]}
