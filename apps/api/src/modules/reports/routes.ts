import { randomInt } from "node:crypto";
import type { FastifyInstance } from "fastify";
import {
  type Anomaly,
  REPORT_KINDS,
  type ReportKind,
  type ReportMetrics,
  type ReportRecipients,
  ReportGenerateSchema,
  type SchoolReport,
  type TelegramCode,
  StudentAnalysisSchema,
  addDays,
  tashkentToday,
} from "@toshbekov/shared";
import { z } from "zod";
import { prisma } from "../../db";
import { aiConfigured } from "../../ai/llm";
import { aiModel, budgetExceeded, recordUsage } from "../../ai/config";
import { geminiGenerate } from "../../ai/gemini";
import { audit } from "../../lib/audit";
import { currentUserId, requireRole } from "../../lib/auth";
import { notFound } from "../../lib/errors";
import { botLink, STAFF_CODE_TTL_MS } from "../../lib/telegram";
import { buildMetrics, findAnomalies, periodFor, reportText } from "./build";

/** Hisobot qisqa xulosasi (AI) — testlarda soxtalashtiriladi; null — AI yo'q */
export type Summarizer = (
  kind: ReportKind,
  m: ReportMetrics,
  a: Anomaly[],
) => Promise<string | null>;

export const geminiSummarizer: Summarizer = async (kind, m, a) => {
  // AI yo'q yoki oylik chegara tugagan — hisobot xulosasiz tuziladi
  if (!aiConfigured() || (await budgetExceeded())) return null;
  const model = aiModel("report");
  const r = await geminiGenerate({
    model,
    system:
      "Sen maktab direktori uchun AI yordamchisan. Berilgan ko'rsatkichlar va signallardan o'zbek tilida (lotin) 3–5 gapli qisqa xulosa yoz: asosiy o'zgarish, xavotirli joylar va 1–2 ta aniq tavsiya. Faqat berilgan raqamlarga tayan.",
    messages: [{ role: "user", content: JSON.stringify({ kind, metrics: m, anomalies: a }) }],
    maxOutputTokens: 4000,
  });
  await recordUsage("report", r.model, r.usage);
  if (r.blocked) return null;
  return r.text || null;
};

const IdParams = z.object({ id: z.string().uuid("Hisobot topilmadi") });
const ListQuery = z.object({ kind: z.enum(REPORT_KINDS).optional() });
type Stored = {
  metrics: ReportMetrics;
  anomalies: Anomaly[];
  summary: string | null;
  sentTo: number;
};

/**
 * Hisobot tuzish: ko'rsatkichlar + anomaliyalar + AI xulosa; direktor(lar)ga Telegram.
 * Bir tur va davr uchun bitta hisobot (qayta tuzilsa — yangilanadi).
 */
export async function generateReport(
  kind: ReportKind,
  summarize: Summarizer,
  today = tashkentToday(),
) {
  const { period, from, to } = periodFor(kind, today);
  const metrics = await buildMetrics(from, to);
  const len = Math.round((Date.parse(to) - Date.parse(from)) / 86400000) + 1;
  const prev = await buildMetrics(addDays(from, -len), addDays(from, -1));
  const anomalies = await findAnomalies(metrics, prev);
  let summary: string | null = null;
  try {
    summary = await summarize(kind, metrics, anomalies);
  } catch {
    summary = null;
  }
  const links = await directorLinks();
  const text = reportText(kind, metrics, anomalies, summary);
  const content: Stored = { metrics, anomalies, summary, sentTo: links.length };
  const existing = await prisma.aiReport.findFirst({ where: { kind, period, studentId: null } });
  const report = await prisma.$transaction(async (tx) => {
    const r = existing
      ? await tx.aiReport.update({ where: { id: existing.id }, data: { content } })
      : await tx.aiReport.create({ data: { kind, period, content } });
    for (const l of links)
      await tx.notificationLog.create({
        data: {
          kind: "report",
          recipient: l.chatId!,
          payload: { text, parentName: "Direktor" },
          status: "kutilmoqda",
          sendAfter: new Date(),
          refId: r.id,
        },
      });
    return r;
  });
  return report;
}

/** Hisobot oluvchilar: Telegramga ulangan faol direktorlar */
const directorLinks = () =>
  prisma.telegramLink.findMany({
    where: { chatId: { not: null }, user: { role: "direktor", active: true } },
  });

/**
 * Ota-onalarga haftalik xabar: farzandning hafta ko'rsatkichlari (davomat, test o'rtachasi) va
 * oxirgi AI tahlildagi ota-onaga muloyim matn (bo'lsa). Telegramga ulangan ota-onalarga.
 */
