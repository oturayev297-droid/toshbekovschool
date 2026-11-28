import type { FastifyInstance } from "fastify";
import type { DashboardSummary } from "@toshbekov/shared";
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
      const [students, teachers, staff, revenue, plans, paid] = await Promise.all([
        prisma.student.count({ where: { archivedAt: null } }),
        prisma.teacher.count(),
        prisma.staff.count(),
        prisma.payment.aggregate({ where: { month }, _sum: { amount: true } }),
        prisma.tuitionPlan.findMany({
          where: { student: { archivedAt: null } },
          select: { studentId: true, month: true, amount: true },
        }),
        prisma.payment.groupBy({
          by: ["studentId", "month"],
          where: { student: { archivedAt: null } },
          _sum: { amount: true },
        }),
      ]);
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
      };
    },
  );
}
