import { z } from "zod";
import { MonthSchema, type PaymentMethod } from "./finance";

/** Maktab nomi — kvitansiya, eksport va QR sahifasida */
export const SCHOOL_NAME = "ToshbekovSchool";

/** Kvitansiya raqami: KV-000123 (DB ketma-ketligidan) */
export const receiptNumber = (n: number) => `KV-${String(n).padStart(6, "0")}`;

/** QR tokeni: 32 bayt tasodifiy, base64url (43 belgi) */
export const RECEIPT_TOKEN_RE = /^[A-Za-z0-9_-]{43}$/;

/** Kvitansiya holati: haqiqiy yoki bekor qilingan (to'lov o'chirilgan) */
export type ReceiptStatus = "haqiqiy" | "bekor_qilingan";

/** Kirgan foydalanuvchi (direktor/buxgalter yoki o'z farzandining ota-onasi) uchun to'liq ko'rinish */
export type ReceiptView = {
  id: string;
  number: string;
  schoolName: string;
  status: ReceiptStatus;
  studentName: string;
  className: string | null;
  month: string;
  subjects: string;
  amount: number;
  method: PaymentMethod;
  paidAt: string;
  receivedBy: string | null;
  issuedAt: string;
  cancelledAt: string | null;
  cancelReason: string | null;
  /** QR havolasi (ommaviy tekshirish sahifasi) */
  verifyUrl: string;
};

/** Ommaviy QR sahifasi: shaxsiy ma'lumot (ism, telefon, sinf) YO'Q */
export type PublicReceipt = {
  number: string;
  date: string;
  amount: number;
  schoolName: string;
  status: ReceiptStatus;
};

/** Moliya eksporti */
export const EXPORT_KINDS = ["tushum", "qarzdorlar"] as const;
export const EXPORT_FORMATS = ["csv", "xlsx"] as const;
export const FinanceExportQuerySchema = z.object({
  month: MonthSchema,
  kind: z.enum(EXPORT_KINDS, { errorMap: () => ({ message: "Eksport turi noto'g'ri" }) }),
  format: z.enum(EXPORT_FORMATS, { errorMap: () => ({ message: "Fayl turi noto'g'ri" }) }),
});
export type FinanceExportKind = (typeof EXPORT_KINDS)[number];
export type FinanceExportFormat = (typeof EXPORT_FORMATS)[number];

/**
 * Formula injection himoyasi (CSV/Excel): =, +, -, @ (shuningdek tab va CR) bilan boshlangan matnga
 * boshiga ' qo'shiladi — Excel uni formula sifatida bajarmaydi.
 */
export function safeCell(v: string): string {
  return /^[=+\-@\t\r]/.test(v) ? `'${v}` : v;
}
