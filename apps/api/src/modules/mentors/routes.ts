import type { FastifyInstance, FastifyRequest } from "fastify";
import Anthropic from "@anthropic-ai/sdk";
import { tashkentToday } from "@toshbekov/shared";
import { z } from "zod";
import { prisma } from "../../db";
import { aiConfigured, type MentorLlm, mentorSystemPrompt } from "../../ai/llm";
import { aiBudgetUsd, aiModel, budgetExceeded, monthSpendUsd } from "../../ai/config";
import { audit } from "../../lib/audit";
import { currentUserId, requireRole } from "../../lib/auth";
import { AppError } from "../../lib/errors";

export const AI_DEFAULTS = { dailyLimit: 30 };
const AiSettingsSchema = z.object({
  dailyLimit: z.coerce.number().int().min(0, "0 dan 500 gacha").max(500, "0 dan 500 gacha"),
});
const SubjectParams = z.object({ subjectId: z.string().uuid("Fan topilmadi") });
const MessageSchema = z.object({
  text: z.string().trim().min(1, "Xabar bo'sh").max(1500, "Xabar juda uzun (1500 belgigacha)"),
});
const ConvQuery = z.object({
  studentId: z.string().uuid().optional(),
  subjectId: z.string().uuid().optional(),
});
/** Mentorga yuboriladigan tarix (oxirgi N xabar) */
const HISTORY = 20;

/** Shaxsiy ma'lumot AI'ga yuborilmasin: telefon raqami va email yashiriladi */
export const maskPersonal = (s: string) =>
  s
    .replace(/\+?\d[\d\s()-]{7,}\d/g, "[raqam yashirildi]")
    .replace(/[\w.+-]+@[\w-]+\.[\w.]+/g, "[email yashirildi]");

async function aiSettings() {
  const row = await prisma.schoolSetting.findUnique({ where: { key: "ai" } });
  const p = AiSettingsSchema.safeParse(row?.value);
  return p.success ? p.data : AI_DEFAULTS;
}

const dayStart = () => new Date(`${tashkentToday()}T00:00:00+05:00`);

async function currentStudent(req: FastifyRequest) {
  if (req.role !== "oquvchi")
    throw new AppError("FORBIDDEN", "AI mentor — faqat o'quvchilar uchun");
  const userId = await currentUserId(req);
  const s = userId
    ? await prisma.student.findFirst({
        where: { userId, status: "faol", archivedAt: null },
        include: {
          class: true,
          subjects: { include: { subject: true }, orderBy: { slot: "asc" } },
        },
      })
    : null;
  if (!s) throw new AppError("FORBIDDEN", "O'quvchi hisobi topilmadi");
  return s;
}

const usedToday = (studentId: string) =>
  prisma.aiMessage.count({
    where: { sender: "student", createdAt: { gte: dayStart() }, conversation: { studentId } },
  });

/**
 * AI mentorlar (10-bosqich): har fan uchun alohida prompt fayli (`src/ai/mentors/*.md`),
 * faqat o'quvchining tanlangan 2 fani mentori ochiq, suhbat tarixi, o'quvchi konteksti
 * (sinf, zaif mavzular), kunlik limit, shaxsiy ma'lumotni yashirish, ko'rish jurnali.
 */
