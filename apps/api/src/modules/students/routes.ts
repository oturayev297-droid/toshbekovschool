import type { FastifyInstance } from "fastify";
import { Prisma } from "@prisma/client";
import {
  ageFrom,
  can,
  isPrimaryGrade,
  LinkParentSchema,
  MAX_PARENTS,
  type Paged,
  type PaymentStatus,
  type Role,
  RejectSchema,
  ReviewQuerySchema,
  SetSubjectsSchema,
  type StudentDetail,
  type StudentDorm,
  type StudentFinance,
  StudentInputSchema,
  type StudentListItem,
  StudentListQuerySchema,
  type StudentLookups,
  type StudentReviewItem,
  type StudentTests,
  StudentUpdateSchema,
  isDue,
  PAYMENT_DUE_DAY,
  tashkentToday,
  type TempCredentials,
} from "@toshbekov/shared";
import { z } from "zod";
import { prisma } from "../../db";
import { audit } from "../../lib/audit";
import { currentUserId, requireFull, requireRole } from "../../lib/auth";
import { AppError, conflict, notFound } from "../../lib/errors";
import { hashPassword, tempPassword } from "../../lib/password";
import { assertStudentAccess, currentMonth, studentScope } from "../../lib/scope";
import { receiptIdsFor } from "../receipts/service";

const IdParams = z.object({ id: z.string().uuid("O'quvchi topilmadi") });
const ParentParams = IdParams.extend({ parentId: z.string().uuid("Ota-ona topilmadi") });

const tooManyParents = () =>
  conflict(`Bitta o'quvchiga ko'pi bilan ${MAX_PARENTS} ta ota-ona bog'lanadi`);
const invalid = (details: Record<string, string>) =>
  new AppError("VALIDATION_ERROR", "Ma'lumotlarda xato bor", details);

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

const iso = (d: Date | null) => d?.toISOString().slice(0, 10) ?? null;

/**
 * O'quvchi ro'yxati/profilida moliya ko'rinishi (RBAC: PLAN 2-bo'lim):
 * - "full" — moliyani o'qiy oladigan rollar (direktor, buxgalter, ota-ona — o'z farzandi);
 * - "fee"  — zavuch: oylik narx (fanlar tanlovi uchun) ko'rinadi, to'lov holati yo'q;
 * - "none" — ustoz, psixolog, tarbiyachi va boshqalar: na narx, na to'lov holati.
 */
export type FinanceView = "full" | "fee" | "none";
export function financeView(role: Role | null): FinanceView {
  if (!role) return "none";
  if (can(role, "finance", "read")) return "full";
  return role === "zavuch" ? "fee" : "none";
}

function toListItem(s: ListRow, view: FinanceView): StudentListItem {
  const prices = s.subjects.map((x) => x.subject.price);
  // Fan narxlari ham moliya: ikkalasidan oylik summa chiqadi — "none" ko'rinishida yashiriladi
  const subjects = s.subjects.map((x) => ({
    id: x.subject.id,
    name: x.subject.name,
    price: view === "none" ? null : x.subject.price,
  }));
  const planned = s.tuitionPlans[0]?.amount ?? null;
  const paid = s.payments.reduce((a, p) => a + p.amount, 0);
  const birth = iso(s.birthDate);
  return {
    id: s.id,
    fullName: s.fullName,
    firstName: s.firstName,
    lastName: s.lastName,
    status: s.status,
    age: birth ? ageFrom(birth, tashkentToday()) : null,
    gender: s.gender,
    classId: s.classId,
    className: s.class ? `${s.class.grade}-${s.class.letter}` : null,
    subjects,
    monthlyFee: view === "none" ? null : prices.reduce((a, x) => a + x, 0),
    payment: view === "full" ? paymentStatus(planned, paid) : null,
    parentsCount: s._count.parents,
    dormRoom: s.dormRoom?.number ?? null,
    archived: s.archivedAt !== null,
  };
}

/**
 * Fanlar sinf turiga mos va aniq 2 ta (Zod soni tekshirgan):
 * boshlang'ich sinf (1–4) — "boshlangich" guruhi (Matematika, English, Tanqidiy fikrlash,
 * Mantiqiy fikrlash); boshqa sinflar — "asosiy" guruhdagi faol fanlar.
 */
