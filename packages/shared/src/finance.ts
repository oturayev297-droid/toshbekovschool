import { z } from "zod";

/** Oy: "2026-11" */
export const MonthSchema = z
  .string({ required_error: "Oy tanlanmagan" })
  .regex(/^\d{4}-(0[1-9]|1[0-2])$/, "Oy YYYY-MM formatida bo'lishi kerak");

/** To'lov usullari */
export const PAYMENT_METHODS = ["naqd", "karta", "otkazma"] as const;
export const PaymentMethodSchema = z.enum(PAYMENT_METHODS, {
  errorMap: () => ({ message: "To'lov usuli noto'g'ri" }),
});
export type PaymentMethod = z.infer<typeof PaymentMethodSchema>;

/** Oylik to'lov muddati — har oyning shu sanasi (shundan keyin to'lanmagan oy "qarz") */
export const PAYMENT_DUE_DAY = 5;

/** Bir to'lov uchun yuqori chegara (xato kiritishdan himoya): 100 mln so'm */
export const MAX_PAYMENT = 100_000_000;

export const PaymentInputSchema = z.object({
  studentId: z.string({ required_error: "O'quvchi tanlanmagan" }).uuid("O'quvchi tanlanmagan"),
  month: MonthSchema,
  amount: z.coerce
    .number({ invalid_type_error: "Summa raqam bo'lishi kerak" })
    .int("Summa butun son bo'lishi kerak")
    .min(1000, "Summa kamida 1 000 so'm")
    .max(MAX_PAYMENT, "Summa juda katta"),
  method: PaymentMethodSchema,
  /** To'lov sanasi (YYYY-MM-DD); berilmasa — bugun */
  paidAt: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "Sana noto'g'ri")
    .optional(),
  note: z.string().trim().max(200, "Izoh juda uzun").optional(),
});
export type PaymentInput = z.infer<typeof PaymentInputSchema>;

export const PaymentListQuerySchema = z.object({
  month: MonthSchema.optional(),
  studentId: z.string().uuid().optional(),
  q: z.string().trim().max(100).optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
});

export const MonthQuerySchema = z.object({ month: MonthSchema.optional() });

/** Oy holati: to'langan / qisman / qarz (muddat o'tgan) / kutilmoqda (muddat kelmagan) */
export const MONTH_STATUSES = ["tolangan", "qisman", "qarz", "kutilmoqda"] as const;
export type MonthStatus = (typeof MONTH_STATUSES)[number];

export type PaymentItem = {
  id: string;
  studentId: string;
  studentName: string;
  className: string | null;
  month: string;
  amount: number;
  method: PaymentMethod;
  paidAt: string;
  note: string | null;
  createdBy: string | null;
  /** Kvitansiya (23-bosqich) */
  receiptId: string | null;
};

export type FinanceSummary = {
  month: string;
  /** Shu oy rejasi (barcha faol o'quvchilar) */
  expected: number;
  /** Shu oy uchun tushgan to'lovlar */
  collected: number;
  /** Shu oy qoldig'i (reja − to'lov, manfiy emas) */
  remaining: number;
  /** Shu oy to'langan oyliklar (chiqim) va sof natija (tushum − chiqim) */
  expenses: number;
  profit: number;
  /** Barcha oylar bo'yicha umumiy qarz */
  debt: number;
  debtors: number;
  students: number;
  /** Oxirgi 6 oy: reja va tushum */
  byMonth: { month: string; expected: number; collected: number; expenses: number }[];
  /** Usul bo'yicha tushum (shu oy) */
  byMethod: { method: PaymentMethod; amount: number }[];
};

export type DebtorItem = {
  id: string;
  fullName: string;
  className: string | null;
  parentPhone: string | null;
  monthlyFee: number;
  debt: number;
  /** Qarzi bor oylar soni */
  months: number;
  /** Eng eski qarzli oy */
  since: string;
};

/** Oylik to'lovlar jadvali: o'quvchi × oxirgi N oy */
export type ScheduleRow = {
  id: string;
  fullName: string;
  className: string | null;
  monthlyFee: number;
  cells: { month: string; planned: number; paid: number; status: MonthStatus }[];
};
export type PaymentSchedule = { months: string[]; rows: ScheduleRow[] };

/**
 * Oy holati: reja va to'lov, muddat bo'yicha. Muddat — o'quvchining to'lov kuni (buxgalter kiritadi),
 * berilmasa maktab standarti PAYMENT_DUE_DAY.
 */
export function monthStatus(
  planned: number,
  paid: number,
  month: string,
  today: string,
  dueDay?: number | null,
): MonthStatus {
  if (paid >= planned) return "tolangan";
  if (paid > 0) return "qisman";
  const due = `${month}-${String(dueDay ?? PAYMENT_DUE_DAY).padStart(2, "0")}`;
  return today > due ? "qarz" : "kutilmoqda";
}

/** Muddati o'tgan oymi (shu o'quvchining to'lov kuni bo'yicha) — qarz hisobiga kiradimi */
export function isDue(month: string, today: string, dueDay?: number | null): boolean {
  return today > `${month}-${String(dueDay ?? PAYMENT_DUE_DAY).padStart(2, "0")}`;
}

/** "2026-11" dan n oy oldin/keyin */
export function shiftMonth(month: string, n: number): string {
  const [y, m] = month.split("-").map(Number);
  const d = new Date(Date.UTC(y, m - 1 + n, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
}

/** Oxirgi n oy (eskidan yangiga), oxirgisi — month */
export function lastMonths(month: string, n: number): string[] {
  return Array.from({ length: n }, (_, i) => shiftMonth(month, i - n + 1));
}
