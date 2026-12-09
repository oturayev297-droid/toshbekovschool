import type { FastifyInstance } from "fastify";
import type { Prisma } from "@prisma/client";
import {
  type DebtorItem,
  FinanceExportQuerySchema,
  receiptNumber,
  type FinanceSummary,
  lastMonths,
  MonthQuerySchema,
  monthStatus,
  type Paged,
  PAYMENT_METHODS,
  PaymentInputSchema,
  type PaymentItem,
  PaymentListQuerySchema,
  type PaymentMethod,
  type PaymentSchedule,
  shiftMonth,
  tashkentToday,
} from "@toshbekov/shared";
import { z } from "zod";
import { prisma } from "../../db";
import { audit } from "../../lib/audit";
import { currentUserId, requireFull } from "../../lib/auth";
import { AppError, notFound } from "../../lib/errors";
import { currentMonth } from "../../lib/scope";
import { debtByStudent, ensurePlans } from "./plans";
import { cancelReceipt, ensureReceipts, receiptIdsFor, tashkentDate } from "../receipts/service";
import { type Cell, toCsv, toXlsx } from "./export";

const METHOD_LABEL: Record<string, string> = {
  naqd: "Naqd",
  karta: "Karta",
  otkazma: "O'tkazma",
};

const IdParams = z.object({ id: z.string().uuid("To'lov topilmadi") });

const className = (c: { grade: number; letter: string } | null) =>
  c ? `${c.grade}-${c.letter}` : null;

/**
 * Moliya (5-bosqich): oy rejasi, to'lov kiritish, qarzdorlik.
 * Butun maktab ma'lumoti — faqat moliya bo'limiga to'liq huquqli rollar (direktor, admin/buxgalter).
 * Ota-ona o'z farzandining moliyasini /api/students/:id/finance orqali ko'radi.
 */
