import type { FastifyInstance } from "fastify";
import { type DashboardSummary, dayIndex, tashkentToday } from "@toshbekov/shared";
import { prisma } from "../../db";
import { requirePermission } from "../../lib/auth";
import { currentMonth } from "../../lib/scope";

/**
 * Direktor bosh sahifasi: haqiqiy hisoblanadigan kartalar.
 * - o'quvchilar: arxivlanmaganlar;
 * - xodimlar: o'qituvchilar + ishchi xodimlar;
 * - oylik tushum: joriy oy (Toshkent vaqti) to'lovlari yig'indisi;
 * - qarzdorlik: barcha oylar bo'yicha reja − to'lov (arxivlanmaganlar), qarzdor o'quvchilar soni.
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
      const [students, teachers, staff, revenue, plans, paid, todayRecords, todayLessons] =
        await Promise.all([
          prisma.student.count({ where: { archivedAt: null, status: "faol" } }),
          prisma.teacher.count(),
          prisma.staff.count(),
          prisma.payment.aggregate({ where: { month }, _sum: { amount: true } }),
          prisma.tuitionPlan.findMany({
            where: { student: { archivedAt: null, status: "faol" } },
            select: { studentId: true, month: true, amount: true },
          }),
          prisma.payment.groupBy({
            by: ["studentId", "month"],
            where: { student: { archivedAt: null, status: "faol" } },
            _sum: { amount: true },
          }),
          prisma.attendance.findMany({
            where: { date: todayDate },
            select: { entryId: true, status: true },
          }),
          todayDay === null ? 0 : prisma.timetableEntry.count({ where: { day: todayDay } }),
        ]);
      const present = todayRecords.filter((r) => r.status === "keldi" || r.status === "kechikdi");
      const paidMap = new Map(paid.map((p) => [`${p.studentId}|${p.month}`, p._sum.amount ?? 0]));
      const debtBy = new Map<string, number>();
      for (const p of plans) {
        const rest = p.amount - (paidMap.get(`${p.studentId}|${p.month}`) ?? 0);
        if (rest > 0) debtBy.set(p.studentId, (debtBy.get(p.studentId) ?? 0) + rest);
      }
      return {
        month,
        students,
        staff: { teachers, staff, total: teachers + staff },
        revenueMonth: revenue._sum.amount ?? 0,
        debt: { amount: [...debtBy.values()].reduce((a, b) => a + b, 0), students: debtBy.size },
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
