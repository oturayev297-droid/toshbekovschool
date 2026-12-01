import type { FastifyInstance } from "fastify";
import {
  addDays,
  type AnalysisOverviewItem,
  can,
  type Role,
  type StudentAnalysis,
  StudentAnalysisSchema,
  type StudentAnalysisReport,
  tashkentToday,
} from "@toshbekov/shared";
import { z } from "zod";
import { prisma } from "../../db";
import { type AnalysisInput, type Analyzer } from "../../ai/analysis";
import { aiConfigured } from "../../ai/llm";
import { budgetExceeded } from "../../ai/config";
import { audit } from "../../lib/audit";
import { currentUserId, requirePermission, requireRole } from "../../lib/auth";
import { AppError, conflict } from "../../lib/errors";
import { assertStudentAccess } from "../../lib/scope";

const IdParams = z.object({ id: z.string().uuid("O'quvchi topilmadi") });
const KIND = "oquvchi_tahlil";
/** Bir o'quvchi uchun qayta tahlil oralig'i (xarajatni cheklash) */
const COOLDOWN_MS = 10 * 60 * 1000;
const FAMILY = new Set(["otaona", "oquvchi"]);

/** Tahlil uchun ma'lumot: oxirgi 30 kun davomati, barcha test natijalari, 14 kun yotoqxona */
export async function collectInput(studentId: string): Promise<AnalysisInput> {
  const s = await prisma.student.findUniqueOrThrow({
    where: { id: studentId },
    include: { class: true, subjects: { include: { subject: true }, orderBy: { slot: "asc" } } },
  });
  const since = new Date(`${addDays(tashkentToday(), -30)}T00:00:00Z`);
  const [attempts, attendance, dorm] = await Promise.all([
    prisma.testAttempt.findMany({
      where: { studentId, status: "topshirildi" },
      orderBy: { submittedAt: "desc" },
      take: 40,
      include: { test: { include: { subject: { select: { name: true } } } } },
    }),
    prisma.attendance.groupBy({
      by: ["status"],
      where: { studentId, date: { gte: since } },
      _count: { _all: true },
    }),
    s.dormRoomId
      ? prisma.dormLog.findMany({
          where: {
            studentId,
            date: { gte: new Date(`${addDays(tashkentToday(), -14)}T00:00:00Z`) },
          },
          select: { status: true },
        })
      : Promise.resolve(null),
  ]);
  const count = (st: string) => attendance.find((a) => a.status === st)?._count._all ?? 0;
  return {
    firstName: s.firstName,
    grade: s.class ? `${s.class.grade}-sinf` : "noma'lum",
    subjects: s.subjects.map((x) => x.subject.name),
    tests: attempts.map((a) => ({
      subject: a.test.subject.name,
      topic: a.test.topic,
      score: a.score,
    })),
    attendance: {
      total: attendance.reduce((n, a) => n + a._count._all, 0),
      present: count("keldi"),
      late: count("kechikdi"),
      absent: count("kelmadi"),
      excused: count("sababli"),
    },
    dorm: dorm
      ? {
          nights: dorm.length,
          slept: dorm.filter((d) => d.status === "uxladi").length,
          notSlept: dorm.filter((d) => d.status === "uxlamadi").length,
        }
      : null,
  };
}

/**
 * Xodimga: taxminiy IQ va xulq-atvor tahlili faqat direktor va psixologga (RBAC "iq");
 * zavuch, ustoz va boshqalar — ularsiz (AI Markaz «IQ'siz»).
 */
function forStaff(role: Role, a: StudentAnalysis): StudentAnalysisReport["analysis"] {
  if (can(role, "iq", "read")) return a;
  const rest: Partial<StudentAnalysis> = { ...a };
  delete rest.behavior;
  delete rest.iqEstimate;
  return rest as StudentAnalysisReport["analysis"];
}

/** Ota-ona va o'quvchiga: xulq-atvor va taxminiy IQ ko'rsatilmaydi */
function forFamily(a: StudentAnalysis): StudentAnalysisReport["analysis"] {
  const rest: Partial<StudentAnalysis> = { ...a };
  delete rest.behavior;
  delete rest.iqEstimate;
  return rest as StudentAnalysisReport["analysis"];
}

/**
 * AI Markaz (11-bosqich): o'quvchi tahlili — bilim darajasi, kuchli/zaif tomonlar, xulq-atvor
 * (davomat/yotoqxona/testlardan), taxminiy IQ va maqsad muddati, xatolar tahlili, moslashtirilgan
 * mashqlar, haftalik shaxsiy reja. Ota-onaga muloyim matn.
 */
