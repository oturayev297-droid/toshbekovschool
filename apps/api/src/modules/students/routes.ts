import type { FastifyInstance } from "fastify";
import { Prisma } from "@prisma/client";
import {
  AddSubjectSchema,
  LinkParentSchema,
  MAX_PARENTS,
  MAX_SUBJECTS,
  type Paged,
  type PaymentStatus,
  type StudentDetail,
  type StudentDorm,
  type StudentFinance,
  StudentInputSchema,
  type StudentListItem,
  type StudentLookups,
  StudentListQuerySchema,
  type StudentTests,
  StudentUpdateSchema,
} from "@toshbekov/shared";
import { z } from "zod";
import { prisma } from "../../db";
import { requireFull } from "../../lib/auth";
import { AppError, conflict, notFound } from "../../lib/errors";
import { assertStudentAccess, currentMonth, studentScope } from "../../lib/scope";

const IdParams = z.object({ id: z.string().uuid("O'quvchi topilmadi") });
const SubjectParams = IdParams.extend({ subjectId: z.string().uuid("Fan topilmadi") });
const ParentParams = IdParams.extend({ parentId: z.string().uuid("Ota-ona topilmadi") });

const tooManySubjects = () =>
  conflict(`Bitta o'quvchiga ko'pi bilan ${MAX_SUBJECTS} ta fan tanlanadi`);
const tooManyParents = () =>
  conflict(`Bitta o'quvchiga ko'pi bilan ${MAX_PARENTS} ta ota-ona bog'lanadi`);

/** Ro'yxat va profil uchun bitta include (joriy oy rejasi va to'lovlari bilan) */
const listInclude = (month: string) =>
  ({
    class: { select: { grade: true, letter: true } },
    dormRoom: { select: { number: true } },
    subjects: { orderBy: { slot: "asc" }, include: { subject: true } },
    _count: { select: { parents: true } },
    tuitionPlans: { where: { month }, select: { amount: true } },
    payments: { where: { month }, select: { amount: true } },
  }) satisfies Prisma.StudentInclude;

type ListRow = Prisma.StudentGetPayload<{ include: ReturnType<typeof listInclude> }>;

export function paymentStatus(planned: number | null, paid: number): PaymentStatus | null {
  if (planned === null) return null;
  if (paid >= planned) return "tolangan";
  return paid > 0 ? "qisman" : "qarz";
}

function toListItem(s: ListRow): StudentListItem {
  const subjects = s.subjects.map((x) => ({
    id: x.subject.id,
    name: x.subject.name,
    price: x.subject.price,
  }));
  const planned = s.tuitionPlans[0]?.amount ?? null;
  const paid = s.payments.reduce((a, p) => a + p.amount, 0);
  return {
    id: s.id,
    fullName: s.fullName,
    gender: s.gender,
    classId: s.classId,
    className: s.class ? `${s.class.grade}-${s.class.letter}` : null,
    subjects,
    monthlyFee: subjects.reduce((a, x) => a + x.price, 0),
    payment: paymentStatus(planned, paid),
    parentsCount: s._count.parents,
    dormRoom: s.dormRoom?.number ?? null,
    archived: s.archivedAt !== null,
  };
}

/** Bog'langan yozuvlar mavjudligi va qoidalari (fanlar soni, xona jinsi va sig'imi) */
async function checkRefs(
  data: { classId?: string | null; dormRoomId?: string | null; subjectIds?: string[] },
  gender: "qiz" | "ogil",
  studentId?: string,
) {
  if (data.subjectIds) {
    if (data.subjectIds.length > MAX_SUBJECTS) throw tooManySubjects();
    const found = await prisma.subject.findMany({
      where: { id: { in: data.subjectIds } },
      select: { id: true, name: true, active: true },
    });
    if (found.length !== data.subjectIds.length)
      throw new AppError("VALIDATION_ERROR", "Ma'lumotlarda xato bor", {
        subjectIds: "Fan topilmadi",
      });
    const inactive = found.find((f) => !f.active);
    if (inactive)
      throw conflict(`«${inactive.name}» fani nofaol — avval Sozlamalarda faollashtiring`);
  }
  if (data.classId) {
    const c = await prisma.schoolClass.findUnique({ where: { id: data.classId } });
    if (!c)
      throw new AppError("VALIDATION_ERROR", "Ma'lumotlarda xato bor", {
        classId: "Sinf topilmadi",
      });
  }
  if (data.dormRoomId) {
    const room = await prisma.dormRoom.findUnique({
      where: { id: data.dormRoomId },
      include: { students: { where: { archivedAt: null }, select: { id: true } } },
    });
    if (!room)
      throw new AppError("VALIDATION_ERROR", "Ma'lumotlarda xato bor", {
        dormRoomId: "Xona topilmadi",
      });
    if (room.group !== gender)
      throw conflict(
        `${room.number}-xona ${room.group === "qiz" ? "qizlar" : "o'g'il bolalar"} uchun`,
      );
    const others = room.students.filter((s) => s.id !== studentId).length;
    if (others >= room.capacity)
      throw conflict(`${room.number}-xona to'la (${room.capacity} kishi)`);
  }
}

