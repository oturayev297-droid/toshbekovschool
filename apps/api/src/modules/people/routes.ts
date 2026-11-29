import type { FastifyInstance, FastifyRequest } from "fastify";
import {
  MonthQuerySchema,
  type Payroll,
  type PayrollRow,
  SalaryPaySchema,
  type SalaryHistoryItem,
  type SalaryStatus,
  StaffInputSchema,
  type StaffListItem,
  StaffUpdateSchema,
  TeacherInputSchema,
  type TeacherListItem,
  TeacherUpdateSchema,
  tashkentToday,
} from "@toshbekov/shared";
import { z } from "zod";
import { prisma } from "../../db";
import { audit } from "../../lib/audit";
import { currentUserId, requireFull } from "../../lib/auth";
import { AppError, conflict, notFound } from "../../lib/errors";
import { currentMonth } from "../../lib/scope";

const IdParams = z.object({ id: z.string().uuid("Yozuv topilmadi") });

/** Oylik holati: to'langan yozuv bo'lsa — tolandi; oy o'tgan bo'lsa — kechikdi; aks holda kutilmoqda */
export function salaryStatus(paid: boolean, month: string, now = currentMonth()): SalaryStatus {
  if (paid) return "tolandi";
  return month < now ? "kechikdi" : "kutilmoqda";
}

async function assertSubject(subjectId: string | null | undefined) {
  if (subjectId && !(await prisma.subject.findUnique({ where: { id: subjectId } })))
    throw new AppError("VALIDATION_ERROR", "Ma'lumotlarda xato bor", {
      subjectId: "Fan topilmadi",
    });
}

/**
 * O'qituvchilar, xodimlar va oyliklar (6-bosqich).
 * Ro'yxat va tahrirlash — "staff" bo'limiga to'liq huquqli rollar (direktor, admin/buxgalter).
 * O'qituvchi/xodim o'z oylik tarixini /api/me/salaries orqali ko'radi.
 */