export async function aiCenterRoutes(app: FastifyInstance, opts: { analyzer: Analyzer }) {
  app.get(
    "/overview",
    { preHandler: requireRole("direktor", "zavuch", "psixolog") },
    async (): Promise<{ items: AnalysisOverviewItem[] }> => {
      const students = await prisma.student.findMany({
        where: { status: "faol", archivedAt: null },
        orderBy: { fullName: "asc" },
        include: {
          class: true,
          aiReports: { where: { kind: KIND }, orderBy: { createdAt: "desc" }, take: 1 },
        },
      });
      return {
        items: students.map((s) => {
          const r = s.aiReports[0];
          const a = r ? StudentAnalysisSchema.safeParse(r.content) : null;
          return {
            studentId: s.id,
            fullName: s.fullName,
            className: s.class ? `${s.class.grade}-${s.class.letter}` : null,
            level: a?.success ? a.data.level : null,
            summary: a?.success ? a.data.summary : null,
            createdAt: r?.createdAt.toISOString() ?? null,
          };
        }),
      };
    },
  );

  /** O'quvchi: o'z tahlili (haftalik reja va mashqlar) */
  app.get(
    "/me",
    { preHandler: requireRole("oquvchi") },
    async (req): Promise<StudentAnalysisReport | null> => {
      const userId = await currentUserId(req);
      const st = userId
        ? await prisma.student.findFirst({ where: { userId, status: "faol" } })
        : null;
      if (!st) return null;
      const r = await prisma.aiReport.findFirst({
        where: { studentId: st.id, kind: KIND },
        orderBy: { createdAt: "desc" },
      });
      const a = r ? StudentAnalysisSchema.safeParse(r.content) : null;
      if (!r || !a?.success) return null;
      return {
        id: r.id,
        studentId: st.id,
        createdAt: r.createdAt.toISOString(),
        audience: "family",
        analysis: forFamily(a.data),
      };
    },
  );

  app.get("/students/:id", async (req): Promise<StudentAnalysisReport | null> => {
    const { id } = IdParams.parse(req.params);
    await assertStudentAccess(req, "aiCenter", id);
    const r = await prisma.aiReport.findFirst({
      where: { studentId: id, kind: KIND },
      orderBy: { createdAt: "desc" },
    });
    if (!r) return null;
    const a = StudentAnalysisSchema.safeParse(r.content);
    if (!a.success) return null;
    const family = FAMILY.has(req.role!);
    return {
      id: r.id,
      studentId: id,
      createdAt: r.createdAt.toISOString(),
      audience: family ? "family" : "staff",
      analysis: family ? forFamily(a.data) : forStaff(req.role!, a.data),
    };
  });

  /** Tahlil yaratish (direktor, zavuch): Claude orqali; xarajatni cheklash uchun 10 daqiqada bir */
  app.post(
    "/students/:id/analyze",
    { preHandler: [requirePermission("aiCenter", "read"), requireRole("direktor", "zavuch")] },
    async (req): Promise<StudentAnalysisReport> => {
      const { id } = IdParams.parse(req.params);
      await assertStudentAccess(req, "aiCenter", id);
      if (!aiConfigured() && process.env.NODE_ENV !== "test")
        throw new AppError("CONFLICT", "AI hali sozlanmagan (GEMINI_API_KEY)");
      if (await budgetExceeded())
        throw new AppError("CONFLICT", "Oylik AI xarajat chegarasi tugadi");
      const last = await prisma.aiReport.findFirst({
        where: { studentId: id, kind: KIND },
        orderBy: { createdAt: "desc" },
      });
      if (last && Date.now() - last.createdAt.getTime() < COOLDOWN_MS)
        throw conflict("Tahlil yaqinda yangilangan — 10 daqiqadan keyin qayta urinib ko'ring");
      let result: StudentAnalysis | null;
      try {
        result = await opts.analyzer(await collectInput(id));
      } catch {
        throw new AppError("INTERNAL", "AI tahlil qila olmadi, keyinroq urinib ko'ring");
      }
      if (!result)
        throw new AppError("INTERNAL", "AI tahlil natijasi olinmadi, qayta urinib ko'ring");
      const r = await prisma.aiReport.create({
        data: { kind: KIND, studentId: id, period: tashkentToday(), content: result },
      });
      await audit(req, "ai.analyze", "student", id);
      return {
        id: r.id,
        studentId: id,
        createdAt: r.createdAt.toISOString(),
        audience: "staff",
        analysis: forStaff(req.role!, result),
      };
    },
  );
}
