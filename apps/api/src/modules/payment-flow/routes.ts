import type { FastifyInstance, FastifyRequest } from "fastify";
import { Prisma } from "@prisma/client";
import {
  CLAIM_MAX_AGE_DAYS,
  ClaimListQuerySchema,
  claimDecisionText,
  DueDaySchema,
  type PaymentClaimItem,
  PaymentClaimCreateSchema,
  PaymentClaimRejectSchema,
  type PaymentDetails,
  type PaymentDetailsResponse,
  PaymentDetailsSchema,
  RECEIPT_MAX_BYTES,
  REMINDER_TIME,
  type ReceiptType,
  reminderKindFor,
  reminderText,
  shiftMonth,
  tashkentTime,
  tashkentToday,
} from "@toshbekov/shared";
import { z } from "zod";
import { prisma } from "../../db";
import { audit } from "../../lib/audit";
import { accessOf, currentUserId, requireFull } from "../../lib/auth";
import { AppError, conflict, notFound } from "../../lib/errors";
import { assertStudentAccess } from "../../lib/scope";
import { ensurePlans } from "../finance/plans";
import { ensureReceipts, receiptPageUrl } from "../receipts/service";

const DETAILS_KEY = "payment_details";
const IdParams = z.object({ id: z.string().uuid("Ariza topilmadi") });
const StudentParams = z.object({ id: z.string().uuid("O'quvchi topilmadi") });

const forbidden = () => new AppError("FORBIDDEN", "Bu amal uchun ruxsatingiz yo'q");
const addDays = (iso: string, n: number) => {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};

/** Moliyani o'qiy oladiganlar: direktor, buxgalter (to'liq) va ota-ona (o'z farzandi) */
const requireFinanceRead = async (req: FastifyRequest) => {
  if (!req.role) throw new AppError("UNAUTHORIZED", "Tizimga kirish kerak");
  if (accessOf(req, "finance") === "none") throw forbidden();
};

/**
 * Chek fayli: base64 → bayt; hajm va HAQIQIY turi (faylning o'z baytlari bo'yicha, e'lon qilingan
 * turga ishonmasdan) tekshiriladi. Mos kelmasa — 400.
 */
export function decodeReceipt(r: { mime: ReceiptType; data: string }): Buffer {
  const bad = (msg: string) =>
    new AppError("VALIDATION_ERROR", "Ma'lumotlarda xato bor", { receipt: msg });
  const clean = r.data.replace(/\s/g, "");
  if (!/^[A-Za-z0-9+/]+={0,2}$/.test(clean) || clean.length % 4 !== 0)
    throw bad("Chek fayli buzilgan — qayta tanlang");
  if ((clean.length * 3) / 4 > RECEIPT_MAX_BYTES + 3) throw bad("Chek 2 MB dan katta bo'lmasin");
  const buf = Buffer.from(clean, "base64");
  if (buf.length === 0) throw bad("Chek fayli bo'sh");
  if (buf.length > RECEIPT_MAX_BYTES) throw bad("Chek 2 MB dan katta bo'lmasin");
  const isJpeg = buf.length > 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff;
  const isPng =
    buf.length > 8 &&
    buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
  const isWebp =
    buf.length > 12 &&
    buf.subarray(0, 4).toString("ascii") === "RIFF" &&
    buf.subarray(8, 12).toString("ascii") === "WEBP";
  const ok =
    (r.mime === "image/jpeg" && isJpeg) ||
    (r.mime === "image/png" && isPng) ||
    (r.mime === "image/webp" && isWebp);
  if (!ok) throw bad("Chek faqat JPG, PNG yoki WEBP rasm bo'lishi mumkin");
  return buf;
}

const claimInclude = {
  student: { select: { fullName: true, class: { select: { grade: true, letter: true } } } },
  parent: { select: { fullName: true } },
} as const;
type ClaimRow = Prisma.PaymentClaimGetPayload<{ include: typeof claimInclude }>;

const toItem = (c: ClaimRow): PaymentClaimItem => ({
  id: c.id,
  studentId: c.studentId,
  studentName: c.student.fullName,
  className: c.student.class ? `${c.student.class.grade}-${c.student.class.letter}` : null,
  parentName: c.parent.fullName,
  month: c.month,
  amount: c.amount,
  paidOn: c.paidOn.toISOString().slice(0, 10),
  note: c.note,
  status: c.status,
  rejectReason: c.rejectReason,
  hasReceipt: !!c.receiptId,
  createdAt: c.createdAt.toISOString(),
  reviewedAt: c.reviewedAt?.toISOString() ?? null,
});

