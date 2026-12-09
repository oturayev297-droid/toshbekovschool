import { z } from "zod";
import { MonthSchema, PAYMENT_DUE_DAY } from "./finance";

// To'lov oqimi (19-bosqich): maktab rekvizitlari, ota-onaning "To'lov qildim" arizasi, to'lov kuni,
// eslatmalar. Ota-onaning o'z karta ma'lumoti hech qayerda so'ralmaydi va saqlanmaydi.

const digits = (v: unknown) => (typeof v === "string" ? v.replace(/[\s-]/g, "") : v);
const blankToUndef = (v: unknown) => (typeof v === "string" && v.trim() === "" ? undefined : v);

/** Karta raqami tekshiruvi (Luhn) — xato kiritilgan raqamni ota-onaga ko'rsatmaslik uchun */
export function luhnValid(num: string): boolean {
  let sum = 0;
  for (let i = 0; i < num.length; i++) {
    let d = Number(num[num.length - 1 - i]);
    if (i % 2 === 1) {
      d *= 2;
      if (d > 9) d -= 9;
    }
    sum += d;
  }
  return sum % 10 === 0;
}

/** Maktab rekvizitlari (direktor va buxgalter tahrirlaydi; ota-ona ko'radi) */
export const PaymentDetailsSchema = z.object({
  cardNumber: z.preprocess(
    (v) => blankToUndef(digits(v)),
    z
      .string({ required_error: "Karta raqamini kiriting" })
      .regex(/^\d{16}$/, "Karta raqami 16 ta raqamdan iborat bo'lishi kerak")
      .refine(luhnValid, "Karta raqami noto'g'ri — tekshirib qayta kiriting"),
  ),
  cardHolder: z.preprocess(
    blankToUndef,
    z
      .string({ required_error: "Karta egasini kiriting" })
      .trim()
      .min(3, "Karta egasi kamida 3 harf")
      .max(80, "Karta egasi juda uzun"),
  ),
  bank: z.preprocess(
    blankToUndef,
    z
      .string({ required_error: "Bank nomini kiriting" })
      .trim()
      .min(2, "Bank nomini kiriting")
      .max(80, "Bank nomi juda uzun"),
  ),
  accountNumber: z.preprocess(
    (v) => blankToUndef(digits(v)),
    z
      .string()
      .regex(/^\d{20}$/, "Hisob raqami 20 ta raqamdan iborat bo'lishi kerak")
      .optional(),
  ),
  note: z.preprocess(
    blankToUndef,
    z.string().trim().max(300, "Izoh 300 belgidan oshmasin").optional(),
  ),
});
export type PaymentDetails = z.infer<typeof PaymentDetailsSchema>;
export type PaymentDetailsResponse = {
  details: PaymentDetails | null;
  updatedAt: string | null;
};

/** O'quvchining oylik to'lov kuni (buxgalter kiritadi). 28 dan katta emas — har oyda bor */
export const DueDaySchema = z.object({
  day: z
    .number({ required_error: "Kunni kiriting", invalid_type_error: "Kun raqam bo'lishi kerak" })
    .int("Kun butun son bo'lishi kerak")
    .min(1, "Kun 1 dan 28 gacha")
    .max(28, "Kun 1 dan 28 gacha (har oyda bor bo'lishi uchun)")
    .nullable(),
});

/** Oyning to'lov sanasi: "2026-12" + 5 → "2026-12-05" */
export const dueDateOf = (month: string, dueDay: number | null | undefined) =>
  `${month}-${String(dueDay ?? PAYMENT_DUE_DAY).padStart(2, "0")}`;

// --- "To'lov qildim" arizasi ---

/** Chek hajmi: 2 MB (katta rasmni brauzer yuborishdan oldin kichraytiradi) */
export const RECEIPT_MAX_BYTES = 2 * 1024 * 1024;
export const RECEIPT_TYPES = ["image/jpeg", "image/png", "image/webp"] as const;
export type ReceiptType = (typeof RECEIPT_TYPES)[number];
/** Ota-ona aytgan to'lov sanasi necha kun eski bo'lishi mumkin */
export const CLAIM_MAX_AGE_DAYS = 60;
export const CLAIM_MIN_AMOUNT = 1000;
export const CLAIM_MAX_AMOUNT = 50_000_000;

export const PaymentClaimCreateSchema = z.object({
  studentId: z.string({ required_error: "Farzandni tanlang" }).uuid("Farzandni tanlang"),
  month: MonthSchema,
  amount: z
    .number({
      required_error: "Summani kiriting",
      invalid_type_error: "Summa raqam bo'lishi kerak",
    })
    .int("Summa butun son bo'lishi kerak")
    .min(CLAIM_MIN_AMOUNT, "Summa kamida 1 000 so'm")
    .max(CLAIM_MAX_AMOUNT, "Summa 50 mln so'mdan oshmasin"),
  paidOn: z
    .string({ required_error: "To'lov sanasini kiriting" })
    .regex(/^\d{4}-\d{2}-\d{2}$/, "To'lov sanasini kiriting"),
  note: z.preprocess(
    blankToUndef,
    z.string().trim().max(200, "Izoh 200 belgidan oshmasin").optional(),
  ),
  /** Chek rasmi (ixtiyoriy): base64 (data: prefikssiz) va turi */
  receipt: z
    .object({
      mime: z.enum(RECEIPT_TYPES, {
        errorMap: () => ({ message: "Chek faqat JPG, PNG yoki WEBP rasm bo'lishi mumkin" }),
      }),
      data: z.string().min(1, "Chek fayli bo'sh"),
    })
    .optional(),
});
export type PaymentClaimCreate = z.infer<typeof PaymentClaimCreateSchema>;