async function checkSubjects(subjectIds: string[], grade: number) {
  const found = await prisma.subject.findMany({ where: { id: { in: subjectIds } } });
  if (found.length !== subjectIds.length) throw invalid({ subjectIds: "Fan topilmadi" });
  const inactive = found.find((f) => !f.active);
  if (inactive)
    throw conflict(`«${inactive.name}» fani nofaol — avval Sozlamalarda faollashtiring`);
  const primary = isPrimaryGrade(grade);
  const wrong = found.find((f) => (f.group === "boshlangich") !== primary);
  if (wrong)
    throw invalid({
      subjectIds: primary
        ? `${grade}-sinf boshlang'ich: fanlar Prezident maktabiga tayyorlov ro'yxatidan tanlanadi («${wrong.name}» mos emas)`
        : `«${wrong.name}» faqat boshlang'ich sinflar (1–4) uchun`,
    });
}

async function classGrade(classId: string) {
  const c = await prisma.schoolClass.findUnique({ where: { id: classId } });
  if (!c) throw invalid({ classId: "Sinf topilmadi" });
  return c.grade;
}

/** Yotoqxona xonasi: jinsi va sig'imi */
async function checkRoom(dormRoomId: string, gender: "qiz" | "ogil", studentId?: string) {
  const room = await prisma.dormRoom.findUnique({
    where: { id: dormRoomId },
    include: { students: { where: { archivedAt: null }, select: { id: true } } },
  });
  if (!room) throw invalid({ dormRoomId: "Xona topilmadi" });
  if (room.group !== gender)
    throw conflict(
      `${room.number}-xona ${room.group === "qiz" ? "qizlar" : "o'g'il bolalar"} uchun`,
    );
  const others = room.students.filter((s) => s.id !== studentId).length;
  if (others >= room.capacity) throw conflict(`${room.number}-xona to'la (${room.capacity} kishi)`);
}

/** DB triggeri (aniq 2 fan) — xatoni tushunarli xabarga aylantirish */
const exactly2FromDb = (e: unknown) =>
  String((e as Error)?.message).includes("student_subjects_exactly2")
    ? invalid({ subjectIds: "Aniq 2 ta fan tanlang" })
    : e;

