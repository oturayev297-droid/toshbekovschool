import type { FastifyInstance } from "fastify";
import { type DashboardSummary, dayIndex, tashkentToday } from "@toshbekov/shared";
import { prisma } from "../../db";
import { requirePermission } from "../../lib/auth";
import { currentMonth } from "../../lib/scope";
import { debtByStudent, ensurePlans, lastDueMonth } from "../finance/plans";

/**
 * Direktor bosh sahifasi: haqiqiy hisoblanadigan kartalar.
 * - o'quvchilar: arxivlanmaganlar;
 * - xodimlar: o'qituvchilar + ishchi xodimlar;
 * - oylik tushum: joriy oy (Toshkent vaqti) to'lovlari yig'indisi;
 * - qarzdorlik: muddati o'tgan oylar bo'yicha reja − to'lov (faol, arxivlanmaganlar) — moliya bilan bir xil.
 */
export async function dashboardRoutes(app: FastifyInstance) {
  app.get(
    "/summary",
    { preHandler: requirePermission("dashboard", "read") },
    async (): Promise<DashboardSummary> => {
      const month = currentMonth();
      const today = tashkentToday();
      const todayDay = dayIndex(today);
      const todayDate = new Date(`${today}T00:00:00Z`);
      await ensurePlans(month);
      const [students, teachers, staff, revenue, debts, todayRecords, todayLessons] =
        await Promise.all([
          prisma.student.count({ where: { archivedAt: null, status: "faol" } }),
          prisma.teacher.count(),
          prisma.staff.count(),
          prisma.payment.aggregate({ where: { month }, _sum: { amount: true } }),
          debtByStudent(lastDueMonth()),
          prisma.attendance.findMany({
            where: { date: todayDate },
            select: { entryId: true, status: true },
          }),
          todayDay === null ? 0 : prisma.timetableEntry.count({ where: { day: todayDay } }),
        ]);
      const present = todayRecords.filter((r) => r.status === "keldi" || r.status === "kechikdi");
      return {
        month,
        students,
        staff: { teachers, staff, total: teachers + staff },
        revenueMonth: revenue._sum.amount ?? 0,
        debt: {
          amount: [...debts.values()].reduce((a, d) => a + d.debt, 0),
          students: debts.size,
        },
        // Bugungi davomat: (keldi + kechikdi) / belgilangan yozuvlar
        attendanceToday: {
          percent: todayRecords.length
            ? Math.round((present.length / todayRecords.length) * 1000) / 10
            : null,
          records: todayRecords.length,
          lessonsMarked: new Set(todayRecords.map((r) => r.entryId)).size,
          lessons: todayLessons,
        },
      };
    },
  );
}