export async function studentsRoutes(app: FastifyInstance) {
  const write = { preHandler: requireFull("students") };

  // --- Ro'yxat: qidiruv, sinf/fan/to'lov filtri, sahifalash ---
  app.get("/", async (req): Promise<Paged<StudentListItem>> => {
    const q = StudentListQuerySchema.parse(req.query);
    const scope = await studentScope(req, "students");
    const month = currentMonth();
    const where: Prisma.StudentWhereInput = {
      AND: [
        scope ?? {},
        q.archived ? { archivedAt: { not: null } } : { archivedAt: null },
        q.q ? { fullName: { contains: q.q, mode: "insensitive" } } : {},
        q.classId ? { classId: q.classId } : {},
        q.subjectId ? { subjects: { some: { subjectId: q.subjectId } } } : {},
      ],
    };
    const rows = await prisma.student.findMany({
      where,
      include: listInclude(month),
      orderBy: { fullName: "asc" },
    });
    // To'lov holati hisoblanadigan qiymat: filtr va sahifalash xotirada (maktab hajmi — yuzlab)
    let items = rows.map(toListItem);
    if (q.payment) items = items.filter((s) => s.payment === q.payment);
    const start = (q.page - 1) * q.pageSize;
    return {
      items: items.slice(start, start + q.pageSize),
      total: items.length,
      page: q.page,
      pageSize: q.pageSize,
    };
  });

  // --- Forma uchun tanlovlar: sinflar, fanlar (faol), yotoqxona xonalari (bandligi bilan) ---
  app.get("/lookups", write, async (): Promise<StudentLookups> => {
    const [classes, subjects, rooms] = await Promise.all([
      prisma.schoolClass.findMany({ orderBy: [{ grade: "asc" }, { letter: "asc" }] }),
      prisma.subject.findMany({ orderBy: { name: "asc" } }),
      prisma.dormRoom.findMany({
        orderBy: { number: "asc" },
        include: { _count: { select: { students: { where: { archivedAt: null } } } } },
      }),
    ]);
    return {
      classes: classes.map((c) => ({ id: c.id, name: `${c.grade}-${c.letter}` })),
      subjects: subjects.map((x) => ({
        id: x.id,
        name: x.name,
        price: x.price,
        active: x.active,
      })),
      dormRooms: rooms.map((r) => ({
        id: r.id,
        number: r.number,
        group: r.group,
        capacity: r.capacity,
        occupied: r._count.students,
      })),
    };
  });

  // --- Profil: Umumiy + Fanlar + ota-onalar ---
  app.get("/:id", async (req): Promise<StudentDetail> => {
    const { id } = IdParams.parse(req.params);
    await assertStudentAccess(req, "students", id);
    const s = await prisma.student.findUniqueOrThrow({
      where: { id },
      include: {
        ...listInclude(currentMonth()),
        parents: { include: { parent: true }, orderBy: { parent: { fullName: "asc" } } },
      },
    });
    return {
      ...toListItem(s),
      birthDate: s.birthDate?.toISOString().slice(0, 10) ?? null,
      enrolledAt: s.enrolledAt.toISOString().slice(0, 10),
      dormRoomId: s.dormRoomId,
      parents: s.parents.map((p) => ({
        id: p.parent.id,
        fullName: p.parent.fullName,
        phone: p.parent.phone,
        relation: p.relation,
        telegramLinked: p.parent.telegramLinked,
      })),
    };
  });

  // --- Moliya tabi (finance huquqi; ota-ona — faqat o'z farzandi) ---
  app.get("/:id/finance", async (req): Promise<StudentFinance> => {
    const { id } = IdParams.parse(req.params);
    await assertStudentAccess(req, "finance", id);
    const s = await prisma.student.findUniqueOrThrow({
      where: { id },
      include: {
        subjects: { include: { subject: { select: { price: true } } } },
        tuitionPlans: { orderBy: { month: "desc" } },
        payments: { orderBy: { paidAt: "desc" } },
      },
    });
    const months = s.tuitionPlans.map((p) => {
      const paid = s.payments.filter((x) => x.month === p.month).reduce((a, x) => a + x.amount, 0);
      return {
        month: p.month,
        planned: p.amount,
        paid,
        status: paymentStatus(p.amount, paid) as PaymentStatus,
      };
    });
    return {
      month: currentMonth(),
      monthlyFee: s.subjects.reduce((a, x) => a + x.subject.price, 0),
      months,
      payments: s.payments.map((p) => ({
        id: p.id,
        month: p.month,
        amount: p.amount,
        method: p.method,
        paidAt: p.paidAt.toISOString(),
      })),
      debt: months.reduce((a, m) => a + Math.max(0, m.planned - m.paid), 0),
    };
  });

  // --- Yotoqxona tabi (dorm huquqi). Salomatlik izohlari bu yerda qaytarilmaydi ---
  app.get("/:id/dorm", async (req): Promise<StudentDorm> => {
    const { id } = IdParams.parse(req.params);
    await assertStudentAccess(req, "dorm", id);
    const s = await prisma.student.findUniqueOrThrow({
      where: { id },
      include: {
        dormRoom: true,
        dormLogs: { orderBy: { date: "desc" }, take: 14 },
      },
    });
    return {
      room: s.dormRoom
        ? { number: s.dormRoom.number, floor: s.dormRoom.floor, group: s.dormRoom.group }
        : null,
      logs: s.dormLogs.map((l) => ({
        id: l.id,
        date: l.date.toISOString().slice(0, 10),
        status: l.status,
        sleep: l.sleep,
        wake: l.wake,
        lesson: l.lesson,
        lessonSource: (l.lessonSource as "davomat" | "qolda" | null) ?? null,
      })),
    };
  });

  // --- Testlar tabi (tests huquqi) ---
  app.get("/:id/tests", async (req): Promise<StudentTests> => {
    const { id } = IdParams.parse(req.params);
    await assertStudentAccess(req, "tests", id);
    const attempts = await prisma.testAttempt.findMany({
      where: { studentId: id },
      include: { test: { include: { subject: { select: { name: true } } } } },
      orderBy: { submittedAt: "desc" },
    });
    return {
      attempts: attempts.map((a) => ({
        id: a.id,
        subject: a.test.subject.name,
        title: a.test.title,
        topic: a.test.topic,
        score: a.score,
        correct: a.correct,
        total: a.total,
        submittedAt: a.submittedAt.toISOString(),
      })),
      average: attempts.length
        ? Math.round(attempts.reduce((a, x) => a + x.score, 0) / attempts.length)
        : null,
    };
  });

  // --- Qo'shish ---
  app.post("/", write, async (req, reply) => {
    const data = StudentInputSchema.parse(req.body);
    await checkRefs(data, data.gender);
    const created = await prisma.student.create({
      data: {
        fullName: data.fullName,
        gender: data.gender,
        birthDate: data.birthDate ? new Date(data.birthDate) : null,
        classId: data.classId ?? null,
        dormRoomId: data.dormRoomId ?? null,
        subjects: { create: data.subjectIds.map((subjectId, i) => ({ subjectId, slot: i + 1 })) },
      },
    });
    reply.code(201);
    return { id: created.id };
  });

  // --- Tahrirlash (subjectIds berilsa — fanlar to'liq almashtiriladi) ---
  app.patch("/:id", write, async (req) => {
    const { id } = IdParams.parse(req.params);
    const data = StudentUpdateSchema.parse(req.body);
    const current = await prisma.student.findUnique({ where: { id } });
    if (!current) throw notFound("O'quvchi");
    await checkRefs(data, data.gender ?? current.gender, id);
    await prisma.$transaction(async (tx) => {
      await tx.student.update({
        where: { id },
        data: {
          fullName: data.fullName,
          gender: data.gender,
          birthDate:
            data.birthDate === undefined
              ? undefined
              : data.birthDate
                ? new Date(data.birthDate)
                : null,
          classId: data.classId,
          dormRoomId: data.dormRoomId,
        },
      });
      if (data.subjectIds) {
        await tx.studentSubject.deleteMany({ where: { studentId: id } });
        await tx.studentSubject.createMany({
          data: data.subjectIds.map((subjectId, i) => ({ studentId: id, subjectId, slot: i + 1 })),
        });
      }
    });
    return { id };
  });

  // --- Arxivlash / arxivdan qaytarish ---
  app.post("/:id/archive", write, async (req) => {
    const { id } = IdParams.parse(req.params);
    const s = await prisma.student.findUnique({ where: { id } });
    if (!s) throw notFound("O'quvchi");
    if (s.archivedAt) throw conflict("O'quvchi allaqachon arxivda");
    // Arxivlangan o'quvchi yotoqxona joyini band qilmaydi
    await prisma.student.update({
      where: { id },
      data: { archivedAt: new Date(), dormRoomId: null },
    });
    return { id };
  });

  app.post("/:id/restore", write, async (req) => {
    const { id } = IdParams.parse(req.params);
    const s = await prisma.student.findUnique({ where: { id } });
    if (!s) throw notFound("O'quvchi");
    if (!s.archivedAt) throw conflict("O'quvchi arxivda emas");
    await prisma.student.update({ where: { id }, data: { archivedAt: null } });
    return { id };
  });

  // --- Fan qo'shish / olib tashlash (ko'pi bilan 2 ta: API 409 + DB slot cheklovi) ---
  app.post("/:id/subjects", write, async (req, reply) => {
    const { id } = IdParams.parse(req.params);
    const { subjectId } = AddSubjectSchema.parse(req.body);
    const s = await prisma.student.findUnique({
      where: { id },
      include: { subjects: true },
    });
    if (!s) throw notFound("O'quvchi");
    const subject = await prisma.subject.findUnique({ where: { id: subjectId } });
    if (!subject) throw notFound("Fan");
    if (s.subjects.some((x) => x.subjectId === subjectId))
      throw conflict(`«${subject.name}» fani allaqachon tanlangan`);
    if (s.subjects.length >= MAX_SUBJECTS) throw tooManySubjects();
    if (!subject.active)
      throw conflict(`«${subject.name}» fani nofaol — avval Sozlamalarda faollashtiring`);
    const used = new Set(s.subjects.map((x) => x.slot));
    const slot = [1, 2].find((n) => !used.has(n))!;
    try {
      await prisma.studentSubject.create({ data: { studentId: id, subjectId, slot } });
    } catch (e) {
      // Parallel so'rov: DB (studentId, slot) unikal cheklovi ushlaydi
      if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002")
        throw tooManySubjects();
      throw e;
    }
    reply.code(201);
    return { id, subjectId, slot };
  });

  app.delete("/:id/subjects/:subjectId", write, async (req, reply) => {
    const { id, subjectId } = SubjectParams.parse(req.params);
    const r = await prisma.studentSubject.deleteMany({ where: { studentId: id, subjectId } });
    if (r.count === 0) throw notFound("O'quvchining bu fani");
    reply.code(204);
  });

  // --- Ota-onani bog'lash / ajratish (1–2 ta: API 409 + DB triggeri) ---
  app.post("/:id/parents", write, async (req, reply) => {
    const { id } = IdParams.parse(req.params);
    const { parentId, relation } = LinkParentSchema.parse(req.body);
    const s = await prisma.student.findUnique({ where: { id }, include: { parents: true } });
    if (!s) throw notFound("O'quvchi");
    const parent = await prisma.parent.findUnique({ where: { id: parentId } });
    if (!parent) throw notFound("Ota-ona");
    if (s.parents.some((p) => p.parentId === parentId))
      throw conflict(`${parent.fullName} allaqachon bog'langan`);
    if (s.parents.length >= MAX_PARENTS) throw tooManyParents();
    try {
      await prisma.studentParent.create({ data: { studentId: id, parentId, relation } });
    } catch (e) {
      if (String((e as Error).message).includes("student_parent_max2")) throw tooManyParents();
      throw e;
    }
    reply.code(201);
    return { id, parentId };
  });

  app.delete("/:id/parents/:parentId", write, async (req, reply) => {
    const { id, parentId } = ParentParams.parse(req.params);
    const r = await prisma.studentParent.deleteMany({ where: { studentId: id, parentId } });
    if (r.count === 0) throw notFound("Bog'lanish");
    reply.code(204);
  });
}