export async function mentorsRoutes(app: FastifyInstance, opts: { llm: MentorLlm }) {
  /** O'quvchi: ochiq mentorlar va bugungi limit */
  app.get("/", async (req) => {
    const s = await currentStudent(req);
    const [{ dailyLimit }, used] = await Promise.all([aiSettings(), usedToday(s.id)]);
    return {
      configured: aiConfigured() || process.env.NODE_ENV === "test",
      limit: dailyLimit,
      used,
      items: s.subjects.map((x) => ({ subjectId: x.subjectId, subject: x.subject.name })),
    };
  });

  app.get("/:subjectId/messages", async (req) => {
    const s = await currentStudent(req);
    const { subjectId } = SubjectParams.parse(req.params);
    if (!s.subjects.some((x) => x.subjectId === subjectId))
      throw new AppError("FORBIDDEN", "Bu fan mentori siz uchun ochiq emas");
    const conv = await prisma.aiConversation.findFirst({
      where: { studentId: s.id, subjectId },
      orderBy: { createdAt: "desc" },
      include: { messages: { orderBy: { createdAt: "asc" }, take: 200 } },
    });
    return {
      items: (conv?.messages ?? []).map((m) => ({
        id: m.id,
        sender: m.sender,
        text: m.text,
        createdAt: m.createdAt.toISOString(),
      })),
    };
  });

  app.post("/:subjectId/messages", async (req) => {
    const s = await currentStudent(req);
    const { subjectId } = SubjectParams.parse(req.params);
    const { text } = MessageSchema.parse(req.body);
    const subj = s.subjects.find((x) => x.subjectId === subjectId);
    if (!subj) throw new AppError("FORBIDDEN", "Bu fan mentori siz uchun ochiq emas");
    if (!aiConfigured() && process.env.NODE_ENV !== "test")
      throw new AppError("CONFLICT", "AI mentor hali sozlanmagan (ANTHROPIC_API_KEY)");
    if (await budgetExceeded())
      throw new AppError(
        "CONFLICT",
        "Oylik AI xarajat chegarasi tugadi — keyingi oy yoki direktor chegarani oshirguncha",
      );
    const { dailyLimit } = await aiSettings();
    if ((await usedToday(s.id)) >= dailyLimit)
      throw new AppError(
        "TOO_MANY_REQUESTS",
        `Bugungi limit tugadi (${dailyLimit} ta xabar). Ertaga davom eting.`,
      );

    let conv = await prisma.aiConversation.findFirst({
      where: { studentId: s.id, subjectId },
      orderBy: { createdAt: "desc" },
    });
    conv ??= await prisma.aiConversation.create({
      data: { studentId: s.id, subjectId, subject: subj.subject.name },
    });
    const history = await prisma.aiMessage.findMany({
      where: { conversationId: conv.id },
      orderBy: { createdAt: "desc" },
      take: HISTORY,
    });
    const safe = maskPersonal(text);
    // Zaif mavzular: shu fan testlarida o'rtacha < 60%
    const attempts = await prisma.testAttempt.findMany({
      where: { studentId: s.id, status: "topshirildi", test: { subjectId } },
      select: { score: true, test: { select: { topic: true } } },
    });
    const byTopic = new Map<string, number[]>();
    for (const a of attempts)
      byTopic.set(a.test.topic, [...(byTopic.get(a.test.topic) ?? []), a.score]);
    const weakTopics = [...byTopic]
      .filter(([, v]) => v.reduce((x, y) => x + y, 0) / v.length < 60)
      .map(([k]) => k)
      .slice(0, 5);

    const system = mentorSystemPrompt({
      subject: subj.subject.name,
      grade: s.class ? `${s.class.grade}-sinf` : "sinfi belgilanmagan",
      firstName: s.firstName,
      weakTopics,
    });
    const turns = [
      ...history.reverse().map((m) => ({
        role: m.sender === "student" ? ("user" as const) : ("assistant" as const),
        content: m.text,
      })),
      { role: "user" as const, content: safe },
    ];

    let reply: { text: string; refused: boolean };
    try {
      reply = await opts.llm(system, turns);
    } catch (e) {
      if (e instanceof Anthropic.RateLimitError)
        throw new AppError("TOO_MANY_REQUESTS", "AI mentor band — birozdan keyin urinib ko'ring");
      req.log.warn({ status: e instanceof Anthropic.APIError ? e.status : undefined }, "AI xatosi");
      throw new AppError("INTERNAL", "AI mentor javob bera olmadi, qayta urinib ko'ring");
    }
    const answer =
      reply.refused || !reply.text
        ? "Kechirasiz, bu savolga javob bera olmayman. Keling, fanimizga qaytamiz — qaysi mavzuni tushuntirib beray?"
        : reply.text;
    // Tartib barqaror bo'lsin: mentor javobi o'quvchi xabaridan keyin (vaqt teng bo'lmasin)
    const now = Date.now();
    const [userMsg, mentorMsg] = await prisma.$transaction([
      prisma.aiMessage.create({
        data: { conversationId: conv.id, sender: "student", text: safe, createdAt: new Date(now) },
      }),
      prisma.aiMessage.create({
        data: {
          conversationId: conv.id,
          sender: "mentor",
          text: answer,
          createdAt: new Date(now + 1),
        },
      }),
    ]);
    return {
      items: [userMsg, mentorMsg].map((m) => ({
        id: m.id,
        sender: m.sender,
        text: m.text,
        createdAt: m.createdAt.toISOString(),
      })),
      refused: reply.refused,
    };
  });

  /**
   * Suhbatlarni ko'rish (shaffoflik): direktor — hammasi (har ko'rish «Ko'rildi» jurnaliga);
   * o'qituvchi — faqat o'z fani; zavuch — ko'rish.
   */
  app.get(
    "/conversations",
    { preHandler: requireRole("direktor", "zavuch", "oqituvchi") },
    async (req) => {
      const q = ConvQuery.parse(req.query);
      let subjectFilter = q.subjectId;
      if (req.role === "oqituvchi") {
        const userId = await currentUserId(req);
        const t = userId ? await prisma.teacher.findUnique({ where: { userId } }) : null;
        if (!t?.subjectId) throw new AppError("FORBIDDEN", "Sizga fan biriktirilmagan");
        if (q.subjectId && q.subjectId !== t.subjectId)
          throw new AppError("FORBIDDEN", "Faqat o'z faningiz");
        subjectFilter = t.subjectId;
      }
      const rows = await prisma.aiConversation.findMany({
        where: {
          ...(q.studentId ? { studentId: q.studentId } : {}),
          ...(subjectFilter ? { subjectId: subjectFilter } : {}),
        },
        orderBy: { createdAt: "desc" },
        take: 50,
        include: {
          student: { select: { fullName: true } },
          messages: { orderBy: { createdAt: "asc" }, take: q.studentId ? 200 : 4 },
          _count: { select: { messages: true } },
        },
      });
      if (req.role === "direktor" && q.studentId)
        await audit(req, "ai.view", "student", q.studentId, { conversations: rows.length });
      return {
        items: rows.map((c) => ({
          id: c.id,
          studentId: c.studentId,
          studentName: c.student.fullName,
          subject: c.subject,
          messages: c._count.messages,
          preview: c.messages.map((m) => ({
            sender: m.sender,
            text: m.text,
            createdAt: m.createdAt.toISOString(),
          })),
        })),
      };
    },
  );

  /** Faollik statistikasi (direktor, zavuch): fan bo'yicha bugun va 7 kun */
  app.get("/stats", { preHandler: requireRole("direktor", "zavuch") }, async () => {
    const week = new Date(dayStart().getTime() - 6 * 24 * 3600 * 1000);
    const msgs = await prisma.aiMessage.findMany({
      where: { sender: "student", createdAt: { gte: week } },
      select: { createdAt: true, conversation: { select: { subject: true, studentId: true } } },
    });
    const today = dayStart();
    const by = new Map<
      string,
      { subject: string; today: number; week: number; students: Set<string> }
    >();
    for (const m of msgs) {
      const k = m.conversation.subject;
      const cur = by.get(k) ?? { subject: k, today: 0, week: 0, students: new Set<string>() };
      cur.week++;
      if (m.createdAt >= today) cur.today++;
      cur.students.add(m.conversation.studentId);
      by.set(k, cur);
    }
    const budget = aiBudgetUsd();
    return {
      ...(await aiSettings()),
      configured: aiConfigured(),
      models: {
        mentor: aiModel("mentor"),
        analysis: aiModel("analysis"),
        report: aiModel("report"),
      },
      spend: { month: Math.round((await monthSpendUsd()) * 100) / 100, budget },
      items: [...by.values()]
        .map((x) => ({
          subject: x.subject,
          today: x.today,
          week: x.week,
          students: x.students.size,
        }))
        .sort((a, b) => b.week - a.week),
    };
  });

  app.put("/settings", { preHandler: requireRole("direktor") }, async (req) => {
    const data = AiSettingsSchema.parse(req.body);
    await prisma.schoolSetting.upsert({
      where: { key: "ai" },
      create: { key: "ai", value: data },
      update: { value: data },
    });
    await audit(req, "ai.settings", "setting", "ai", data);
    return data;
  });
}