export const PaymentClaimRejectSchema = z.object({
  reason: z
    .string({ required_error: "Rad etish sababini yozing" })
    .trim()
    .min(3, "Rad etish sababini yozing (kamida 3 harf)")
    .max(300, "Sabab 300 belgidan oshmasin"),
});

export const CLAIM_STATUSES = ["kutilmoqda", "tasdiqlandi", "rad_etildi", "bekor_qilindi"] as const;
export type ClaimStatus = (typeof CLAIM_STATUSES)[number];
export const ClaimListQuerySchema = z.object({
  status: z.enum(CLAIM_STATUSES).default("kutilmoqda"),
  studentId: z.string().uuid().optional(),
});

export type PaymentClaimItem = {
  id: string;
  studentId: string;
  studentName: string;
  className: string | null;
  parentName: string;
  month: string;
  amount: number;
  paidOn: string;
  note: string | null;
  status: ClaimStatus;
  rejectReason: string | null;
  hasReceipt: boolean;
  createdAt: string;
  reviewedAt: string | null;
};

// --- Eslatmalar ---

/** Eslatma turlari: muddatdan 3 kun oldin, muddat kuni, 1 kun kechikkanda, 7 kun kechikkanda */
export const REMINDER_KINDS = ["oldin3", "kuni", "kechikdi", "kechikdi7"] as const;
export type ReminderKind = (typeof REMINDER_KINDS)[number];
/** Eslatmalar yuboriladigan vaqt (Toshkent) */
export const REMINDER_TIME = "09:00";

const addDaysIso = (iso: string, n: number) => {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};

/**
 * Bugun shu oy uchun qaysi eslatma "oynasi"da turibdi (har tur o'z oynasida bir marta yuboriladi —
 * server bir kun ishlamay qolsa ham keyingi kuni yetkaziladi, lekin takrorlanmaydi):
 * oldin3 [muddat−3, muddat), kuni [muddat], kechikdi [muddat+1, muddat+7), kechikdi7 [muddat+7, muddat+30).
 */
export function reminderKindFor(
  today: string,
  month: string,
  dueDay: number | null | undefined,
): ReminderKind | null {
  const due = dueDateOf(month, dueDay);
  if (today >= addDaysIso(due, -3) && today < due) return "oldin3";
  if (today === due) return "kuni";
  if (today >= addDaysIso(due, 1) && today < addDaysIso(due, 7)) return "kechikdi";
  if (today >= addDaysIso(due, 7) && today < addDaysIso(due, 30)) return "kechikdi7";
  return null;
}

/** 2400000 → "2 400 000 so'm" (oddiy bo'shliq bilan; Telegram va testlar uchun barqaror) */
const som = (n: number) => `${String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, " ")} so'm`;
const dmy = (iso: string) => iso.split("-").reverse().join(".");

export function reminderText(
  kind: ReminderKind,
  p: { studentName: string; month: string; dueDay: number | null; debt: number },
): string {
  const due = dmy(dueDateOf(p.month, p.dueDay));
  const head = `${p.studentName}: ${p.month} oyi uchun to'lov — ${som(p.debt)}.`;
  const tail =
    "Rekvizitlar va «To'lov qildim» — ToshbekovSchool ota-ona kabinetida, «To'lov» bo'limida.";
  const body =
    kind === "oldin3"
      ? `To'lov muddati — ${due}.`
      : kind === "kuni"
        ? `Bugun to'lov muddati (${due}).`
        : kind === "kechikdi"
          ? `To'lov muddati (${due}) o'tdi. Iltimos, to'lovni amalga oshiring.`
          : `To'lov muddati (${due}) o'tganiga bir haftadan oshdi. Iltimos, to'lovni amalga oshiring yoki maktab bilan bog'laning.`;
  return `${head} ${body}\n${tail} — ToshbekovSchool`;
}

export function claimDecisionText(p: {
  studentName: string;
  month: string;
  amount: number;
  approved: boolean;
  reason?: string | null;
  /** Kvitansiya havolasi (kirish talab qilinadigan sahifa) */
  receiptUrl?: string | null;
}): string {
  return p.approved
    ? `${p.studentName}: ${p.month} oyi uchun ${som(p.amount)} to'lovingiz tasdiqlandi. Rahmat!${
        p.receiptUrl ? ` Kvitansiya: ${p.receiptUrl}` : ""
      } — ToshbekovSchool`
    : `${p.studentName}: ${p.month} oyi uchun ${som(p.amount)} to'lov arizangiz rad etildi. Sabab: ${p.reason}. Savollar bo'lsa, maktab buxgalteriga murojaat qiling. — ToshbekovSchool`;
}