/** Ota-onaga Telegram xabari (faqat ulangan bo'lsa; sinov rejimi qoidasi yetkazishda qo'llanadi) */
async function notifyParent(
  tx: Prisma.TransactionClient,
  parent: { id: string; fullName: string; telegramChatId: string | null },
  text: string,
  refId: string,
  studentName: string,
) {
  if (!parent.telegramChatId) return;
  await tx.notificationLog.create({
    data: {
      kind: "payment",
      recipient: parent.telegramChatId,
      payload: { text, parentId: parent.id, parentName: parent.fullName, studentName },
      status: "kutilmoqda",
      sendAfter: new Date(),
      refId,
    },
  });
}

export async function paymentFlowRoutes(app: FastifyInstance) {
  const full = { preHandler: requireFull("finance") };

  // --- Maktab rekvizitlari ---

  app.get(
    "/finance/payment-details",
    { preHandler: requireFinanceRead },
    async (): Promise<PaymentDetailsResponse> => {
      const row = await prisma.schoolSetting.findUnique({ where: { key: DETAILS_KEY } });
      const parsed = PaymentDetailsSchema.safeParse(row?.value);
      return {
        details: parsed.success ? parsed.data : null,
        updatedAt: parsed.success && row ? row.updatedAt.toISOString() : null,
      };
    },
  );

  app.put("/finance/payment-details", full, async (req): Promise<PaymentDetailsResponse> => {
    const data = PaymentDetailsSchema.parse(req.body);
    const before = await prisma.schoolSetting.findUnique({ where: { key: DETAILS_KEY } });
    const prev = PaymentDetailsSchema.safeParse(before?.value);
    const changed = (Object.keys(PaymentDetailsSchema.shape) as (keyof PaymentDetails)[]).filter(
      (k) => !prev.success || (prev.data[k] ?? null) !== (data[k] ?? null),
    );
    const row = await prisma.$transaction(async (tx) => {
      const r = await tx.schoolSetting.upsert({
        where: { key: DETAILS_KEY },
        create: { key: DETAILS_KEY, value: data },
        update: { value: data },
      });
      // Auditda — qaysi maydon o'zgargani (karta raqamining faqat oxirgi 4 raqami)
      await audit(
        req,
        "payment_details.update",
        "school_setting",
        DETAILS_KEY,
        { changed, card: `•••• ${data.cardNumber.slice(-4)}` },
        tx,
      );
      return r;
    });
    return { details: data, updatedAt: row.updatedAt.toISOString() };
  });

  // --- O'quvchining to'lov kuni (buxgalter/direktor) ---

  app.put("/students/:id/payment-due-day", full, async (req) => {
    const { id } = StudentParams.parse(req.params);
    const { day } = DueDaySchema.parse(req.body);
    const s = await prisma.student.findUnique({ where: { id }, select: { paymentDueDay: true } });
    if (!s) throw notFound("O'quvchi");
    await prisma.$transaction(async (tx) => {
      await tx.student.update({ where: { id }, data: { paymentDueDay: day } });
      await audit(
        req,
        "student.payment_due_day",
        "student",
        id,
        { from: s.paymentDueDay, to: day },
        tx,
      );
    });
    return { id, dueDay: day };
  });

  // --- Ota-ona: "To'lov qildim" ---

  app.post("/payment-claims", { bodyLimit: 3.5 * 1024 * 1024 }, async (req, reply) => {
    if (req.role !== "otaona") throw forbidden();
    const data = PaymentClaimCreateSchema.parse(req.body);
    await assertStudentAccess(req, "finance", data.studentId);
    const userId = await currentUserId(req);
    const parent = userId
      ? await prisma.parent.findFirst({
          where: { userId, children: { some: { studentId: data.studentId } } },
        })
      : null;
    if (!parent) throw notFound("O'quvchi");

    const today = tashkentToday();
    const field = (k: string, msg: string) =>
      new AppError("VALIDATION_ERROR", "Ma'lumotlarda xato bor", { [k]: msg });
    if (Number.isNaN(Date.parse(`${data.paidOn}T00:00:00Z`)))
      throw field("paidOn", "To'lov sanasi noto'g'ri");
    if (data.paidOn > today) throw field("paidOn", "To'lov sanasi kelajakda bo'lmasin");
    if (data.paidOn < addDays(today, -CLAIM_MAX_AGE_DAYS))
      throw field("paidOn", `To'lov sanasi ${CLAIM_MAX_AGE_DAYS} kundan eski bo'lmasin`);
    const cur = today.slice(0, 7);
    if (data.month > shiftMonth(cur, 1) || data.month < shiftMonth(cur, -12))
      throw field("month", "Oy noto'g'ri — joriy yil ichidagi oyni tanlang");
    const receipt = data.receipt ? decodeReceipt(data.receipt) : null;

    try {
      const claim = await prisma.$transaction(async (tx) => {
        const file = receipt
          ? await tx.paymentReceipt.create({
              data: { mime: data.receipt!.mime, size: receipt.length, data: receipt },
            })
          : null;
        const c = await tx.paymentClaim.create({
          data: {
            studentId: data.studentId,
            parentId: parent.id,
            month: data.month,
            amount: data.amount,
            paidOn: new Date(`${data.paidOn}T00:00:00Z`),
            note: data.note,
            receiptId: file?.id,
          },
          include: claimInclude,
        });
        await audit(
          req,
          "payment.claim.create",
          "payment_claim",
          c.id,
          { month: c.month, amount: c.amount, receipt: !!file },
          tx,
        );
        return c;
      });
      reply.code(201);
      return toItem(claim);
    } catch (e) {
      if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002")
        throw conflict(
          "Bu oy uchun tasdiq kutayotgan ariza bor — buxgalter ko'rib chiqqach yangisini yuborishingiz mumkin",
        );
      throw e;
    }
  });

  /** Arizalar: buxgalter/direktor — status bo'yicha; ota-ona — faqat o'z farzandi (studentId majburiy) */
  app.get("/payment-claims", async (req): Promise<{ items: PaymentClaimItem[] }> => {
    if (!req.role) throw new AppError("UNAUTHORIZED", "Tizimga kirish kerak");
    const access = accessOf(req, "finance");
    if (access === "none") throw forbidden();
    const q = ClaimListQuerySchema.parse(req.query);
    if (access !== "full") {
      if (!q.studentId) throw forbidden();
      await assertStudentAccess(req, "finance", q.studentId);
      const rows = await prisma.paymentClaim.findMany({
        where: { studentId: q.studentId },
        orderBy: { createdAt: "desc" },
        take: 24,
        include: claimInclude,
      });
      return { items: rows.map(toItem) };
    }
    const rows = await prisma.paymentClaim.findMany({
      where: { status: q.status, ...(q.studentId ? { studentId: q.studentId } : {}) },
      orderBy: { createdAt: q.status === "kutilmoqda" ? "asc" : "desc" },
      take: 200,
      include: claimInclude,
    });
    return { items: rows.map(toItem) };
  });

  /** Chek rasmi: ariza egasi oilasi (o'z farzandi), direktor va buxgalter. Keshlanmaydi */
  app.get("/payment-claims/:id/receipt", async (req, reply) => {
    if (!req.role) throw new AppError("UNAUTHORIZED", "Tizimga kirish kerak");
    const access = accessOf(req, "finance");
    if (access === "none") throw forbidden();
    const { id } = IdParams.parse(req.params);
    const c = await prisma.paymentClaim.findUnique({ where: { id }, include: { receipt: true } });
    if (!c || !c.receipt) throw notFound("Chek");
    if (access !== "full") await assertStudentAccess(req, "finance", c.studentId);
    return reply
      .header("Content-Type", c.receipt.mime)
      .header("Content-Disposition", "inline")
      .header("Cache-Control", "private, no-store")
      .header("X-Content-Type-Options", "nosniff")
      .header("Content-Security-Policy", "default-src 'none'")
      .send(Buffer.from(c.receipt.data));
  });

  // --- Buxgalter/direktor: tasdiqlash yoki rad etish ---

  app.post("/payment-claims/:id/approve", full, async (req) => {
    const { id } = IdParams.parse(req.params);
    const reviewer = await currentUserId(req);
    const r = await prisma.$transaction(async (tx) => {
      // Faqat "kutilmoqda" bo'lsa — bir vaqtda ikki bosish ham ikkinchi to'lov yaratmaydi
      const locked = await tx.paymentClaim.updateMany({
        where: { id, status: "kutilmoqda" },
        data: { status: "tasdiqlandi", reviewedById: reviewer, reviewedAt: new Date() },
      });
      if (locked.count === 0) {
        const exists = await tx.paymentClaim.findUnique({ where: { id }, select: { id: true } });
        if (!exists) throw notFound("Ariza");
        throw conflict("Bu ariza allaqachon ko'rib chiqilgan");
      }
      const c = await tx.paymentClaim.findUniqueOrThrow({
        where: { id },
        include: { ...claimInclude, parent: true },
      });
      const payment = await tx.payment.create({
        data: {
          studentId: c.studentId,
          month: c.month,
          amount: c.amount,
          method: "otkazma",
          paidAt: c.paidOn,
          note: "Ota-ona arizasi bo'yicha tasdiqlandi",
          createdById: reviewer,
        },
      });
      const updated = await tx.paymentClaim.update({
        where: { id },
        data: { paymentId: payment.id },
        include: claimInclude,
      });
      await ensureReceipts([payment.id], tx);
      const receipt = await tx.issuedReceipt.findUniqueOrThrow({
        where: { paymentId: payment.id },
        select: { id: true },
      });
      await audit(
        req,
        "payment.claim.approve",
        "payment_claim",
        id,
        { paymentId: payment.id, month: c.month, amount: c.amount },
        tx,
      );
      await notifyParent(
        tx,
        c.parent,
        claimDecisionText({
          studentName: c.student.fullName,
          month: c.month,
          amount: c.amount,
          approved: true,
          // Kirish talab qilinadigan sahifa (ommaviy QR emas)
          receiptUrl: receiptPageUrl(receipt.id),
        }),
        id,
        c.student.fullName,
      );
      return updated;
    });
    return toItem(r);
  });

  app.post("/payment-claims/:id/reject", full, async (req) => {
    const { id } = IdParams.parse(req.params);
    const { reason } = PaymentClaimRejectSchema.parse(req.body);
    const reviewer = await currentUserId(req);
    const r = await prisma.$transaction(async (tx) => {
      const locked = await tx.paymentClaim.updateMany({
        where: { id, status: "kutilmoqda" },
        data: {
          status: "rad_etildi",
          rejectReason: reason,
          reviewedById: reviewer,
          reviewedAt: new Date(),
        },
      });
      if (locked.count === 0) {
        const exists = await tx.paymentClaim.findUnique({ where: { id }, select: { id: true } });
        if (!exists) throw notFound("Ariza");
        throw conflict("Bu ariza allaqachon ko'rib chiqilgan");
      }
      const c = await tx.paymentClaim.findUniqueOrThrow({
        where: { id },
        include: { ...claimInclude, parent: true },
      });
      await audit(
        req,
        "payment.claim.reject",
        "payment_claim",
        id,
        { month: c.month, amount: c.amount },
        tx,
      );
      await notifyParent(
        tx,
        c.parent,
        claimDecisionText({
          studentName: c.student.fullName,
          month: c.month,
          amount: c.amount,
          approved: false,
          reason,
        }),
        id,
        c.student.fullName,
      );
      return tx.paymentClaim.findUniqueOrThrow({ where: { id }, include: claimInclude });
    });
    return toItem(r);
  });
}