/** Maktab login'i: ism.familiya (lotin, kichik harf); band bo'lsa raqam qo'shiladi */
async function uniqueLogin(firstName: string, lastName: string) {
  const clean = (v: string) =>
    v
      .toLowerCase()
      .replace(/[ʻʼ'`‘’]/g, "")
      .replace(/[^a-z0-9]/g, "");
  const base = `${clean(firstName)}.${clean(lastName)}`.replace(/^\.|\.$/g, "") || "oquvchi";
  for (let i = 0; i < 100; i++) {
    const login = i === 0 ? base : `${base}${i + 1}`;
    if (!(await prisma.user.findUnique({ where: { login } }))) return login;
  }
  throw conflict("Login yaratib bo'lmadi");
}

export async function studentsRoutes(app: FastifyInstance) {
  const write = { preHandler: requireFull("students") };
  const director = { preHandler: requireRole("direktor") };

  // --- Ro'yxat: faqat FAOL (tasdiqlangan) o'quvchilar; qidiruv, filtrlar, sahifalash ---
  app.get("/", async (req): Promise<Paged<StudentListItem>> => {
    const q = StudentListQuerySchema.parse(req.query);
    const view = financeView(req.role);
    // To'lov holati bo'yicha filtr ham ma'lumot beradi — faqat moliyani ko'radigan rollarga
    if (q.payment && view !== "full")
      throw new AppError("FORBIDDEN", "To'lov holati bo'yicha filtr uchun ruxsatingiz yo'q");
    const scope = await studentScope(req, "students");
    const month = currentMonth();
    const where: Prisma.StudentWhereInput = {
      AND: [
        scope ?? {},
        { status: "faol" },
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
    let items = rows.map((r) => toListItem(r, view));
    if (q.payment) items = items.filter((s) => s.payment === q.payment);
    const start = (q.page - 1) * q.pageSize;
    return {
      items: items.slice(start, start + q.pageSize),
      total: items.length,
      page: q.page,
      pageSize: q.pageSize,
    };
  });

  // --- Forma uchun tanlovlar: sinflar (daraja bilan), fanlar (guruh bilan), yotoqxona xonalari ---
  /**
   * Forma va ro'yxat filtrlari uchun tanlovlar. Psixolog ham oladi (sinf/fan filtri), lekin
   * fan narxlari moliya ko'rinishi bo'yicha: psixologga — null.
   */
  app.get(
    "/lookups",
    { preHandler: requireRole("direktor", "zavuch", "admin", "psixolog") },
    async (req): Promise<StudentLookups> => {
      const view = financeView(req.role);
      const [classes, subjects, rooms] = await Promise.all([
        prisma.schoolClass.findMany({ orderBy: [{ grade: "asc" }, { letter: "asc" }] }),
        prisma.subject.findMany({ orderBy: { name: "asc" } }),
        prisma.dormRoom.findMany({
          orderBy: { number: "asc" },
          include: { _count: { select: { students: { where: { archivedAt: null } } } } },
        }),
      ]);
      return {
        classes: classes.map((c) => ({ id: c.id, name: `${c.grade}-${c.letter}`, grade: c.grade })),
        subjects: subjects.map((x) => ({
          id: x.id,
          name: x.name,
          price: view === "none" ? null : x.price,
          active: x.active,
          group: x.group,
        })),
        dormRooms: rooms.map((r) => ({
          id: r.id,
          number: r.number,
          group: r.group,
          capacity: r.capacity,
          occupied: r._count.students,
        })),
      };
    },
  );

  // --- Tasdiq navbati: direktor — hammasi; zavuch — o'zi yaratganlar ---
  const reviewWhere = async (req: Parameters<typeof currentUserId>[0]) =>
    req.role === "zavuch" ? { createdById: (await currentUserId(req)) ?? "-" } : {};

  app.get(
    "/review",
    { preHandler: requireRole("direktor", "zavuch") },
    async (req): Promise<{ items: StudentReviewItem[] }> => {
      const { status } = ReviewQuerySchema.parse(req.query);
      const rows = await prisma.student.findMany({
        where: { status, ...(await reviewWhere(req)) },
        include: {
          class: true,
          subjects: { orderBy: { slot: "asc" }, include: { subject: true } },
          parents: { include: { parent: true } },
        },
        orderBy: { createdAt: status === "kutilmoqda" ? "asc" : "desc" },
      });
      const userIds = [
        ...new Set(rows.flatMap((r) => [r.createdById, r.reviewedById]).filter(Boolean)),
      ] as string[];
      const users = new Map(
        (await prisma.user.findMany({ where: { id: { in: userIds } } })).map((u) => [
          u.id,
          u.fullName,
        ]),
      );
      const today = tashkentToday();
      return {
        items: rows.map((s) => {
          const subjects = s.subjects.map((x) => ({
            id: x.subject.id,
            name: x.subject.name,
            price: x.subject.price,
          }));
          const birth = iso(s.birthDate);
          return {
            id: s.id,
            fullName: s.fullName,
            className: s.class ? `${s.class.grade}-${s.class.letter}` : null,
            birthDate: birth,
            age: birth ? ageFrom(birth, today) : null,
            subjects,
            monthlyFee: subjects.reduce((a, x) => a + x.price, 0),
            parents: s.parents.map((p) => ({
              fullName: p.parent.fullName,
              phone: p.parent.phone,
              email: p.parent.email,
            })),
            status: s.status,
            rejectReason: s.rejectReason,
            createdBy: s.createdById ? (users.get(s.createdById) ?? null) : null,
            createdAt: s.createdAt.toISOString(),
            reviewedBy: s.reviewedById ? (users.get(s.reviewedById) ?? null) : null,
            reviewedAt: s.reviewedAt?.toISOString() ?? null,
          };
        }),
      };
    },
  );

  app.get(
    "/review/count",
    { preHandler: requireRole("direktor", "zavuch") },
    async (req): Promise<{ pending: number; rejected: number }> => {
      const base = await reviewWhere(req);
      const [pending, rejected] = await Promise.all([
        prisma.student.count({ where: { status: "kutilmoqda", ...base } }),
        prisma.student.count({ where: { status: "rad_etilgan", ...base } }),
      ]);
      return { pending, rejected };
    },
  );

  // --- Profil: Umumiy + Fanlar + ota-onalar ---
  app.get("/:id", async (req): Promise<StudentDetail> => {
    const { id } = IdParams.parse(req.params);
    await assertStudentAccess(req, "students", id);
    const s = await prisma.student.findUniqueOrThrow({
      where: { id },
      include: {
        ...listInclude(currentMonth()),
        parents: { include: { parent: true }, orderBy: { parent: { fullName: "asc" } } },
        user: { select: { login: true } },
      },
    });
    return {
      ...toListItem(s, financeView(req.role)),
      birthDate: iso(s.birthDate),
      enrolledAt: s.enrolledAt.toISOString().slice(0, 10),
      dormRoomId: s.dormRoomId,
      rejectReason: s.rejectReason,
      login: s.user?.login ?? null,
      parents: s.parents.map((p) => ({
        id: p.parent.id,
        userId: p.parent.userId,
        email: p.parent.email,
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
    const receipts = await receiptIdsFor(s.payments.map((p) => p.id));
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
        receiptId: receipts.get(p.id) ?? null,
      })),
      // Qarz — faqat muddati o'tgan oylar, o'quvchining o'z to'lov kuni bo'yicha (moliya bilan bir xil)
      debt: months
        .filter((m) => isDue(m.month, tashkentToday(), s.paymentDueDay))
        .reduce((a, m) => a + Math.max(0, m.planned - m.paid), 0),
      dueDay: s.paymentDueDay,
      effectiveDueDay: s.paymentDueDay ?? PAYMENT_DUE_DAY,
    };
  });

  // --- Yotoqxona tabi (dorm huquqi). Salomatlik izohlari bu yerda qaytarilmaydi ---
  app.get("/:id/dorm", async (req): Promise<StudentDorm> => {
    const { id } = IdParams.parse(req.params);
    await assertStudentAccess(req, "dorm", id);
    const s = await prisma.student.findUniqueOrThrow({
      where: { id },
      include: { dormRoom: true, dormLogs: { orderBy: { date: "desc" }, take: 14 } },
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
      where: { studentId: id, status: "topshirildi" },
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

  /** Audit tarixi (tasdiq/rad va boshqalar) — direktor */
  app.get("/:id/history", director, async (req) => {
    const { id } = IdParams.parse(req.params);
    const rows = await prisma.auditLog.findMany({
      where: { entity: "student", entityId: id },
      orderBy: { createdAt: "asc" },
    });
    return {
      items: rows.map((r) => ({
        action: r.action,
        actorName: r.actorName,
        details: r.details,
        createdAt: r.createdAt.toISOString(),
      })),
    };
  });

  // --- Yaratish: FAQAT ZAVUCH. Holat — "Tasdiq kutilmoqda"; ota-ona telefon bo'yicha topiladi/yaratiladi ---
  app.post("/", { preHandler: requireRole("zavuch") }, async (req, reply) => {
    const data = StudentInputSchema.parse(req.body);
    await checkSubjects(data.subjectIds, await classGrade(data.classId));
    if (data.dormRoomId) await checkRoom(data.dormRoomId, data.gender);

    // Ota-ona hisobi: shu telefonli foydalanuvchi boshqa rolda bo'lsa — xato
    const phoneUser = await prisma.user.findUnique({ where: { phone: data.parent.phone } });
    if (phoneUser && phoneUser.role !== "otaona")
      throw conflict(
        "Bu telefon maktab xodimi hisobiga tegishli — ota-onaning boshqa raqamini kiriting",
      );
    if (data.parent.email) {
      const emailUser = await prisma.user.findUnique({ where: { email: data.parent.email } });
      if (emailUser && emailUser.id !== phoneUser?.id)
        throw conflict("Bu email boshqa hisobga bog'langan");
    }
    const createdById = await currentUserId(req);
    const fullName = `${data.firstName} ${data.lastName}`;
    const created = await prisma
      .$transaction(async (tx) => {
        const student = await tx.student.create({
          data: {
            firstName: data.firstName,
            lastName: data.lastName,
            fullName,
            gender: data.gender,
            birthDate: new Date(data.birthDate),
            classId: data.classId,
            dormRoomId: data.dormRoomId ?? null,
            status: "kutilmoqda",
            createdById,
            subjects: {
              create: data.subjectIds.map((subjectId, i) => ({ subjectId, slot: i + 1 })),
            },
          },
        });
        // Ota-ona: telefon bo'yicha mavjudi yoki yangisi; hisobi (otaona) bilan
        let parent = await tx.parent.findFirst({ where: { phone: data.parent.phone } });
        const user =
          phoneUser ??
          (await tx.user.create({
            data: {
              fullName: data.parent.fullName ?? `${data.lastName} (ota-ona)`,
              role: "otaona",
              phone: data.parent.phone,
              email: data.parent.email,
            },
          }));
        if (data.parent.email && !user.email)
          await tx.user.update({ where: { id: user.id }, data: { email: data.parent.email } });
        if (!parent)
          parent = await tx.parent.create({
            data: {
              fullName: data.parent.fullName ?? user.fullName,
              phone: data.parent.phone,
              email: data.parent.email,
              userId: user.id,
            },
          });
        else if (!parent.userId || (data.parent.email && !parent.email))
          parent = await tx.parent.update({
            where: { id: parent.id },
            data: { userId: parent.userId ?? user.id, email: parent.email ?? data.parent.email },
          });
        await tx.studentParent.create({ data: { studentId: student.id, parentId: parent.id } });
        await audit(req, "student.create", "student", student.id, { fullName }, tx);
        return student;
      })
      .catch((e) => {
        throw exactly2FromDb(e);
      });
    reply.code(201);
    return { id: created.id, status: created.status };
  });

  // --- Tahrirlash (zavuch, direktor, admin). Fanlar berilsa — aniq 2 ta va sinf turiga mos ---
  app.patch("/:id", write, async (req) => {
    const { id } = IdParams.parse(req.params);
    const data = StudentUpdateSchema.parse(req.body);
    const current = await prisma.student.findUnique({
      where: { id },
      include: { subjects: true },
    });
    if (!current) throw notFound("O'quvchi");
    const classId = data.classId ?? current.classId;
    if (!classId) throw invalid({ classId: "Sinfni tanlang" });
    if (data.classId || data.subjectIds)
      await checkSubjects(
        data.subjectIds ?? current.subjects.map((s) => s.subjectId),
        await classGrade(classId),
      );
    if (data.dormRoomId) await checkRoom(data.dormRoomId, data.gender ?? current.gender, id);
    const firstName = data.firstName ?? current.firstName;
    const lastName = data.lastName ?? current.lastName;
    await prisma
      .$transaction(async (tx) => {
        await tx.student.update({
          where: { id },
          data: {
            firstName,
            lastName,
            fullName: `${firstName} ${lastName}`,
            gender: data.gender,
            birthDate: data.birthDate ? new Date(data.birthDate) : undefined,
            classId: data.classId,
            dormRoomId: data.dormRoomId,
          },
        });
        if (data.subjectIds) {
          await tx.studentSubject.deleteMany({ where: { studentId: id } });
          await tx.studentSubject.createMany({
            data: data.subjectIds.map((subjectId, i) => ({
              studentId: id,
              subjectId,
              slot: i + 1,
            })),
          });
        }
      })
      .catch((e) => {
        throw exactly2FromDb(e);
      });
    return { id };
  });

  // --- Fanlarni almashtirish: aniq 2 ta (yakka qo'shish/olib tashlash yo'q — DB ham ruxsat bermaydi) ---
  app.put("/:id/subjects", write, async (req) => {
    const { id } = IdParams.parse(req.params);
    const { subjectIds } = SetSubjectsSchema.parse(req.body);
    const s = await prisma.student.findUnique({ where: { id } });
    if (!s) throw notFound("O'quvchi");
    if (!s.classId) throw invalid({ classId: "Avval sinfni tanlang" });
    await checkSubjects(subjectIds, await classGrade(s.classId));
    await prisma
      .$transaction(async (tx) => {
        await tx.studentSubject.deleteMany({ where: { studentId: id } });
        await tx.studentSubject.createMany({
          data: subjectIds.map((subjectId, i) => ({ studentId: id, subjectId, slot: i + 1 })),
        });
      })
      .catch((e) => {
        throw exactly2FromDb(e);
      });
    return { id, subjectIds };
  });

  // --- Tasdiqlash / rad etish: FAQAT DIREKTOR, har biri alohida, audit logga ---
  app.post("/:id/approve", director, async (req) => {
    const { id } = IdParams.parse(req.params);
    const s = await prisma.student.findUnique({ where: { id } });
    if (!s) throw notFound("O'quvchi");
    if (s.status !== "kutilmoqda")
      throw conflict("Faqat «Tasdiq kutilmoqda» holatidagi o'quvchi tasdiqlanadi");
    const reviewedById = await currentUserId(req);
    await prisma.$transaction(async (tx) => {
      await tx.student.update({
        where: { id },
        data: { status: "faol", rejectReason: null, reviewedById, reviewedAt: new Date() },
      });
      await audit(req, "student.approve", "student", id, { fullName: s.fullName }, tx);
    });
    return { id, status: "faol" };
  });

  app.post("/:id/reject", director, async (req) => {
    const { id } = IdParams.parse(req.params);
    const { reason } = RejectSchema.parse(req.body);
    const s = await prisma.student.findUnique({ where: { id } });
    if (!s) throw notFound("O'quvchi");
    if (s.status !== "kutilmoqda")
      throw conflict("Faqat «Tasdiq kutilmoqda» holatidagi o'quvchi rad etiladi");
    const reviewedById = await currentUserId(req);
    await prisma.$transaction(async (tx) => {
      await tx.student.update({
        where: { id },
        data: { status: "rad_etilgan", rejectReason: reason, reviewedById, reviewedAt: new Date() },
      });
      await audit(req, "student.reject", "student", id, { fullName: s.fullName, reason }, tx);
    });
    return { id, status: "rad_etilgan" };
  });

  /** Rad etilganni tuzatib qayta yuborish (zavuch) — yana "Tasdiq kutilmoqda" */
  app.post("/:id/resubmit", { preHandler: requireRole("zavuch") }, async (req) => {
    const { id } = IdParams.parse(req.params);
    const s = await prisma.student.findUnique({ where: { id } });
    if (!s) throw notFound("O'quvchi");
    if (s.status !== "rad_etilgan") throw conflict("Faqat rad etilgan o'quvchi qayta yuboriladi");
    await prisma.$transaction(async (tx) => {
      await tx.student.update({ where: { id }, data: { status: "kutilmoqda" } });
      await audit(req, "student.resubmit", "student", id, { previousReason: s.rejectReason }, tx);
    });
    return { id, status: "kutilmoqda" };
  });

  /**
   * Maktab login/paroli (kichik sinf yoki ota-onasiz kirish uchun): zavuch/direktor beradi.
   * Bir martalik parol — faqat shu javobda; birinchi kirishda almashtiriladi.
   * Tasdiqlanmaguncha bu login bilan kirib bo'lmaydi.
   */
  app.post(
    "/:id/credentials",
    { preHandler: requireRole("zavuch", "direktor") },
    async (req): Promise<TempCredentials> => {
      const { id } = IdParams.parse(req.params);
      const s = await prisma.student.findUnique({ where: { id }, include: { user: true } });
      if (!s) throw notFound("O'quvchi");
      const password = tempPassword();
      const passwordHash = await hashPassword(password);
      const login = s.user?.login ?? (await uniqueLogin(s.firstName, s.lastName));
      await prisma.$transaction(async (tx) => {
        if (s.user) {
          await tx.user.update({
            where: { id: s.user.id },
            data: { login, passwordHash, mustChangePassword: true },
          });
          await tx.session.deleteMany({ where: { userId: s.user.id } });
        } else {
          const u = await tx.user.create({
            data: {
              fullName: s.fullName,
              role: "oquvchi",
              login,
              passwordHash,
              mustChangePassword: true,
            },
          });
          await tx.student.update({ where: { id }, data: { userId: u.id } });
        }
        await audit(req, "student.credentials", "student", id, { login }, tx);
      });
      return { login, password };
    },
  );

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
