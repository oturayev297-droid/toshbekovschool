import type { Prisma } from "@prisma/client";
import { isDue, PAYMENT_DUE_DAY, shiftMonth, tashkentToday } from "@toshbekov/shared";
import { prisma } from "../../db";

/**
 * Maktab standarti bo'yicha qarz hisoblanadigan oxirgi oy (to'lov kuni kiritilmagan o'quvchilar uchun):
 * joriy oy muddati o'tgan bo'lsa — joriy, aks holda o'tgan oy. O'quvchi kesimida — debtByStudent.
 */
export function lastDueMonth(today = tashkentToday()) {
  const month = today.slice(0, 7);
  return Number(today.slice(8, 10)) > PAYMENT_DUE_DAY ? month : shiftMonth(month, -1);
}

/**
 * Oy rejasi (TuitionPlan): har faol, arxivlanmagan o'quvchi uchun bitta yozuv.
 * Summa = tanlangan 2 ta fan narxi yig'indisi (yaratilgan paytdagi narx — keyin narx
 * o'zgarsa, o'tgan oylar o'zgarmaydi). Mavjud reja qayta yozilmaydi (idempotent).
 * Oy oxirigacha o'qishga kirgan o'quvchilar kiritiladi.
 */
export async function ensurePlans(month: string, tx: Prisma.TransactionClient = prisma) {
  const [y, m] = month.split("-").map(Number);
  const monthEnd = new Date(Date.UTC(y, m, 1));
  const students = await tx.student.findMany({
    where: {
      status: "faol",
      archivedAt: null,
      enrolledAt: { lt: monthEnd },
      tuitionPlans: { none: { month } },
    },
    select: { id: true, subjects: { select: { subject: { select: { price: true } } } } },
  });
  if (students.length === 0) return 0;
  const { count } = await tx.tuitionPlan.createMany({
    data: students.map((s) => ({
      studentId: s.id,
      month,
      amount: s.subjects.reduce((a, x) => a + x.subject.price, 0),
    })),
    skipDuplicates: true,
  });
  return count;
}

/**
 * Har o'quvchi bo'yicha qarz: muddati o'tgan barcha oylar reja − shu oy to'lovi, manfiy emas.
 * Muddat — o'quvchining o'z to'lov kuni (buxgalter kiritadi), bo'lmasa maktab standarti.
 */
export async function debtByStudent(today = tashkentToday(), studentIds?: string[]) {
  const where = {
    month: { lte: today.slice(0, 7) },
    student: { archivedAt: null, status: "faol" as const },
    ...(studentIds ? { studentId: { in: studentIds } } : {}),
  };
  const [allPlans, paid] = await Promise.all([
    prisma.tuitionPlan.findMany({
      where,
      select: {
        studentId: true,
        month: true,
        amount: true,
        student: { select: { paymentDueDay: true } },
      },
    }),
    prisma.payment.groupBy({
      by: ["studentId", "month"],
      where,
      _sum: { amount: true },
    }),
  ]);
  const plans = allPlans.filter((p) => isDue(p.month, today, p.student.paymentDueDay));
  const paidBy = new Map(paid.map((p) => [`${p.studentId}|${p.month}`, p._sum.amount ?? 0]));
  const out = new Map<string, { debt: number; months: number; since: string }>();
  for (const p of plans) {
    const rest = p.amount - (paidBy.get(`${p.studentId}|${p.month}`) ?? 0);
    if (rest <= 0) continue;
    const cur = out.get(p.studentId) ?? { debt: 0, months: 0, since: p.month };
    cur.debt += rest;
    cur.months += 1;
    if (p.month < cur.since) cur.since = p.month;
    out.set(p.studentId, cur);
  }
  return out;
}
