import type { FastifyInstance } from "fastify";
import {
  AcademicQuerySchema,
  type AcademicClassRow,
  type AcademicOverview,
  addDays,
  AT_RISK_SCORE,
  type AtRiskStudent,
  type AttendanceStatus,
  tashkentToday,
  type TeacherQualityItem,
} from "@toshbekov/shared";
import { prisma } from "../../db";
import { requirePermission } from "../../lib/auth";
import { datesInRange, emptyCounts, lessonsWithStudents, percentOf } from "../attendance/routes";

const asDate = (d: string) => new Date(`${d}T00:00:00Z`);
const avg = (xs: number[]) =>
  xs.length ? Math.round((xs.reduce((a, x) => a + x, 0) / xs.length) * 10) / 10 : null;
const className = (c: { grade: number; letter: string } | null) =>
  c ? `${c.grade}-${c.letter}` : null;

/** Davr: berilmasa — oxirgi 30 kun (bugun bilan) */
function period(q: { from?: string; to?: string }) {
  const to = q.to ?? tashkentToday();
  const from = q.from ?? addDays(to, -29);
  return { from: from <= to ? from : to, to };
}

/**
 * Zavuch va direktor: o'qituvchilar sifati va akademik holat (RBAC: teacherQuality —
 * faqat direktor va zavuch). Moliya, IQ va shaxsiy aloqa ma'lumoti qaytarilmaydi.
 */
export async function academicRoutes(app: FastifyInstance) {
  const allowed = { preHandler: requirePermission("teacherQuality", "read") };

  /** O'qituvchilar sifati: haftalik darslar, davomat belgilash foizi, testlar va o'rtacha ball */
  app.get(
    "/teachers",
    allowed,
    async (req): Promise<{ from: string; to: string; items: TeacherQualityItem[] }> => {
      const { from, to } = period(AcademicQuerySchema.parse(req.query));
      const [teachers, allEntries, records, tests] = await Promise.all([
        prisma.teacher.findMany({ include: { subject: true }, orderBy: { fullName: "asc" } }),
        prisma.timetableEntry.findMany(),
        prisma.attendance.findMany({
          where: { date: { gte: asDate(from), lte: asDate(to) } },
          select: { entryId: true, date: true },
          distinct: ["entryId", "date"],
        }),
        prisma.test.findMany({
          where: { published: true, teacherId: { not: null } },
          select: {
            teacherId: true,
            attempts: {
              where: {
                status: "topshirildi",
                submittedAt: { gte: asDate(from), lt: asDate(addDays(to, 1)) },
              },
              select: { score: true },
            },
          },
        }),
      ]);
      const due = await lessonsWithStudents(allEntries);
      const marked = new Set(
        records.map((r) => `${r.entryId}|${r.date.toISOString().slice(0, 10)}`),
      );
      const days = datesInRange(from, to);

      const items = teachers.map((t): TeacherQualityItem => {
        const mine = due.filter((e) => e.teacherId === t.id);
        let dueLessons = 0;
        let markedLessons = 0;
        for (const { date, day } of days)
          for (const e of mine.filter((x) => x.day === day)) {
            dueLessons++;
            if (marked.has(`${e.id}|${date}`)) markedLessons++;
          }
        const own = tests.filter((x) => x.teacherId === t.id);
        const scores = own.flatMap((x) => x.attempts.map((a) => a.score));
        return {
          teacherId: t.id,
          fullName: t.fullName,
          subject: t.subject?.name ?? null,
          rating: t.rating,
          lessonsPerWeek: allEntries.filter((e) => e.teacherId === t.id).length,
          dueLessons,
          markedLessons,
          markedPercent: dueLessons ? Math.round((markedLessons / dueLessons) * 1000) / 10 : null,
          tests: own.length,
          attempts: scores.length,
          avgScore: avg(scores),
        };
      });
      return { from, to, items };
    },
  );

  /** Akademik holat: sinflar bo'yicha o'rtacha ball va davomat, «e'tibor kerak» o'quvchilar */
  app.get("/overview", allowed, async (req): Promise<AcademicOverview> => {
    const { from, to } = period(AcademicQuerySchema.parse(req.query));
    const [students, attendance] = await Promise.all([
      prisma.student.findMany({
        where: { status: "faol", archivedAt: null },
        orderBy: { fullName: "asc" },
        select: {
          id: true,
          fullName: true,
          classId: true,
          class: { select: { grade: true, letter: true } },
          subjects: { orderBy: { slot: "asc" }, select: { subject: { select: { name: true } } } },
          attempts: {
            where: {
              status: "topshirildi",
              submittedAt: { gte: asDate(from), lt: asDate(addDays(to, 1)) },
            },
            select: { score: true },
          },
        },
      }),
      prisma.attendance.findMany({
        where: { date: { gte: asDate(from), lte: asDate(to) } },
        select: { status: true, student: { select: { classId: true } } },
      }),
    ]);

    const rows = new Map<
      string,
      AcademicClassRow & { scores: number[]; counts: Record<AttendanceStatus, number> }
    >();
    for (const s of students) {
      if (!s.classId || !s.class) continue;
      let r = rows.get(s.classId);
      if (!r) {
        r = {
          classId: s.classId,
          className: className(s.class)!,
          students: 0,
          avgScore: null,
          attempts: 0,
          attendancePercent: null,
          scores: [],
          counts: emptyCounts(),
        };
        rows.set(s.classId, r);
      }
      r.students++;
      r.scores.push(...s.attempts.map((a) => a.score));
    }
    for (const a of attendance) {
      const r = a.student.classId ? rows.get(a.student.classId) : undefined;
      if (r) r.counts[a.status as AttendanceStatus]++;
    }
    const classes = [...rows.values()]
      .map(({ scores, counts, ...r }) => ({
        ...r,
        avgScore: avg(scores),
        attempts: scores.length,
        attendancePercent: percentOf(counts),
      }))
      .sort((a, b) => a.className.localeCompare(b.className, "uz", { numeric: true }));

    const atRisk: AtRiskStudent[] = students
      .map((s) => ({ s, score: avg(s.attempts.map((a) => a.score)) }))
      .filter(
        (x): x is { s: (typeof students)[number]; score: number } =>
          x.score !== null && x.score < AT_RISK_SCORE,
      )
      .sort((a, b) => a.score - b.score)
      .map(({ s, score }) => ({
        id: s.id,
        fullName: s.fullName,
        className: className(s.class),
        subjects: s.subjects.map((x) => x.subject.name),
        avgScore: score,
        attempts: s.attempts.length,
      }));

    return { from, to, classes, atRisk };
  });
}
