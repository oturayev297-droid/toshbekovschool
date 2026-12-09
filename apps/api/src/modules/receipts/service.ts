import { randomBytes } from "node:crypto";
import type { FastifyRequest } from "fastify";
import type { IssuedReceipt, Prisma } from "@prisma/client";
import {
  PAYMENT_METHODS,
  type PaymentMethod,
  type PublicReceipt,
  receiptNumber,
  type ReceiptView,
  SCHOOL_NAME,
} from "@toshbekov/shared";
import { prisma } from "../../db";
import { accessOf } from "../../lib/auth";
import { AppError, notFound } from "../../lib/errors";
import { assertStudentAccess } from "../../lib/scope";

type Db = Prisma.TransactionClient | typeof prisma;

/** QR tokeni: 32 bayt kriptografik tasodifiy (ketma-ket raqamdan hosil qilinmaydi) */
export const newReceiptToken = () => randomBytes(32).toString("base64url");

/**
 * Web manzili (QR va Telegram havolasi uchun). Domen o'zgarsa — faqat WEB_URL almashtiriladi:
 * bazada faqat token saqlanadi, havola har safar shu manzildan yasaladi. Eski domen ham ishlayveradi
 * (sahifa /k/<token> istalgan domenda bir xil).
 */
export function webUrl(env: NodeJS.ProcessEnv = process.env): string {
  const raw =
    env.WEB_URL?.trim() || env.WEB_ORIGIN?.split(",")[0]?.trim() || "http://localhost:3000";
  return raw.replace(/\/+$/, "");
}
export const verifyUrl = (token: string) => `${webUrl()}/k/${token}`;
export const receiptPageUrl = (id: string) => `${webUrl()}/ota-ona/kvitansiya/${id}`;

const className = (c: { grade: number; letter: string } | null) =>
  c ? `${c.grade}-${c.letter}` : null;

/**
 * To'lovlar uchun kvitansiya yaratish (bo'lmasa). Ma'lumot shu paytdagi holatda saqlanadi.
 * Bir vaqtdagi ikki so'rov — skipDuplicates (paymentId unique) bilan xavfsiz.
 */
export async function ensureReceipts(paymentIds: string[], db: Db = prisma): Promise<void> {
  if (!paymentIds.length) return;
  const missing = await db.payment.findMany({
    where: { id: { in: paymentIds }, receipt: null },
    include: {
      student: {
        include: {
          class: true,
          subjects: { include: { subject: { select: { name: true } } } },
        },
      },
    },
  });
  if (!missing.length) return;
  const authorIds = [...new Set(missing.map((p) => p.createdById).filter(Boolean))] as string[];
  const authors = authorIds.length
    ? await db.user.findMany({
        where: { id: { in: authorIds } },
        select: { id: true, fullName: true },
      })
    : [];
  await db.issuedReceipt.createMany({
    skipDuplicates: true,
    data: missing.map((p) => ({
      token: newReceiptToken(),
      paymentId: p.id,
      studentId: p.studentId,
      studentName: p.student.fullName,
      className: className(p.student.class),
      month: p.month,
      subjects:
        p.student.subjects
          .map((s) => s.subject.name)
          .sort((a, b) => a.localeCompare(b))
          .join(", ") || "—",
      amount: p.amount,
      method: p.method,
      paidAt: p.paidAt,
      receivedBy: authors.find((a) => a.id === p.createdById)?.fullName ?? null,
    })),
  });
}

/** To'lov id → kvitansiya id (yo'q bo'lsa yaratiladi) */
export async function receiptIdsFor(paymentIds: string[]): Promise<Map<string, string>> {
  await ensureReceipts(paymentIds);
  const rows = await prisma.issuedReceipt.findMany({
    where: { paymentId: { in: paymentIds } },
    select: { id: true, paymentId: true },
  });
  return new Map(rows.map((r) => [r.paymentId!, r.id]));
}

/** To'lov o'chirilganda: kvitansiya qoladi, "bekor qilingan" bo'ladi */
export async function cancelReceipt(db: Db, paymentId: string, reason: string) {
  await ensureReceipts([paymentId], db);
  await db.issuedReceipt.updateMany({
    where: { paymentId, cancelledAt: null },
    data: { cancelledAt: new Date(), cancelReason: reason },
  });
}

const method = (m: string): PaymentMethod =>
  (PAYMENT_METHODS as readonly string[]).includes(m) ? (m as PaymentMethod) : "naqd";

export function toView(r: IssuedReceipt): ReceiptView {
  return {
    id: r.id,
    number: receiptNumber(r.number),
    schoolName: SCHOOL_NAME,
    status: r.cancelledAt ? "bekor_qilingan" : "haqiqiy",
    studentName: r.studentName,
    className: r.className,
    month: r.month,
    subjects: r.subjects,
    amount: r.amount,
    method: method(r.method),
    paidAt: r.paidAt.toISOString(),
    receivedBy: r.receivedBy,
    issuedAt: r.issuedAt.toISOString(),
    cancelledAt: r.cancelledAt?.toISOString() ?? null,
    cancelReason: r.cancelReason,
    verifyUrl: verifyUrl(r.token),
  };
}

/** Ommaviy ko'rinish — faqat raqam, sana, summa, maktab, holat */
export function toPublic(r: IssuedReceipt): PublicReceipt {
  return {
    number: receiptNumber(r.number),
    date: tashkentDate(r.paidAt),
    amount: r.amount,
    schoolName: SCHOOL_NAME,
    status: r.cancelledAt ? "bekor_qilingan" : "haqiqiy",
  };
}

/** Toshkent sanasi YYYY-MM-DD */
export function tashkentDate(d: Date): string {
  return new Date(d.getTime() + 5 * 3600 * 1000).toISOString().slice(0, 10);
}

/**
 * Kvitansiyani o'qish huquqi: moliya "full" (direktor, buxgalter) — hammasi;
 * ota-ona — faqat o'z farzandiniki (boshqasi — 404, mavjudligi ham bilinmaydi); qolganlar — 403.
 */
export async function loadReceiptFor(req: FastifyRequest, id: string): Promise<IssuedReceipt> {
  if (!req.role) throw new AppError("UNAUTHORIZED", "Tizimga kirish kerak");
  const access = accessOf(req, "finance");
  if (access === "none") throw new AppError("FORBIDDEN", "Bu amal uchun ruxsatingiz yo'q");
  const r = await prisma.issuedReceipt.findUnique({ where: { id } });
  if (!r) throw notFound("Kvitansiya");
  if (access !== "full") {
    if (!r.studentId) throw notFound("Kvitansiya");
    try {
      await assertStudentAccess(req, "finance", r.studentId);
    } catch {
      throw notFound("Kvitansiya");
    }
  }
  return r;
}