export async function peopleRoutes(app: FastifyInstance) {
  const full = { preHandler: requireFull("staff") };

  // --- O'qituvchilar ---
  app.get("/teachers", full, async (req): Promise<{ items: TeacherListItem[] }> => {
    const month = MonthQuerySchema.parse(req.query).month ?? currentMonth();
    const rows = await prisma.teacher.findMany({
      orderBy: { fullName: "asc" },
      include: {
        subject: { select: { name: true } },
        user: { select: { active: true } },
        timetable: { select: { class: { select: { grade: true, letter: true } } } },
        salaries: { where: { month, status: "tolandi" }, select: { id: true } },
      },
    });
    return {
      items: rows.map((t) => ({
        id: t.id,
        fullName: t.fullName,
        phone: t.phone,
        subjectId: t.subjectId,
        subject: t.subject?.name ?? null,
        salary: t.salary,
        account: t.user ? (t.user.active ? "faol" : "ochirilgan") : null,
        lessonsPerWeek: t.timetable.length,
        classes: [...new Set(t.timetable.map((x) => `${x.class.grade}-${x.class.letter}`))].sort(
          (a, b) => a.localeCompare(b, undefined, { numeric: true }),
        ),
        salaryStatus: salaryStatus(t.salaries.length > 0, month),
      })),
    };
  });

  app.post("/teachers", full, async (req, reply) => {
    const data = TeacherInputSchema.parse(req.body);
    await assertSubject(data.subjectId);
    const t = await prisma.$transaction(async (tx) => {
      const row = await tx.teacher.create({
        data: {
          fullName: data.fullName,
          phone: data.phone ?? null,
          subjectId: data.subjectId ?? null,
          salary: data.salary,
        },
      });
      await audit(req, "teacher.create", "teacher", row.id, { fullName: row.fullName }, tx);
      return row;
    });
    reply.code(201);
    return { id: t.id };
  });

  app.patch("/teachers/:id", full, async (req) => {
    const { id } = IdParams.parse(req.params);
    const data = TeacherUpdateSchema.parse(req.body);
    const before = await prisma.teacher.findUnique({ where: { id } });
    if (!before) throw notFound("O'qituvchi");
    await assertSubject(data.subjectId);
    await prisma.$transaction(async (tx) => {
      await tx.teacher.update({ where: { id }, data });
      // Hisobdagi ism ham bir xil bo'lsin
      if (data.fullName && before.userId)
        await tx.user.update({ where: { id: before.userId }, data: { fullName: data.fullName } });
      if (data.salary !== undefined && data.salary !== before.salary)
        await audit(
          req,
          "teacher.salary",
          "teacher",
          id,
          { fullName: before.fullName, from: before.salary, to: data.salary },
          tx,
        );
    });
    return { id };
  });

  // --- Xodimlar ---
  app.get("/staff", full, async (req): Promise<{ items: StaffListItem[] }> => {
    const month = MonthQuerySchema.parse(req.query).month ?? currentMonth();
    const rows = await prisma.staff.findMany({
      orderBy: [{ department: "asc" }, { fullName: "asc" }],
      include: { salaries: { where: { month, status: "tolandi" }, select: { id: true } } },
    });
    return {
      items: rows.map((s) => ({
        id: s.id,
        fullName: s.fullName,
        position: s.position,
        department: s.department,
        shift: s.shift,
        phone: s.phone,
        salary: s.salary,
        salaryStatus: salaryStatus(s.salaries.length > 0, month),
      })),
    };
  });

  app.post("/staff", full, async (req, reply) => {
    const data = StaffInputSchema.parse(req.body);
    const s = await prisma.$transaction(async (tx) => {
      const row = await tx.staff.create({
        data: { ...data, shift: data.shift ?? null, phone: data.phone ?? null },
      });
      await audit(req, "staff.create", "staff", row.id, { fullName: row.fullName }, tx);
      return row;
    });
    reply.code(201);
    return { id: s.id };
  });

  app.patch("/staff/:id", full, async (req) => {
    const { id } = IdParams.parse(req.params);
    const data = StaffUpdateSchema.parse(req.body);
    const before = await prisma.staff.findUnique({ where: { id } });
    if (!before) throw notFound("Xodim");
    await prisma.$transaction(async (tx) => {
      await tx.staff.update({ where: { id }, data });
      if (data.salary !== undefined && data.salary !== before.salary)
        await audit(
          req,
          "staff.salary",
          "staff",
          id,
          { fullName: before.fullName, from: before.salary, to: data.salary },
          tx,
        );
    });
    return { id };
  });

  /** Xodimni o'chirish: oylik to'langan bo'lsa — mumkin emas (tarix saqlanadi) */
  app.delete("/staff/:id", full, async (req, reply) => {
    const { id } = IdParams.parse(req.params);
    const s = await prisma.staff.findUnique({
      where: { id },
      include: { _count: { select: { salaries: true } } },
    });
    if (!s) throw notFound("Xodim");
    if (s._count.salaries > 0)
      throw conflict(`${s.fullName} uchun oylik tarixi bor — o'chirib bo'lmaydi`);
    await prisma.$transaction(async (tx) => {
      await tx.staff.delete({ where: { id } });
      await audit(req, "staff.delete", "staff", id, { fullName: s.fullName }, tx);
    });
    reply.code(204);
  });

  // --- Oyliklar ---
  app.get("/salaries", full, async (req): Promise<Payroll> => {
    const month = MonthQuerySchema.parse(req.query).month ?? currentMonth();
    const [teachers, staff] = await Promise.all([
      prisma.teacher.findMany({
        orderBy: { fullName: "asc" },
        include: {
          subject: { select: { name: true } },
          salaries: { where: { month, status: "tolandi" }, take: 1 },
        },
      }),
      prisma.staff.findMany({
        orderBy: { fullName: "asc" },
        include: { salaries: { where: { month, status: "tolandi" }, take: 1 } },
      }),
    ]);
    const rows: PayrollRow[] = [
      ...teachers.map((t) => ({ ...t, kind: "teacher" as const, role: t.subject?.name ?? "—" })),
      ...staff.map((s) => ({ ...s, kind: "staff" as const, role: s.position })),
    ].map((p) => {
      const paid = p.salaries[0];
      return {
        id: `${p.kind}:${p.id}`,
        kind: p.kind,
        personId: p.id,
        fullName: p.fullName,
        role: p.role,
        salary: p.salary,
        status: salaryStatus(!!paid, month),
        paid: paid
          ? { id: paid.id, amount: paid.amount, paidAt: (paid.paidAt ?? new Date()).toISOString() }
          : null,
      };
    });
    const fund = rows.reduce((a, r) => a + r.salary, 0);
    const paid = rows.reduce((a, r) => a + (r.paid?.amount ?? 0), 0);
    return {
      month,
      rows,
      totals: {
        fund,
        paid,
        remaining: Math.max(
          0,
          rows.reduce((a, r) => a + (r.paid ? 0 : r.salary), 0),
        ),
        people: rows.length,
        paidPeople: rows.filter((r) => r.paid).length,
      },
    };
  });

  /** Oylik to'lash: bir kishiga bir oyda bitta to'lov (qayta — 409); kelajak oy — 400 */
  app.post("/salaries", full, async (req, reply) => {
    const data = SalaryPaySchema.parse(req.body);
    if (data.month > currentMonth())
      throw new AppError("VALIDATION_ERROR", "Kelajak oy uchun oylik to'lab bo'lmaydi", {
        month: "Kelajak oy",
      });
    const person = data.teacherId
      ? await prisma.teacher.findUnique({ where: { id: data.teacherId } })
      : await prisma.staff.findUnique({ where: { id: data.staffId! } });
    if (!person) throw notFound(data.teacherId ? "O'qituvchi" : "Xodim");
    const amount = data.amount ?? person.salary;
    if (amount <= 0)
      throw new AppError(
        "VALIDATION_ERROR",
        "Oylik belgilanmagan — avval oylik summasini kiriting",
        {
          amount: "Oylik 0",
        },
      );
    const where = data.teacherId ? { teacherId: person.id } : { staffId: person.id };
    const exists = await prisma.salary.findFirst({
      where: { ...where, month: data.month, status: "tolandi" },
    });
    if (exists)
      throw conflict(`${person.fullName} uchun ${data.month} oyligi allaqachon to'langan`);
    const createdBy = await currentUserId(req);
    const s = await prisma.$transaction(async (tx) => {
      const row = await tx.salary.create({
        data: {
          ...where,
          month: data.month,
          amount,
          status: "tolandi",
          paidAt: new Date(`${tashkentToday()}T12:00:00+05:00`),
        },
      });
      await audit(
        req,
        "salary.pay",
        "salary",
        row.id,
        { fullName: person.fullName, month: data.month, amount, by: createdBy },
        tx,
      );
      return row;
    });
    reply.code(201);
    return { id: s.id };
  });

  /** Xato to'lovni bekor qilish — audit logda qoladi */
  app.delete("/salaries/:id", full, async (req, reply) => {
    const { id } = IdParams.parse(req.params);
    const s = await prisma.salary.findUnique({
      where: { id },
      include: { teacher: { select: { fullName: true } }, staff: { select: { fullName: true } } },
    });
    if (!s) throw notFound("Oylik");
    await prisma.$transaction(async (tx) => {
      await tx.salary.delete({ where: { id } });
      await audit(
        req,
        "salary.cancel",
        "salary",
        id,
        { fullName: s.teacher?.fullName ?? s.staff?.fullName, month: s.month, amount: s.amount },
        tx,
      );
    });
    reply.code(204);
  });

  const history = (where: { teacherId?: string; staffId?: string }) =>
    prisma.salary
      .findMany({ where: { ...where, status: "tolandi" }, orderBy: { month: "desc" }, take: 24 })
      .then((rows) =>
        rows.map((r): SalaryHistoryItem => ({
          id: r.id,
          month: r.month,
          amount: r.amount,
          paidAt: r.paidAt?.toISOString() ?? null,
        })),
      );

  app.get("/teachers/:id/salaries", full, async (req) => {
    const { id } = IdParams.parse(req.params);
    return { items: await history({ teacherId: id }) };
  });
  app.get("/staff/:id/salaries", full, async (req) => {
    const { id } = IdParams.parse(req.params);
    return { items: await history({ staffId: id }) };
  });

  /** O'z oylik tarixim: o'qituvchi (hisobi bog'langan) */
  app.get("/me/salaries", async (req: FastifyRequest) => {
    if (!req.role) throw new AppError("UNAUTHORIZED", "Tizimga kirish kerak");
    const userId = await currentUserId(req);
    const teacher = userId ? await prisma.teacher.findUnique({ where: { userId } }) : null;
    if (!teacher) return { salary: null, items: [] as SalaryHistoryItem[] };
    return { salary: teacher.salary, items: await history({ teacherId: teacher.id }) };
  });
}