export async function sendWeeklyParentDigest(today = tashkentToday()) {
  const { from, to } = periodFor("haftalik", today);
  const parents = await prisma.parent.findMany({
    where: { telegramChatId: { not: null } },
    include: {
      children: {
        where: { student: { status: "faol", archivedAt: null } },
        include: { student: { select: { id: true, fullName: true } } },
      },
    },
  });
  let sent = 0;
  for (const p of parents) {
    const blocks: string[] = [];
    for (const { student } of p.children) {
      const [att, tests, analysis] = await Promise.all([
        prisma.attendance.groupBy({
          by: ["status"],
          where: {
            studentId: student.id,
            date: { gte: new Date(`${from}T00:00:00Z`), lte: new Date(`${to}T00:00:00Z`) },
          },
          _count: { _all: true },
        }),
        prisma.testAttempt.aggregate({
          where: {
            studentId: student.id,
            status: "topshirildi",
            submittedAt: {
              gte: new Date(`${from}T00:00:00+05:00`),
              lt: new Date(`${addDays(to, 1)}T00:00:00+05:00`),
            },
          },
          _avg: { score: true },
          _count: { _all: true },
        }),
        prisma.aiReport.findFirst({
          where: { studentId: student.id, kind: "oquvchi_tahlil" },
          orderBy: { createdAt: "desc" },
        }),
      ]);
      const total = att.reduce((n, a) => n + a._count._all, 0);
      const present = att
        .filter((a) => a.status === "keldi" || a.status === "kechikdi")
        .reduce((n, a) => n + a._count._all, 0);
      const parsed = analysis ? StudentAnalysisSchema.safeParse(analysis.content) : null;
      blocks.push(
        [
          `${student.fullName}:`,
          `• Davomat: ${total ? `${Math.round((present / total) * 100)}%` : "ma'lumot yo'q"}`,
          `• Testlar: ${tests._count._all} ta${tests._avg.score !== null ? `, o'rtacha ${Math.round(tests._avg.score)}%` : ""}`,
          ...(parsed?.success ? [`• ${parsed.data.parentMessage}`] : []),
        ].join("\n"),
      );
    }
    if (blocks.length === 0) continue;
    await prisma.notificationLog.create({
      data: {
        kind: "weekly",
        recipient: p.telegramChatId!,
        payload: {
          text: `ToshbekovSchool — haftalik xabar (${from} — ${to})\n\n${blocks.join("\n\n")}`,
          parentId: p.id,
          parentName: p.fullName,
        },
        status: "kutilmoqda",
        sendAfter: new Date(),
        refId: `weekly:${from}`,
      },
    });
    sent++;
  }
  return sent;
}

const toReport = (r: {
  id: string;
  kind: string;
  period: string;
  createdAt: Date;
  content: unknown;
}): SchoolReport => {
  const c = r.content as Stored;
  return {
    id: r.id,
    kind: r.kind as ReportKind,
    period: r.period,
    createdAt: r.createdAt.toISOString(),
    metrics: c.metrics,
    anomalies: c.anomalies ?? [],
    summary: c.summary ?? null,
    sentTo: c.sentTo ?? 0,
  };
};

/** AI Xodim va hisobotlar (12-bosqich) — faqat direktor */
export async function reportsRoutes(app: FastifyInstance, opts: { summarize: Summarizer }) {
  const dir = { preHandler: requireRole("direktor") };

  app.get("/", dir, async (req): Promise<{ items: SchoolReport[] }> => {
    const { kind } = ListQuery.parse(req.query);
    const rows = await prisma.aiReport.findMany({
      where: { studentId: null, kind: kind ? kind : { in: [...REPORT_KINDS] } },
      orderBy: { createdAt: "desc" },
      take: 60,
    });
    return { items: rows.map(toReport) };
  });

  app.get("/:id", dir, async (req): Promise<SchoolReport> => {
    const { id } = IdParams.parse(req.params);
    const r = await prisma.aiReport.findFirst({ where: { id, studentId: null } });
    if (!r) throw notFound("Hisobot");
    return toReport(r);
  });

  app.get("/recipients", dir, async (): Promise<ReportRecipients> => ({
    directors: (await directorLinks()).length,
  }));

  app.post("/generate", dir, async (req): Promise<SchoolReport> => {
    const { kind } = ReportGenerateSchema.parse(req.body);
    const r = await generateReport(kind, opts.summarize);
    await audit(req, "report.generate", "report", r.id, { kind });
    return toReport(r);
  });

  /** Direktorni botga ulash: bir martalik kod (24 soat) — botga /start KOD */
  /** Direktorning bot ulanish kodi: 10 daqiqa, bir marta; javobda deep link */
  app.post("/telegram-code", dir, async (req): Promise<TelegramCode> => {
    const userId = await currentUserId(req);
    if (!userId) throw notFound("Foydalanuvchi");
    const ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
    const code = Array.from({ length: 8 }, () => ALPHABET[randomInt(ALPHABET.length)]).join("");
    await prisma.telegramLink.deleteMany({ where: { userId, chatId: null } });
    await prisma.telegramLink.create({ data: { userId, code } });
    return {
      code,
      expiresAt: new Date(Date.now() + STAFF_CODE_TTL_MS).toISOString(),
      link: botLink(code),
    };
  });

  app.get("/telegram-status", dir, async (req) => {
    const userId = await currentUserId(req);
    const linked = userId
      ? await prisma.telegramLink.count({ where: { userId, chatId: { not: null } } })
      : 0;
    return { linked: linked > 0 };
  });
}
