import type { FastifyInstance, FastifyRequest } from "fastify";
import type { AttendanceStatus as DbStatus } from "@prisma/client";
import {
  addDays,
  AttendanceSaveSchema,
  type AttendanceStatus,
  type AttendanceSummaryRow,
  dayIndex,
  DormLessonSchema,
  LESSONS,
  LessonDateQuerySchema,
  type LessonRoster,
  RangeQuerySchema,
  type StudentAttendance,
  tashkentTime,
  tashkentToday,
  type TeacherDay,
  type TeacherGroup,
  type UnmarkedLesson,
} from "@toshbekov/shared";
import { z } from "zod";
import { prisma } from "../../db";
import { accessOf, currentUserId, requireFull } from "../../lib/auth";
import { applyFirstLesson, shiftDateFor } from "../../lib/dorm-lesson";
import { AppError, conflict, notFound } from "../../lib/errors";
import { assertStudentAccess } from "../../lib/scope";
import { currentTeacher, entryInclude, toEntry } from "../../lib/timetable";

const EntryParams = z.object({ entryId: z.string().uuid("Dars topilmadi") });
const StudentParams = z.object({ id: z.string().uuid("O'quvchi topilmadi") });
const OptionalDate = z.object({ date: z.string().optional() });
const OptionalRange = z.object({ from: z.string().optional(), to: z.string().optional() });

const asDate = (d: string) => new Date(`${d}T00:00:00Z`);
const iso = (d: Date) => d.toISOString().slice(0, 10);
const forbidden = () => new AppError("FORBIDDEN", "Bu amal uchun ruxsatingiz yo'q");

/** Darsga kiradigan o'quvchilar: shu sinfda va shu fanni tanlagan (arxivlanmagan) */
const rosterWhere = (classId: string, subjectId: string) => ({
  classId,
  archivedAt: null,
  status: "faol" as const,
  subjects: { some: { subjectId } },
});

/** Sana shu dars kuniga to'g'ri kelishi va kelajakda bo'lmasligi kerak */
function assertLessonDate(date: string, day: number) {
  if (dayIndex(date) !== day)
    throw new AppError("VALIDATION_ERROR", "Ma'lumotlarda xato bor", {
      date: "Bu sanada bu dars yo'q (hafta kuni mos emas)",
    });
  if (date > tashkentToday())
    throw new AppError("VALIDATION_ERROR", "Ma'lumotlarda xato bor", {
      date: "Kelajakdagi dars uchun davomat belgilab bo'lmaydi",
    });
}

/**
 * Davomat huquqi: direktor/zavuch — hamma dars; o'qituvchi — faqat o'z darsi (aks holda 403).
 * Qaytadi: dars (jadval yozuvi).
 */
async function lessonForAttendance(req: FastifyRequest, entryId: string) {
  if (!req.role) throw new AppError("UNAUTHORIZED", "Tizimga kirish kerak");
  const access = accessOf(req, "attendance");
  if (access === "none") throw forbidden();
  const entry = await prisma.timetableEntry.findUnique({
    where: { id: entryId },
    include: entryInclude,
  });
  if (!entry) throw notFound("Dars");
  if (access === "own") {
    const teacher = await currentTeacher(req);
    if (!teacher || teacher.id !== entry.teacherId)
      throw new AppError(
        "FORBIDDEN",
        "Bu dars sizniki emas — faqat o'z darslaringizga davomat qilasiz",
      );
  }
  return entry;
}

export const emptyCounts = (): Record<AttendanceStatus, number> => ({
  keldi: 0,
  kechikdi: 0,
  kelmadi: 0,
  sababli: 0,
});
export const percentOf = (c: Record<AttendanceStatus, number>) => {
  const total = c.keldi + c.kechikdi + c.kelmadi + c.sababli;
  return total ? Math.round(((c.keldi + c.kechikdi) / total) * 1000) / 10 : null;
};

/** Oraliqdagi (bugungacha) har kun uchun: [sana, jadval kuni] */
export function datesInRange(from: string, to: string) {
  const out: { date: string; day: number }[] = [];
  const last = to < tashkentToday() ? to : tashkentToday();
  for (let d = from; d <= last; d = addDays(d, 1)) {
    const day = dayIndex(d);
    if (day !== null) out.push({ date: d, day });
  }
  return out;
}