/**
 * To'lov eslatmalari (har daqiqa chaqiriladi, REMINDER_TIME dan keyin ishlaydi): qarzi bor
 * o'quvchining Telegramga ulangan ota-onasiga — muddatdan 3 kun oldin, muddat kuni, kechikkanda
 * (1 va 7 kun). Har tur bitta ota-onaga bir oyda bir marta (PaymentReminder unique). Tasdiq
 * kutayotgan arizasi bor oy uchun yuborilmaydi.
 */
export async function runPaymentReminders(now = new Date()) {
  if (tashkentTime(now) < REMINDER_TIME) return 0;
  const today = tashkentToday(now);
  const cur = today.slice(0, 7);
  await ensurePlans(cur);
  if (Number(today.slice(8, 10)) >= 25) await ensurePlans(shiftMonth(cur, 1));
  const months = [shiftMonth(cur, -1), cur, shiftMonth(cur, 1)];
  const students = await prisma.student.findMany({
    where: {
      status: "faol",
      archivedAt: null,
      parents: { some: { parent: { telegramChatId: { not: null } } } },
    },
    select: {
      id: true,
      fullName: true,
      paymentDueDay: true,
      tuitionPlans: { where: { month: { in: months } }, select: { month: true, amount: true } },
      payments: { where: { month: { in: months } }, select: { month: true, amount: true } },
      paymentClaims: { where: { status: "kutilmoqda" }, select: { month: true } },
      parents: {
        where: { parent: { telegramChatId: { not: null } } },
        select: { parent: { select: { id: true, fullName: true, telegramChatId: true } } },
      },
    },
  });
  let sent = 0;
  for (const s of students) {
    for (const plan of s.tuitionPlans) {
      const kind = reminderKindFor(today, plan.month, s.paymentDueDay);
      if (!kind) continue;
      if (s.paymentClaims.some((c) => c.month === plan.month)) continue;
      const paid = s.payments
        .filter((p) => p.month === plan.month)
        .reduce((a, p) => a + p.amount, 0);
      const debt = plan.amount - paid;
      if (debt <= 0) continue;
      const text = reminderText(kind, {
        studentName: s.fullName,
        month: plan.month,
        dueDay: s.paymentDueDay,
        debt,
      });
      for (const { parent } of s.parents) {
        try {
          await prisma.$transaction(async (tx) => {
            await tx.paymentReminder.create({
              data: { studentId: s.id, parentId: parent.id, month: plan.month, kind },
            });
            await notifyParent(
              tx,
              parent,
              text,
              `payrem:${s.id}:${plan.month}:${kind}`,
              s.fullName,
            );
          });
          sent++;
        } catch (e) {
          // Allaqachon yuborilgan (unique) — takrorlanmaydi
          if (!(e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002")) throw e;
        }
      }
    }
  }
  return sent;
}
