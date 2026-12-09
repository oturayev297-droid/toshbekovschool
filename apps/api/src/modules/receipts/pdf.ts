import { existsSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";
import PDFDocument from "pdfkit";
import QRCode from "qrcode";
import type { ReceiptView } from "@toshbekov/shared";

/**
 * Kvitansiya PDF (A5). Shrift — DejaVu Sans (Unicode, PDF'ga joylashtiriladi): oʻ, gʻ (U+02BB) va
 * tutuq belgisi ʼ (U+02BC) to'g'ri chiqadi. Hujjat "to'lov qabul qilinganini tasdiqlovchi hujjat" —
 * fiskal chek EMAS (matnda shunday yoziladi).
 */
const require = createRequire(import.meta.url);
const FONT = require.resolve("dejavu-fonts-ttf/ttf/DejaVuSans.ttf");
const FONT_BOLD = require.resolve("dejavu-fonts-ttf/ttf/DejaVuSans-Bold.ttf");
/** Logo: apps/api/assets/logo.png (web/public/logo.png nusxasi); topilmasa — logosiz */
const LOGO = [
  path.resolve(process.cwd(), "assets/logo.png"),
  path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../assets/logo.png"),
].find((p) => existsSync(p));

// O'zbek lotin: oʻ/gʻ — U+02BB, tutuq — U+02BC
const MONTHS = [
  "Yanvar",
  "Fevral",
  "Mart",
  "Aprel",
  "May",
  "Iyun",
  "Iyul",
  "Avgust",
  "Sentabr",
  "Oktabr",
  "Noyabr",
  "Dekabr",
];
const METHOD: Record<string, string> = {
  naqd: "Naqd pul",
  karta: "Karta",
  otkazma: "Bank oʻtkazmasi",
};
export const T = {
  title: "TOʻLOV KVITANSIYASI",
  subtitle: "Toʻlov qabul qilinganini tasdiqlovchi hujjat",
  notFiscal: "Ushbu hujjat fiskal chek emas.",
  snapshot: "Maʼlumotlar toʻlov qabul qilingan paytdagi holatda koʻrsatilgan.",
  number: "Kvitansiya raqami",
  date: "Toʻlov sanasi",
  student: "Oʻquvchi",
  className: "Sinf",
  month: "Oy",
  subjects: "Fanlar",
  amount: "Summa",
  method: "Toʻlov usuli",
  receivedBy: "Qabul qilgan xodim",
  issuedAt: "Hujjat berilgan sana",
  cancelled: "BEKOR QILINGAN",
  cancelledNote: (date: string, reason: string | null) =>
    `Toʻlov ${date} da bekor qilingan${reason ? `: ${reason}` : ""}. Hujjat haqiqiy emas.`,
  qr: "Haqiqiyligini tekshirish uchun QR kodni skanerlang",
  som: "soʻm",
};

const ddmmyyyy = (iso: string) => {
  const d = new Date(new Date(iso).getTime() + 5 * 3600 * 1000);
  return `${String(d.getUTCDate()).padStart(2, "0")}.${String(d.getUTCMonth() + 1).padStart(2, "0")}.${d.getUTCFullYear()}`;
};
export const monthLabel = (m: string) => {
  const [y, mm] = m.split("-");
  return `${MONTHS[Number(mm) - 1] ?? mm} ${y}`;
};
export const money = (n: number) => `${String(n).replace(/\B(?=(\d{3})+(?!\d))/g, " ")} ${T.som}`;

export async function renderReceiptPdf(r: ReceiptView): Promise<Buffer> {
  const qr = await QRCode.toBuffer(r.verifyUrl, {
    margin: 1,
    width: 240,
    errorCorrectionLevel: "M",
  });
  const doc = new PDFDocument({
    size: "A5",
    margin: 36,
    info: { Title: `${T.title} ${r.number}`, Author: r.schoolName, Subject: T.subtitle },
  });
  doc.registerFont("r", FONT);
  doc.registerFont("b", FONT_BOLD);
  const chunks: Buffer[] = [];
  doc.on("data", (c: Buffer) => chunks.push(c));
  const done = new Promise<Buffer>((ok) => doc.on("end", () => ok(Buffer.concat(chunks))));

  const W = doc.page.width;
  const left = 36;
  const width = W - 72;
  const primary = "#03265C"; // brend tokeni (tokens.css) — PDF'da CSS yo'q
  const muted = "#5B6478";

  // Sarlavha: logo + maktab nomi
  let y = 32;
  if (LOGO) doc.image(LOGO, left, y, { height: 34 });
  doc
    .font("b")
    .fontSize(15)
    .fillColor(primary)
    .text(r.schoolName, left + (LOGO ? 44 : 0), y + 8);
  y += 52;
  doc
    .moveTo(left, y)
    .lineTo(W - 36, y)
    .lineWidth(1)
    .strokeColor(primary)
    .stroke();
  y += 12;
  doc.font("b").fontSize(14).fillColor(primary).text(T.title, left, y, { width, align: "center" });
  y = doc.y + 2;
  doc.font("r").fontSize(9).fillColor(muted).text(T.subtitle, left, y, { width, align: "center" });
  y = doc.y + 12;

  if (r.status === "bekor_qilingan") {
    doc.roundedRect(left, y, width, 44, 6).fillAndStroke("#FDECEC", "#C62828");
    doc
      .font("b")
      .fontSize(13)
      .fillColor("#C62828")
      .text(T.cancelled, left, y + 6, { width, align: "center" });
    doc
      .font("r")
      .fontSize(8)
      .text(T.cancelledNote(ddmmyyyy(r.cancelledAt!), r.cancelReason), left + 8, y + 25, {
        width: width - 16,
        align: "center",
      });
    y += 54;
  }

  const rows: [string, string][] = [
    [T.number, r.number],
    [T.date, ddmmyyyy(r.paidAt)],
    [T.student, r.studentName],
    [T.className, r.className ?? "—"],
    [T.month, monthLabel(r.month)],
    [T.subjects, r.subjects],
    [T.amount, money(r.amount)],
    [T.method, METHOD[r.method] ?? r.method],
    [T.receivedBy, r.receivedBy ?? "—"],
    [T.issuedAt, ddmmyyyy(r.issuedAt)],
  ];
  const labelW = 130;
  for (const [k, v] of rows) {
    const strong = k === T.amount || k === T.number;
    doc.font("r").fontSize(9).fillColor(muted).text(k, left, y, { width: labelW });
    doc
      .font(strong ? "b" : "r")
      .fontSize(strong ? 11 : 10)
      .fillColor("#111827")
      .text(v, left + labelW, y - (strong ? 1 : 0), { width: width - labelW });
    y = Math.max(doc.y, y + 14) + 6;
    doc
      .moveTo(left, y - 3)
      .lineTo(W - 36, y - 3)
      .lineWidth(0.4)
      .strokeColor("#E5E7EB")
      .stroke();
  }

  // QR + tushuntirish
  y += 8;
  const qrSize = 92;
  doc.image(qr, W - 36 - qrSize, y, { width: qrSize });
  doc
    .font("r")
    .fontSize(8)
    .fillColor(muted)
    .text(T.qr, left, y + 8, { width: width - qrSize - 12 });
  doc.fontSize(7).text(r.verifyUrl, left, doc.y + 4, { width: width - qrSize - 12 });
  doc
    .font("b")
    .fontSize(8)
    .fillColor(muted)
    .text(T.notFiscal, left, y + qrSize - 20, { width: width - qrSize - 12 });
  doc
    .font("r")
    .fontSize(7)
    .text(T.snapshot, left, doc.y + 2, { width: width - qrSize - 12 });

  doc.end();
  return done;
}