export async function financeRoutes(app: FastifyInstance) {
  const full = { preHandler: requireFull("finance") };

  app.get("/summary", full, async (req): Promise<FinanceSummary> => {
    const month = MonthQuerySchema.parse(req.query).month ?? currentMonth();
    await ensurePlans(currentMonth());
    const months = lastMonths(month, 6);
    const [plans, paid, methods, students, debts, salaries] = await Promise.all([
      prisma.tuitionPlan.groupBy({
        by: ["month"],
        where: { month: { in: months } },
        _sum: { amount: true },
      }),
      prisma.payment.groupBy({
        by: ["month"],
        where: { month: { in: months } },
        _sum: { amount: true },
      }),
      prisma.payment.groupBy({
        by: ["method"],
        where: { month },
        _sum: { amount: true },
      }),
      prisma.student.count({ where: { status: "faol", archivedAt: null } }),
      debtByStudent(),
      prisma.salary.groupBy({
        by: ["month"],
        where: { month: { in: months }, status: "tolandi" },
        _sum: { amount: true },
      }),
    ]);
    const sum = (rows: { month: string; _sum: { amount: number | null } }[], m: string) =>
      rows.find((r) => r.month === m)?._sum.amount ?? 0;
    const expected = sum(plans, month);
    const collected = sum(paid, month);
    const expenses = sum(salaries, month);
    return {
      month,
      expected,
      collected,
      remaining: Math.max(0, expected - collected),
      expenses,
      profit: collected - expenses,
      debt: [...debts.values()].reduce((a, d) => a + d.debt, 0),
      debtors: debts.size,
      students,
      byMonth: months.map((m) => ({
        month: m,
        expected: sum(plans, m),
        collected: sum(paid, m),
        expenses: sum(salaries, m),
      })),
      byMethod: PAYMENT_METHODS.map((method) => ({
        method,
        amount: methods.find((x) => x.method === method)?._sum.amount ?? 0,
      })),
    };
  });

  app.get("/debtors", full, async (): Promise<{ items: DebtorItem[]; total: number }> => {
    await ensurePlans(currentMonth());
    const debts = await debtByStudent();
    const rows = await prisma.student.findMany({
      where: { id: { in: [...debts.keys()] } },
      include: {
        class: true,
        subjects: { include: { subject: { select: { price: true } } } },
        parents: { include: { parent: { select: { phone: true } } }, take: 1 },
      },
    });
    const items = rows
      .map((s) => {
        const d = debts.get(s.id)!;
        return {
          id: s.id,
          fullName: s.fullName,
          className: className(s.class),
          parentPhone: s.parents[0]?.parent.phone ?? null,
          monthlyFee: s.subjects.reduce((a, x) => a + x.subject.price, 0),
          debt: d.debt,
          months: d.months,
          since: d.since,
        };
      })
      .sort((a, b) => b.debt - a.debt || a.fullName.localeCompare(b.fullName));
    return { items, total: items.reduce((a, d) => a + d.debt, 0) };
  });

  /** Oylik to'lovlar jadvali: faol o'quvchilar × oxirgi 4 oy */
  app.get("/schedule", full, async (req): Promise<PaymentSchedule> => {
    const month = MonthQuerySchema.parse(req.query).month ?? currentMonth();
    await ensurePlans(currentMonth());
    const months = lastMonths(month, 4);
    const today = tashkentToday();
    const rows = await prisma.student.findMany({
      where: { status: "faol", archivedAt: null },
      orderBy: { fullName: "asc" },
      include: {
        class: true,
        subjects: { include: { subject: { select: { price: true } } } },
        tuitionPlans: { where: { month: { in: months } } },
        payments: { where: { month: { in: months } }, select: { month: true, amount: true } },
      },
    });
    return {
      months,
      rows: rows.map((s) => ({
        id: s.id,
        fullName: s.fullName,
        className: className(s.class),
        monthlyFee: s.subjects.reduce((a, x) => a + x.subject.price, 0),
        cells: months.map((m) => {
          const planned = s.tuitionPlans.find((p) => p.month === m)?.amount ?? 0;
          const paid = s.payments.filter((p) => p.month === m).reduce((a, p) => a + p.amount, 0);
          return {
            month: m,
            planned,
            paid,
            status:
              planned === 0 && paid === 0
                ? "kutilmoqda"
                : monthStatus(planned, paid, m, today, s.paymentDueDay),
          };
        }),
      })),
    };
  });

  app.get("/payments", full, async (req): Promise<Paged<PaymentItem>> => {
    const q = PaymentListQuerySchema.parse(req.query);
    const where: Prisma.PaymentWhereInput = {
      ...(q.month ? { month: q.month } : {}),
      ...(q.studentId ? { studentId: q.studentId } : {}),
      ...(q.q ? { student: { fullName: { contains: q.q, mode: "insensitive" } } } : {}),
    };
    const [total, rows] = await Promise.all([
      prisma.payment.count({ where }),
      prisma.payment.findMany({
        where,
        orderBy: [{ paidAt: "desc" }, { createdAt: "desc" }],
        skip: (q.page - 1) * q.pageSize,
        take: q.pageSize,
        include: { student: { select: { fullName: true, class: true } } },
      }),
    ]);
    const receipts = await receiptIdsFor(rows.map((r) => r.id));
    const authorIds = [...new Set(rows.map((r) => r.createdById).filter(Boolean))] as string[];
    const authors = authorIds.length
      ? await prisma.user.findMany({
          where: { id: { in: authorIds } },
          select: { id: true, fullName: true },
        })
      : [];
    return {
      items: rows.map((p) => ({
        id: p.id,
        studentId: p.studentId,
        studentName: p.student.fullName,
        className: className(p.student.class),
        month: p.month,
        amount: p.amount,
        method: (PAYMENT_METHODS as readonly string[]).includes(p.method)
          ? (p.method as PaymentMethod)
          : "naqd",
        paidAt: p.paidAt.toISOString(),
        note: p.note,
        createdBy: authors.find((a) => a.id === p.createdById)?.fullName ?? null,
        receiptId: receipts.get(p.id) ?? null,
      })),
      total,
      page: q.page,
      pageSize: q.pageSize,
    };
  });

  /** To'lov kiritish: faqat faol o'quvchiga; kelajak sana va 12 oydan uzoq oy — xato */
  app.post("/payments", full, async (req, reply) => {
    const data = PaymentInputSchema.parse(req.body);
    const student = await prisma.student.findUnique({
      where: { id: data.studentId },
      select: { id: true, fullName: true, status: true, archivedAt: true },
    });
    if (!student) throw notFound("O'quvchi");
    if (student.status !== "faol" || student.archivedAt)
      throw new AppError("VALIDATION_ERROR", "To'lov faqat faol o'quvchi uchun kiritiladi");
    const today = tashkentToday();
    const paidAt = data.paidAt ?? today;
    if (paidAt > today)
      throw new AppError("VALIDATION_ERROR", "To'lov sanasi kelajakda bo'lishi mumkin emas", {
        paidAt: "Kelajak sana",
      });
    const now = currentMonth();
    if (data.month > shiftMonth(now, 12) || data.month < shiftMonth(now, -24))
      throw new AppError("VALIDATION_ERROR", "Oy juda uzoq", { month: "Oy noto'g'ri" });

    const createdById = await currentUserId(req);
    const payment = await prisma.$transaction(async (tx) => {
      // To'lov qilingan oy uchun reja bo'lmasa — yaratiladi (oldindan to'lov)
      await ensurePlans(data.month, tx);
      const p = await tx.payment.create({
        data: {
          studentId: student.id,
          month: data.month,
          amount: data.amount,
          method: data.method,
          paidAt: new Date(`${paidAt}T12:00:00+05:00`),
          note: data.note || null,
          createdById,
        },
      });
      await audit(
        req,
        "payment.create",
        "payment",
        p.id,
        { student: student.fullName, month: data.month, amount: data.amount, method: data.method },
        tx,
      );
      // Kvitansiya (ketma-ket raqam + QR tokeni) to'lov bilan bitta tranzaksiyada
      await ensureReceipts([p.id], tx);
      return p;
    });
    reply.code(201);
    return { id: payment.id };
  });

  /** Xato kiritilgan to'lovni o'chirish (tuzatish) — audit logda qoladi */
  app.delete("/payments/:id", full, async (req, reply) => {
    const { id } = IdParams.parse(req.params);
    const p = await prisma.payment.findUnique({
      where: { id },
      include: { student: { select: { fullName: true } } },
    });
    if (!p) throw notFound("To'lov");
    await prisma.$transaction(async (tx) => {
      // Ota-ona arizasidan yozilgan to'lov: ariza "bekor qilindi" bo'ladi (audit bilan) —
      // aks holda ariza "tasdiqlandi" bo'lib qolardi, lekin to'lov yo'q bo'lardi
      const claim = await tx.paymentClaim.findUnique({ where: { paymentId: id } });
      if (claim) {
        await tx.paymentClaim.update({
          where: { id: claim.id },
          data: {
            status: "bekor_qilindi",
            rejectReason: "To'lov buxgalteriyada o'chirildi",
            reviewedById: await currentUserId(req),
            reviewedAt: new Date(),
          },
        });
        await audit(
          req,
          "payment.claim.cancel",
          "payment_claim",
          claim.id,
          { paymentId: id, month: claim.month, amount: claim.amount },
          tx,
        );
      }
      // Kvitansiya o'chirilmaydi — "bekor qilingan" bo'lib qoladi (QR tekshiruvi ham shuni ko'rsatadi)
      await cancelReceipt(tx, id, "to'lov yozuvi moliya bo'limida o'chirildi");
      await tx.payment.delete({ where: { id } });
      await audit(
        req,
        "payment.delete",
        "payment",
        id,
        { student: p.student.fullName, month: p.month, amount: p.amount, method: p.method },
        tx,
      );
    });
    reply.code(204);
  });

  /**
   * Eksport (23-bosqich): oy bo'yicha tushum yoki qarzdorlar — CSV (UTF-8 BOM) yoki Excel.
   * Faqat moliya "full" (direktor, buxgalter); audit jurnaliga kim/nima/qachon (qiymatlarsiz).
   */
  app.get("/export", full, async (req, reply) => {
    const q = FinanceExportQuerySchema.parse(req.query);
    let header: string[];
    let rows: Cell[][];
    if (q.kind === "tushum") {
      const payments = await prisma.payment.findMany({
        where: { month: q.month },
        orderBy: [{ paidAt: "asc" }, { createdAt: "asc" }],
        include: { student: { select: { fullName: true, class: true } }, receipt: true },
      });
      await ensureReceipts(payments.filter((p) => !p.receipt).map((p) => p.id));
      const receipts = await prisma.issuedReceipt.findMany({
        where: { paymentId: { in: payments.map((p) => p.id) } },
        select: { paymentId: true, number: true, receivedBy: true },
      });
      header = [
        "№",
        "To'lov sanasi",
        "O'quvchi",
        "Sinf",
        "Oy",
        "Summa (so'm)",
        "To'lov usuli",
        "Kvitansiya",
        "Qabul qilgan",
        "Izoh",
      ];
      rows = payments.map((p, i) => {
        const r = receipts.find((x) => x.paymentId === p.id);
        return [
          i + 1,
          tashkentDate(p.paidAt),
          p.student.fullName,
          className(p.student.class),
          p.month,
          p.amount,
          METHOD_LABEL[p.method] ?? p.method,
          r ? receiptNumber(r.number) : null,
          r?.receivedBy ?? null,
          p.note,
        ];
      });
      rows.push([null, null, "Jami", null, null, payments.reduce((a, p) => a + p.amount, 0)]);
    } else {
      await ensurePlans(currentMonth());
      const [plans, debts] = await Promise.all([
        prisma.tuitionPlan.findMany({
          where: { month: q.month, student: { status: "faol", archivedAt: null } },
          include: {
            student: {
              include: {
                class: true,
                payments: { where: { month: q.month }, select: { amount: true } },
                parents: { include: { parent: { select: { phone: true } } }, take: 1 },
              },
            },
          },
        }),
        debtByStudent(),
      ]);
      header = [
        "O'quvchi",
        "Sinf",
        "Ota-ona telefoni",
        "Reja (so'm)",
        "To'langan (so'm)",
        "Oy qoldig'i (so'm)",
        "Umumiy qarz (so'm)",
      ];
      rows = plans
        .map((p) => {
          const paid = p.student.payments.reduce((a, x) => a + x.amount, 0);
          return { p, paid, rest: p.amount - paid };
        })
        .filter((x) => x.rest > 0)
        .sort((a, b) => b.rest - a.rest || a.p.student.fullName.localeCompare(b.p.student.fullName))
        .map(({ p, paid, rest }) => [
          p.student.fullName,
          className(p.student.class),
          p.student.parents[0]?.parent.phone ?? null,
          p.amount,
          paid,
          rest,
          debts.get(p.studentId)?.debt ?? 0,
        ]);
    }
    const name = `${q.kind}-${q.month}.${q.format}`;
    const file =
      q.format === "csv"
        ? toCsv(header, rows)
        : await toXlsx(q.kind === "tushum" ? "Tushum" : "Qarzdorlar", header, rows);
    await audit(req, "finance.export", "finance", `${q.kind}:${q.month}`, {
      kind: q.kind,
      format: q.format,
      month: q.month,
      rows: q.kind === "tushum" ? rows.length - 1 : rows.length,
    });
    return reply
      .header(
        "Content-Type",
        q.format === "csv"
          ? "text/csv; charset=utf-8"
          : "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      )
      .header("Content-Disposition", `attachment; filename="${name}"`)
      .header("Cache-Control", "private, no-store")
      .send(file);
  });

  /** Oy rejasini qo'lda yaratish (masalan, keyingi oy uchun oldindan) */
  app.post("/plans", full, async (req) => {
    const month = MonthQuerySchema.parse(req.body ?? {}).month ?? currentMonth();
    const created = await ensurePlans(month);
    return { month, created };
  });
}