/**
 * O'quvchisi bor darslar: sinfda shu fanni tanlagan (arxivlanmagan) o'quvchi bo'lmasa,
 * davomat qilib bo'lmaydi — nazorat hisobida (darslar soni, belgilanmaganlar) sanalmaydi.
 */
export async function lessonsWithStudents<T extends { classId: string; subjectId: string }>(
  entries: T[],
) {
  const students = await prisma.student.findMany({
    where: { archivedAt: null, status: "faol", classId: { not: null } },
    select: { classId: true, subjects: { select: { subjectId: true } } },
  });
  const keys = new Set(
    students.flatMap((s) => s.subjects.map((x) => `${s.classId}|${x.subjectId}`)),
  );
  return entries.filter((e) => keys.has(`${e.classId}|${e.subjectId}`));
}

export async function attendanceRoutes(app: FastifyInstance) {
  // --- Bitta dars: o'quvchilar ro'yxati va holatlari ---
  app.get("/attendance/lessons/:entryId", async (req): Promise<LessonRoster> => {
    const { entryId } = EntryParams.parse(req.params);
    const { date } = LessonDateQuerySchema.parse(req.query);
    const entry = await lessonForAttendance(req, entryId);
    assertLessonDate(date, entry.day);
    const [students, records] = await Promise.all([
      prisma.student.findMany({
        where: rosterWhere(entry.classId, entry.subjectId),
        select: { id: true, fullName: true },
        orderBy: { fullName: "asc" },
      }),
      prisma.attendance.findMany({ where: { entryId, date: asDate(date) } }),
    ]);
    const byStudent = new Map(records.map((r) => [r.studentId, r]));
    const last = records.reduce<Date | null>(
      (a, r) => (!a || r.updatedAt > a ? r.updatedAt : a),
      null,
    );
    return {
      entry: toEntry(entry),
      date,
      saved: records.length > 0,
      markedAt: last?.toISOString() ?? null,
      students: students.map((s) => ({
        id: s.id,
        fullName: s.fullName,
        status: (byStudent.get(s.id)?.status as AttendanceStatus | undefined) ?? null,
      })),
    };
  });

  // --- Saqlash / tahrirlash (upsert). 1-dars → yotoqxona "darsga tushish" ---
  app.put("/attendance/lessons/:entryId", async (req) => {
    const { entryId } = EntryParams.parse(req.params);
    const body = AttendanceSaveSchema.parse(req.body);
    const entry = await lessonForAttendance(req, entryId);
    assertLessonDate(body.date, entry.day);
    const ids = new Set(
      (
        await prisma.student.findMany({
          where: rosterWhere(entry.classId, entry.subjectId),
          select: { id: true },
        })
      ).map((s) => s.id),
    );
    const outsider = body.marks.find((m) => !ids.has(m.studentId));
    if (outsider)
      throw new AppError("VALIDATION_ERROR", "Ma'lumotlarda xato bor", {
        marks: "Ro'yxatda bu dars o'quvchisi bo'lmagan o'quvchi bor",
      });
    const markedById = await currentUserId(req);
    const date = asDate(body.date);
    await prisma.$transaction(async (tx) => {
      for (const m of body.marks) {
        await tx.attendance.upsert({
          where: { entryId_studentId_date: { entryId, studentId: m.studentId, date } },
          create: {
            entryId,
            studentId: m.studentId,
            date,
            status: m.status as DbStatus,
            markedById,
          },
          update: { status: m.status as DbStatus, markedById },
        });
      }
      if (entry.lesson === 1) await applyFirstLesson(tx, body.date, body.marks);
    });
    return { saved: body.marks.length };
  });

  // --- O'qituvchi: kun darslari va guruhlari (faqat o'qituvchi roli) ---
  const teacherOnly = async (req: FastifyRequest) => {
    if (!req.role) throw new AppError("UNAUTHORIZED", "Tizimga kirish kerak");
    if (req.role !== "oqituvchi")
      throw new AppError("FORBIDDEN", "Bu bo'lim faqat o'qituvchilar uchun");
    const t = await currentTeacher(req);
    if (!t) throw new AppError("FORBIDDEN", "Foydalanuvchiga o'qituvchi bog'lanmagan");
    return t;
  };

  app.get("/teacher/day", async (req): Promise<TeacherDay> => {
    const teacher = await teacherOnly(req);
    const date = OptionalDate.parse(req.query).date ?? tashkentToday();
    LessonDateQuerySchema.parse({ date });
    const day = dayIndex(date);
    if (day === null) return { date, lessons: [] };
    const entries = await prisma.timetableEntry.findMany({
      where: { teacherId: teacher.id, day },
      include: entryInclude,
      orderBy: { lesson: "asc" },
    });
    const lessons = await Promise.all(
      entries.map(async (e) => {
        const [students, marked] = await Promise.all([
          prisma.student.count({ where: rosterWhere(e.classId, e.subjectId) }),
          prisma.attendance.count({ where: { entryId: e.id, date: asDate(date) } }),
        ]);
        return { ...toEntry(e), students, marked };
      }),
    );
    return { date, lessons };
  });

  app.get("/teacher/groups", async (req): Promise<{ items: TeacherGroup[] }> => {
    const teacher = await teacherOnly(req);
    const entries = await prisma.timetableEntry.findMany({
      where: { teacherId: teacher.id },
      include: entryInclude,
    });
    const groups = new Map<string, TeacherGroup & { subjectId: string }>();
    for (const e of entries) {
      const key = `${e.classId}|${e.subjectId}`;
      const g = groups.get(key);
      if (g) g.lessonsPerWeek++;
      else
        groups.set(key, {
          classId: e.classId,
          className: `${e.class.grade}-${e.class.letter}`,
          subject: e.subject.name,
          subjectId: e.subjectId,
          lessonsPerWeek: 1,
          students: [],
        });
    }
    const items = await Promise.all(
      [...groups.values()].map(async ({ subjectId, ...g }) => ({
        ...g,
        students: await prisma.student.findMany({
          where: rosterWhere(g.classId, subjectId),
          select: { id: true, fullName: true },
          orderBy: { fullName: "asc" },
        }),
      })),
    );
    items.sort((a, b) => a.className.localeCompare(b.className, "uz", { numeric: true }));
    return { items };
  });

  // --- Zavuch / direktor: sinflar bo'yicha davomat va belgilanmagan darslar ---
  const control = { preHandler: requireFull("attendance") };

  app.get(
    "/attendance/summary",
    control,
    async (req): Promise<{ items: AttendanceSummaryRow[] }> => {
      const { from, to } = RangeQuerySchema.parse(req.query);
      const days = datesInRange(from, to);
      const [allEntries, records] = await Promise.all([
        prisma.timetableEntry.findMany({ include: { class: true } }),
        prisma.attendance.findMany({
          where: { date: { gte: asDate(from), lte: asDate(to) } },
          select: { entryId: true, date: true, status: true, entry: { select: { classId: true } } },
        }),
      ]);
      const entries = await lessonsWithStudents(allEntries);
      const rows = new Map<
        string,
        AttendanceSummaryRow & { counts: Record<AttendanceStatus, number> }
      >();
      const row = (classId: string, name: string) => {
        let r = rows.get(classId);
        if (!r) {
          r = {
            classId,
            className: name,
            lessons: 0,
            marked: 0,
            records: 0,
            present: 0,
            late: 0,
            absent: 0,
            excused: 0,
            percent: null,
            counts: emptyCounts(),
          };
          rows.set(classId, r);
        }
        return r;
      };
      const markedLessons = new Set(records.map((r) => `${r.entryId}|${iso(r.date)}`));
      for (const { date, day } of days)
        for (const e of entries.filter((x) => x.day === day)) {
          const r = row(e.classId, `${e.class.grade}-${e.class.letter}`);
          r.lessons++;
          if (markedLessons.has(`${e.id}|${date}`)) r.marked++;
        }
      for (const rec of records) {
        const e = entries.find((x) => x.id === rec.entryId);
        if (!e) continue;
        const r = row(e.classId, `${e.class.grade}-${e.class.letter}`);
        r.records++;
        r.counts[rec.status as AttendanceStatus]++;
      }
      const items = [...rows.values()].map(({ counts, ...r }) => ({
        ...r,
        present: counts.keldi,
        late: counts.kechikdi,
        absent: counts.kelmadi,
        excused: counts.sababli,
        percent: percentOf(counts),
      }));
      items.sort((a, b) => a.className.localeCompare(b.className, "uz", { numeric: true }));
      return { items };
    },
  );

  app.get("/attendance/unmarked", control, async (req): Promise<{ items: UnmarkedLesson[] }> => {
    const { from, to } = RangeQuerySchema.parse(req.query);
    const today = tashkentToday();
    const now = tashkentTime();
    const [allEntries, records] = await Promise.all([
      prisma.timetableEntry.findMany({ include: entryInclude }),
      prisma.attendance.findMany({
        where: { date: { gte: asDate(from), lte: asDate(to) } },
        select: { entryId: true, date: true },
        distinct: ["entryId", "date"],
      }),
    ]);
    const entries = await lessonsWithStudents(allEntries);
    const marked = new Set(records.map((r) => `${r.entryId}|${iso(r.date)}`));
    const items: UnmarkedLesson[] = [];
    for (const { date, day } of datesInRange(from, to))
      for (const e of entries.filter((x) => x.day === day)) {
        // Bugungi hali boshlanmagan darslar hisoblanmaydi
        if (date === today && LESSONS[e.lesson - 1].start > now) continue;
        if (!marked.has(`${e.id}|${date}`)) items.push({ ...toEntry(e), date });
      }
    items.sort((a, b) => (a.date === b.date ? a.lesson - b.lesson : b.date.localeCompare(a.date)));
    return { items };
  });

  // --- O'quvchi davomati (profil / ota-ona: faqat o'z farzandi) ---
  app.get("/students/:id/attendance", async (req): Promise<StudentAttendance> => {
    const { id } = StudentParams.parse(req.params);
    await assertStudentAccess(req, "students", id);
    const q = OptionalRange.parse(req.query);
    const to = q.to ?? tashkentToday();
    const from = q.from ?? addDays(to, -27);
    RangeQuerySchema.parse({ from, to });
    const records = await prisma.attendance.findMany({
      where: { studentId: id, date: { gte: asDate(from), lte: asDate(to) } },
      include: { entry: { include: { subject: { select: { name: true } } } } },
      orderBy: [{ date: "desc" }, { entry: { lesson: "asc" } }],
    });
    const counts = emptyCounts();
    for (const r of records) counts[r.status as AttendanceStatus]++;
    return {
      from,
      to,
      records: records.map((r) => ({
        date: iso(r.date),
        lesson: r.entry.lesson,
        subject: r.entry.subject.name,
        status: r.status as AttendanceStatus,
      })),
      counts,
      percent: percentOf(counts),
    };
  });

  // --- Yotoqxona: "darsga tushish" qo'lda (zaxira; 1-dars davomati bo'lmasa) ---
  app.put("/dorm/lesson", { preHandler: requireFull("dorm") }, async (req) => {
    const body = DormLessonSchema.parse(req.body);
    if (body.date > tashkentToday())
      throw new AppError("VALIDATION_ERROR", "Ma'lumotlarda xato bor", {
        date: "Kelajakdagi kun uchun «darsga tushish» kiritib bo'lmaydi",
      });
    const student = await prisma.student.findUnique({ where: { id: body.studentId } });
    if (!student) throw notFound("O'quvchi");
    if (!student.dormRoomId) throw conflict("O'quvchi yotoqxonada yashamaydi");
    const firstLesson = await prisma.attendance.findFirst({
      where: {
        studentId: body.studentId,
        date: asDate(body.date),
        entry: { lesson: 1 },
        status: { in: ["keldi", "kechikdi"] },
      },
    });
    if (firstLesson)
      throw conflict("1-dars davomati belgilangan — «darsga tushish» vaqti davomatdan olinadi");
    const date = asDate(shiftDateFor(body.date));
    await prisma.dormLog.upsert({
      where: { studentId_date: { studentId: body.studentId, date } },
      create: { studentId: body.studentId, date, lesson: body.time, lessonSource: "qolda" },
      update: { lesson: body.time, lessonSource: "qolda" },
    });
    return { lesson: body.time, lessonSource: "qolda" };
  });
}
