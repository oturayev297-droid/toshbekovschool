import type { FastifyInstance, FastifyRequest } from "fastify";
import { Prisma } from "@prisma/client";
import { createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import {
  AI_PDF_MAX_BYTES,
  AI_PDF_MAX_PAGES,
  AiAddToTestSchema,
  AiDraftDiagramSchema,
  type AiDraftQuestion,
  AiDraftUpdateSchema,
  type DiagramSource,
  imageIds,
  AiGenerateInputSchema,
  type AiJobDetail,
  type AiJobListItem,
  type AiJobStatus,
  type AiTopic,
  type AiUploadTicket,
  AiUploadTicketInputSchema,
  type AiUsageInfo,
  QuestionInputSchema,
} from "@toshbekov/shared";
import { z } from "zod";
import { aiBudgetUsd, monthSpendUsd } from "../../ai/config";
import { geminiConfigured } from "../../ai/gemini";
import type { PdfTestAi } from "../../ai/test-pdf";
import { prisma } from "../../db";
import { audit } from "../../lib/audit";
import { currentUserId } from "../../lib/auth";
import { clientIp } from "../../lib/client-ip";
import { AppError, conflict, notFound } from "../../lib/errors";
import { checkPdf } from "../../lib/pdf-info";
import { overLimit } from "../../lib/rate-limit";
import type { AiRunner } from "./ai-jobs";

/**
 * PDF dan AI bilan test tuzish (Test moduli 2-bosqich). Faqat ustoz (o'z fani), zavuch, direktor —
 * boshqalarga 403 (API'da tekshiriladi).
 *
 * PDF yuklash: Vercel proksisi 4.5 MB dan katta so'rovni o'tkazmaydi (sinab ko'rildi: 413
 * FUNCTION_PAYLOAD_TOO_LARGE). Shuning uchun: brauzer proksi orqali (sessiya bilan) qisqa muddatli
 * imzolangan chipta oladi → PDF ni to'g'ridan-to'g'ri API domeniga yuboradi (cookie'siz, chipta bilan).
 */

const STAFF = new Set(["direktor", "zavuch", "oqituvchi"]);
const TICKET_TTL_MS = 10 * 60_000;
const forbidden = () => new AppError("FORBIDDEN", "Bu amal uchun ruxsatingiz yo'q");
const IdParams = z.object({ id: z.string().uuid("Topilmadi") });

/** Bir foydalanuvchining kunlik PDF soni (env AI_PDF_DAILY_LIMIT, standart 5) */
export function dailyLimit() {
  const n = Number(process.env.AI_PDF_DAILY_LIMIT);
  return Number.isInteger(n) && n > 0 ? n : 5;
}

/** Toshkent (UTC+5) kunining boshlanishi */
function tashkentDayStart(now = new Date()) {
  const t = new Date(now.getTime() + 5 * 3600_000);
  t.setUTCHours(0, 0, 0, 0);
  return new Date(t.getTime() - 5 * 3600_000);
}

/** Chipta imzosi kaliti: SECRET_KEY (bo'lmasa — jarayon uchun tasodifiy) */
const FALLBACK_KEY = randomBytes(32);
const ticketKey = () =>
  process.env.SECRET_KEY ? Buffer.from(`ai-pdf:${process.env.SECRET_KEY}`) : FALLBACK_KEY;
const sign = (payload: string) =>
  createHmac("sha256", ticketKey()).update(payload).digest("base64url");

type TicketData = {
  u: string | null;
  r: string;
  s: string;
  n: string;
  z: number;
  e: number;
  k: string;
};

function readTicket(raw: unknown): TicketData | null {
  if (typeof raw !== "string" || raw.length > 2000) return null;
  const [payload, sig] = raw.split(".");
  if (!payload || !sig) return null;
  const expected = Buffer.from(sign(payload));
  const got = Buffer.from(sig);
  if (got.length !== expected.length || !timingSafeEqual(got, expected)) return null;
  try {
    const d = JSON.parse(Buffer.from(payload, "base64url").toString("utf8")) as TicketData;
    return d.e > Date.now() ? d : null;
  } catch {
    return null;
  }
}

/** Bir martalik chiptalar (xotirada; bitta API nusxasi) */
const usedTickets = new Map<string, number>();
function useTicketOnce(k: string, exp: number) {
  const now = Date.now();
  for (const [key, e] of usedTickets) if (e < now) usedTickets.delete(key);
  if (usedTickets.has(k)) return false;
  usedTickets.set(k, exp);
  return true;
}

/** Xodim: kim va qaysi fanlarga ruxsati bor (o'qituvchi — faqat o'z fani) */
async function staff(role: string | undefined, userId: string | null) {
  if (!role) throw new AppError("UNAUTHORIZED", "Tizimga kirish kerak");
  if (!STAFF.has(role)) throw forbidden();
  if (role === "oqituvchi") {
    const t = userId ? await prisma.teacher.findUnique({ where: { userId } }) : null;
    if (!t?.subjectId) throw new AppError("FORBIDDEN", "Sizga fan biriktirilmagan");
    return {
      role,
      userId,
      teacherId: t.id as string | null,
      subjectId: t.subjectId as string | null,
    };
  }
  return { role, userId, teacherId: null, subjectId: null };
}
type Staff = Awaited<ReturnType<typeof staff>>;

async function staffOf(req: FastifyRequest) {
  return staff(req.role ?? undefined, await currentUserId(req));
}

/** Kunlik limit: foydalanuvchi (dev'da foydalanuvchisiz — rol) bo'yicha */
async function usedToday(s: Staff) {
  return prisma.aiTestJob.count({
    where: {
      createdAt: { gte: tashkentDayStart() },
      ...(s.userId ? { createdBy: s.userId } : { createdBy: null, role: s.role }),
    },
  });
}

const userKey = (s: Staff) => s.userId ?? `role:${s.role}`;

/** Ish maydonlari (asl PDF baytlarisiz — har so'rovda 20 MB yuklanmasin) */
const JOB_SELECT = {
  id: true,
  createdBy: true,
  role: true,
  subjectId: true,
  fileName: true,
  pdfPages: true,
  status: true,
  topics: true,
  selectedTopics: true,
  requested: true,
  generated: true,
  failedStage: true,
  error: true,
  costMicroUsd: true,
  testId: true,
  geminiFile: true,
  createdAt: true,
  subject: { select: { name: true } },
} satisfies Prisma.AiTestJobSelect;
type JobWithSubject = Prisma.AiTestJobGetPayload<{ select: typeof JOB_SELECT }>;

const hasPdf = async (id: string) =>
  (await prisma.aiTestJob.count({ where: { id, pdf: { not: null } } })) > 0;

/** Ish: o'qituvchi — faqat o'zi yaratgani; direktor/zavuch — hammasi */
async function loadJob(s: Staff, id: string) {
  const job = await prisma.aiTestJob.findUnique({ where: { id }, select: JOB_SELECT });
  if (!job) throw notFound("Ish");
  if (s.role === "oqituvchi" && (job.createdBy !== s.userId || job.subjectId !== s.subjectId))
    throw notFound("Ish");
  return job;
}

async function listItem(j: JobWithSubject): Promise<AiJobListItem> {
  const by = j.createdBy
    ? await prisma.user.findUnique({ where: { id: j.createdBy }, select: { fullName: true } })
    : null;
  return {
    id: j.id,
    fileName: j.fileName,
    subject: j.subject.name,
    status: j.status as AiJobStatus,
    pages: j.pdfPages,
    requested: j.requested,
    generated: j.generated,
    createdBy: by?.fullName ?? null,
    createdAt: j.createdAt.toISOString(),
  };
}

const draftView = (
  d: Awaited<ReturnType<typeof prisma.aiTestDraft.findFirstOrThrow>>,
): AiDraftQuestion => ({
  id: d.id,
  topic: d.topic,
  text: d.text,
  type: d.type as "single" | "multi",
  options: (d.options as string[]) ?? [],
  answer: d.answer.split(","),
  explanation: d.explanation,
  unsure: d.unsure,
  verifyNote: d.verifyNote,
  needsDiagram: d.needsDiagram,
  diagramNote: d.diagramNote,
  diagram: d.diagram,
  diagramSource: (d.diagramSource as DiagramSource | null) ?? null,
  diagramBusy: d.diagramBusy,
  // PDF dan kesilgan (asl sonlar), AI yozgan SVG yoki chizma kerak-u yo'q — ustoz tekshirsin
  diagramCheck:
    (d.needsDiagram && !d.diagram) || d.diagramSource === "pdf" || d.diagramSource === "svg",
  edited: d.edited,
  regenerating: d.regenerating,
  difficulty: (d.difficulty as AiDraftQuestion["difficulty"]) ?? null,
  sourcePage: d.sourcePage,
  label: d.label,
});

export async function testsAiRoutes(
  app: FastifyInstance,
  opts: { ai: PdfTestAi; runner: AiRunner; aiConfigured?: () => boolean },
) {
  const configured = opts.aiConfigured ?? geminiConfigured;

  // PDF — xom bayt sifatida (faqat shu plagin ichida)
  app.addContentTypeParser("application/pdf", { parseAs: "buffer" }, (_req, body, done) =>
    done(null, body),
  );

  app.get("/usage", async (req): Promise<AiUsageInfo> => {
    const s = await staffOf(req);
    const [size] = await prisma.$queryRaw<{ bytes: bigint }[]>`
      SELECT pg_total_relation_size('test_images') AS bytes`;
    return {
      todayUsed: await usedToday(s),
      dailyLimit: dailyLimit(),
      monthSpendUsd: Math.round((await monthSpendUsd()) * 100) / 100,
      monthBudgetUsd: aiBudgetUsd(),
      configured: configured(),
      imagesMb: Math.round((Number(size?.bytes ?? 0) / 1024 / 1024) * 10) / 10,
      maxPages: AI_PDF_MAX_PAGES,
      maxMb: AI_PDF_MAX_BYTES / 1024 / 1024,
    };
  });

  /** 1-qadam: yuklash chiptasi (sessiya bilan, proksi orqali) */
  app.post("/upload-ticket", async (req): Promise<AiUploadTicket> => {
    const s = await staffOf(req);
    const input = AiUploadTicketInputSchema.parse(req.body);
    if (!configured())
      throw new AppError(
        "CONFLICT",
        "AI sozlanmagan (GEMINI_API_KEY yo'q) — direktorga murojaat qiling",
      );
    if (s.subjectId && input.subjectId !== s.subjectId)
      throw new AppError("FORBIDDEN", "Faqat o'z faningiz bo'yicha test tuza olasiz");
    if (!(await prisma.subject.findUnique({ where: { id: input.subjectId } })))
      throw new AppError("VALIDATION_ERROR", "Ma'lumotlarda xato bor", {
        subjectId: "Fan topilmadi",
      });
    if ((await usedToday(s)) >= dailyLimit())
      throw new AppError(
        "TOO_MANY_REQUESTS",
        `Bugungi chegara tugadi: kuniga ${dailyLimit()} ta PDF. Ertaga yana urinib ko'ring.`,
      );
    if (overLimit(`ai-ticket:${userKey(s)}`, clientIp(req).ip, 20, 3600_000))
      throw new AppError("TOO_MANY_REQUESTS", "Juda ko'p urinish — birozdan keyin qayta urining");
    const exp = Date.now() + TICKET_TTL_MS;
    const data: TicketData = {
      u: s.userId,
      r: s.role,
      s: input.subjectId,
      n: input.fileName,
      z: input.size,
      e: exp,
      k: randomBytes(12).toString("base64url"),
    };
    const payload = Buffer.from(JSON.stringify(data)).toString("base64url");
    const direct =
      process.env.API_DIRECT_URL?.replace(/\/+$/, "") ||
      (process.env.RAILWAY_PUBLIC_DOMAIN ? `https://${process.env.RAILWAY_PUBLIC_DOMAIN}` : "");
    return {
      ticket: `${payload}.${sign(payload)}`,
      uploadUrl: direct ? `${direct}/api/tests/ai/upload` : null,
      expiresAt: new Date(exp).toISOString(),
    };
  });

  /** 2-qadam: PDF ni to'g'ridan-to'g'ri yuklash (chipta bilan) → ish yaratiladi */
  app.post(
    "/upload",
    { bodyLimit: AI_PDF_MAX_BYTES + 64 * 1024 },
    async (req, reply): Promise<{ id: string }> => {
      const t = readTicket(req.headers["x-upload-ticket"]);
      if (!t) throw new AppError("UNAUTHORIZED", "Yuklash muddati o'tdi — qaytadan tanlang");
      // Chipta egasi hali ham shu huquqqa egami
      if (t.u) {
        const u = await prisma.user.findUnique({
          where: { id: t.u },
          select: { role: true, active: true },
        });
        if (!u?.active || u.role !== t.r) throw forbidden();
      }
      const s = await staff(t.r, t.u);
      if (s.subjectId && t.s !== s.subjectId) throw forbidden();
      const ct = String(req.headers["content-type"] ?? "")
        .split(";")[0]!
        .trim()
        .toLowerCase();
      const buf = req.body;
      const bad = (msg: string) =>
        new AppError("VALIDATION_ERROR", "Ma'lumotlarda xato bor", { file: msg });
      if (ct !== "application/pdf" || !Buffer.isBuffer(buf)) throw bad("Faqat PDF fayl yuklang");
      if (buf.length !== t.z) throw bad("Fayl to'liq yuklanmadi — qayta urining");
      if (!useTicketOnce(t.k, t.e)) throw new AppError("CONFLICT", "Bu fayl allaqachon yuklangan");
      const check = await checkPdf(buf);
      if (!check.ok)
        throw bad(
          {
            not_pdf: "Bu PDF fayl emas (fayl ichidagi sarlavha mos emas)",
            broken: "PDF fayl buzilgan — boshqa nusxasini yuklang",
            encrypted: "PDF parol bilan himoyalangan — parolsiz nusxasini yuklang",
            empty: "PDF da sahifa yo'q",
          }[check.reason],
        );
      if (check.pages > AI_PDF_MAX_PAGES)
        throw bad(
          `PDF ${AI_PDF_MAX_PAGES} sahifadan ko'p (${check.pages}). Kerakli qismini ajratib yuklang`,
        );
      if ((await usedToday(s)) >= dailyLimit())
        throw new AppError(
          "TOO_MANY_REQUESTS",
          `Bugungi chegara tugadi: kuniga ${dailyLimit()} ta PDF.`,
        );
      const job = await prisma.aiTestJob.create({
        data: {
          createdBy: s.userId,
          role: s.role,
          subjectId: t.s,
          fileName: t.n.replace(/[^\p{L}\p{N} ._()-]/gu, "_").slice(0, 200),
          pdfSize: buf.length,
          pdfPages: check.pages,
          pdfSha256: createHash("sha256").update(buf).digest("hex"),
          pdf: buf,
          status: "topics_queued",
        },
      });
      req.userId = s.userId;
      req.userResolved = true;
      req.role = s.role as typeof req.role;
      await audit(req, "tests.ai.upload", "ai_test_job", job.id, {
        file: job.fileName,
        pages: check.pages,
        sizeKb: Math.round(buf.length / 1024),
      });
      opts.runner.kick();
      reply.code(201);
      return { id: job.id };
    },
  );

  app.get("/jobs", async (req): Promise<{ items: AiJobListItem[] }> => {
    const s = await staffOf(req);
    const rows = await prisma.aiTestJob.findMany({
      where: s.role === "oqituvchi" ? { createdBy: s.userId, subjectId: s.subjectId! } : {},
      orderBy: { createdAt: "desc" },
      take: 20,
      select: JOB_SELECT,
    });
    return { items: await Promise.all(rows.map(listItem)) };
  });

  async function detail(s: Staff, id: string): Promise<AiJobDetail> {
    const j = await loadJob(s, id);
    const drafts =
      j.status === "review" || j.status === "added"
        ? await prisma.aiTestDraft.findMany({
            where: { jobId: id, deleted: false },
            orderBy: { order: "asc" },
          })
        : [];
    return {
      ...(await listItem(j)),
      subjectId: j.subjectId,
      topics: j.topics as AiTopic[],
      selectedTopics: j.selectedTopics as string[],
      error: j.error,
      canRetry: j.status === "failed" && j.failedStage !== null && (await hasPdf(id)),
      costUsd: Math.round(j.costMicroUsd / 10_000) / 100,
      testId: j.testId,
      drafts: drafts.map(draftView),
    };
  }

  app.get("/jobs/:id", async (req) => {
    const { id } = IdParams.parse(req.params);
    return detail(await staffOf(req), id);
  });

  /** Mavzular va son tanlandi → savollar yaratish navbatga */
  app.post("/jobs/:id/generate", async (req) => {
    const s = await staffOf(req);
    const { id } = IdParams.parse(req.params);
    const input = AiGenerateInputSchema.parse(req.body);
    const job = await loadJob(s, id);
    if (job.status !== "topics_ready")
      throw conflict("Bu ish hozir savol yaratish bosqichida emas");
    const known = new Set((job.topics as AiTopic[]).map((t) => t.name));
    const topics = [...new Set(input.topics)];
    if (topics.some((t) => !known.has(t)))
      throw new AppError("VALIDATION_ERROR", "Ma'lumotlarda xato bor", {
        topics: "Mavzu PDF dan topilganlar ichidan tanlanishi kerak",
      });
    if (input.count < topics.length)
      throw new AppError("VALIDATION_ERROR", "Ma'lumotlarda xato bor", {
        count: `Har mavzuga kamida 1 ta: kamida ${topics.length} ta savol`,
      });
    await prisma.aiTestJob.update({
      where: { id },
      data: { status: "gen_queued", selectedTopics: topics, requested: input.count },
    });
    await audit(req, "tests.ai.generate", "ai_test_job", id, {
      count: input.count,
      topics: topics.length,
    });
    opts.runner.kick();
    return detail(s, id);
  });

  /** Xato bo'lgan bosqichni qayta urinish */
  app.post("/jobs/:id/retry", async (req) => {
    const s = await staffOf(req);
    const { id } = IdParams.parse(req.params);
    const job = await loadJob(s, id);
    if (job.status !== "failed" || !job.failedStage) throw conflict("Qayta urinish mumkin emas");
    if (!(await hasPdf(id))) throw conflict("PDF muddati o'tgan — faylni qayta yuklang");
    if (overLimit(`ai-retry:${userKey(s)}`, clientIp(req).ip, 20, 3600_000))
      throw new AppError("TOO_MANY_REQUESTS", "Juda ko'p urinish — birozdan keyin qayta urining");
    await prisma.aiTestJob.update({
      where: { id },
      data: {
        status: job.failedStage === "topics" ? "topics_queued" : "gen_queued",
        error: null,
        failedStage: null,
      },
    });
    opts.runner.kick();
    return detail(s, id);
  });

  async function loadDraft(req: FastifyRequest) {
    const s = await staffOf(req);
    const { id } = IdParams.parse(req.params);
    const d = await prisma.aiTestDraft.findUnique({ where: { id } });
    if (!d || d.deleted) throw notFound("Savol");
    const job = await loadJob(s, d.jobId);
    if (job.status !== "review") throw conflict("Qoralama endi o'zgartirilmaydi");
    return { s, d, job };
  }

  app.patch("/drafts/:id", async (req): Promise<AiDraftQuestion> => {
    const { d } = await loadDraft(req);
    if (d.regenerating) throw conflict("Savol qayta yaratilmoqda — biroz kuting");
    const q = AiDraftUpdateSchema.parse(req.body);
    // Ustoz yuklagan chizmalar — faqat bizning jadvaldan (testga qo'shishda ham tekshiriladi)
    const row = await prisma.aiTestDraft.update({
      where: { id: d.id },
      data: {
        text: q.text,
        type: q.type,
        options: q.options,
        answer: [...new Set(q.answer)].sort().join(","),
        explanation: q.explanation ?? null,
        edited: true,
        unsure: false,
        verifyNote: null,
      },
    });
    return draftView(row);
  });

  app.delete("/drafts/:id", async (req, reply) => {
    const { d } = await loadDraft(req);
    await prisma.aiTestDraft.update({ where: { id: d.id }, data: { deleted: true } });
    return reply.code(204).send();
  });

  app.post("/drafts/:id/regenerate", async (req): Promise<AiDraftQuestion> => {
    const { s, d } = await loadDraft(req);
    if (overLimit(`ai-regen:${userKey(s)}`, clientIp(req).ip, 40, 3600_000))
      throw new AppError("TOO_MANY_REQUESTS", "Juda ko'p qayta yaratish — birozdan keyin urining");
    const row = await prisma.aiTestDraft.update({
      where: { id: d.id },
      data: { regenerating: true },
    });
    opts.runner.kick();
    return draftView(row);
  });

  /**
   * Chizmani almashtirish (ustoz yuklagan rasm belgisi — /tests/images dan) yoki o'chirish.
   * Rasm faqat bizning jadvaldan: belgidagi id test_images da bo'lishi shart.
   */
  app.put("/drafts/:id/diagram", async (req): Promise<AiDraftQuestion> => {
    const { d } = await loadDraft(req);
    if (d.regenerating || d.diagramBusy)
      throw conflict("Savol yoki chizma qayta yaratilmoqda — biroz kuting");
    const { diagram } = AiDraftDiagramSchema.parse(req.body);
    if (diagram) {
      const [id] = imageIds(diagram);
      if (!id || !(await prisma.testImage.count({ where: { id } })))
        throw new AppError("VALIDATION_ERROR", "Ma'lumotlarda xato bor", {
          image: "Rasm topilmadi — qayta yuklang",
        });
    }
    const row = await prisma.aiTestDraft.update({
      where: { id: d.id },
      data: diagram
        ? {
            diagram,
            diagramSource: "upload",
            diagramSpec: Prisma.DbNull,
            needsDiagram: true,
            edited: true,
          }
        : { diagram: null, diagramSource: null, diagramSpec: Prisma.DbNull, edited: true },
    });
    return draftView(row);
  });

  /** Chizmani AI bilan qayta chizish (fon ishida) */
  app.post("/drafts/:id/diagram/redraw", async (req): Promise<AiDraftQuestion> => {
    const { s, d } = await loadDraft(req);
    if (d.regenerating || d.diagramBusy)
      throw conflict("Savol yoki chizma qayta yaratilmoqda — biroz kuting");
    if (overLimit(`ai-redraw:${userKey(s)}`, clientIp(req).ip, 40, 3600_000))
      throw new AppError("TOO_MANY_REQUESTS", "Juda ko'p qayta chizish — birozdan keyin urining");
    const row = await prisma.aiTestDraft.update({
      where: { id: d.id },
      data: { diagramBusy: true },
    });
    opts.runner.kick();
    return draftView(row);
  });

  /** Qoralamani testga qo'shish (yangi test yoki savolsiz/topshirilmagan mavjud test) */
  app.post("/jobs/:id/add", async (req) => {
    const s = await staffOf(req);
    const { id } = IdParams.parse(req.params);
    const input = AiAddToTestSchema.parse(req.body);
    const job = await loadJob(s, id);
    if (job.status !== "review") throw conflict("Bu ish testga qo'shishga tayyor emas");
    const all = await prisma.aiTestDraft.findMany({
      where: { jobId: id, deleted: false },
      orderBy: { order: "asc" },
    });
    // Faqat tanlanganlar (tasdiqlanganlar); berilmasa — hammasi
    const picked = input.ids ? new Set(input.ids) : null;
    const drafts = picked ? all.filter((d) => picked.has(d.id)) : all;
    if (picked && drafts.length !== picked.size) throw notFound("Savol");
    const rest = all.length - drafts.length;
    if (drafts.some((d) => d.regenerating || d.diagramBusy))
      throw conflict("Ba'zi savollar qayta yaratilmoqda — kuting");
    if (!drafts.length) throw conflict("Qo'shiladigan savol qolmadi");
    // Har savol oddiy test qoidalari bilan qayta tekshiriladi
    // Chizma savol matni oxiriga (mavjud test_images ko'rsatish yo'li — yangi yo'l yo'q)
    const withPic = (d: (typeof drafts)[number]) =>
      d.diagram && !d.text.includes(d.diagram) ? `${d.text}\n\n${d.diagram}` : d.text;
    const picIds = [...new Set(drafts.flatMap((d) => imageIds(withPic(d))))];
    if (
      picIds.length &&
      (await prisma.testImage.count({ where: { id: { in: picIds } } })) !== picIds.length
    )
      throw conflict("Ba'zi chizmalar topilmadi — chizmani qayta yuklang");
    const qs = drafts.map((d) =>
      QuestionInputSchema.parse({
        text: withPic(d),
        type: d.type,
        options: d.options,
        answer: d.answer.split(","),
        explanation: d.explanation ?? undefined,
      }),
    );
    const testId = await prisma.$transaction(async (tx) => {
      let target: { id: string; start: number };
      if (input.kind === "new") {
        const t = await tx.test.create({
          data: {
            subjectId: job.subjectId,
            teacherId: s.teacherId,
            topic: input.topic,
            title: input.title,
            minutes: input.minutes,
            published: false,
          },
        });
        target = { id: t.id, start: 0 };
      } else {
        const t = await tx.test.findUnique({
          where: { id: input.testId },
          include: { _count: { select: { questions: true, attempts: true } } },
        });
        if (!t || (s.subjectId && t.subjectId !== s.subjectId)) throw notFound("Test");
        if (t.subjectId !== job.subjectId) throw conflict("Test boshqa fanga tegishli");
        if (t._count.attempts > 0)
          throw conflict("Bu testni o'quvchilar topshirgan — yangi test tanlang");
        if (t._count.questions + qs.length > 100)
          throw conflict("Testda ko'pi bilan 100 ta savol bo'lishi mumkin");
        target = { id: t.id, start: t._count.questions };
      }
      await tx.question.createMany({
        data: qs.map((q, i) => ({
          testId: target.id,
          text: q.text,
          type: q.type,
          options: q.options,
          answer: [...new Set(q.answer)].sort().join(","),
          explanation: q.explanation ?? null,
          order: target.start + i,
        })),
      });
      // Qo'shilganlar qoralamadan chiqariladi; qolganlari bo'lsa ko'rib chiqish davom etadi
      await tx.aiTestDraft.updateMany({
        where: { id: { in: drafts.map((d) => d.id) } },
        data: { deleted: true },
      });
      await tx.aiTestJob.update({
        where: { id },
        data: rest ? { testId: target.id } : { status: "added", testId: target.id, pdf: null },
      });
      return target.id;
    });
    if (!rest && job.geminiFile) await opts.ai.deletePdf(job.geminiFile).catch(() => undefined);
    await audit(req, "tests.ai.add", "test", testId, {
      jobId: id,
      file: job.fileName,
      questions: qs.length,
      kind: input.kind,
    });
    return { testId, questions: qs.length, remaining: rest };
  });

  app.delete("/jobs/:id", async (req, reply) => {
    const s = await staffOf(req);
    const { id } = IdParams.parse(req.params);
    const job = await loadJob(s, id);
    if (job.status === "topics_running" || job.status === "generating")
      throw conflict("AI hozir ishlayapti — tugashini kuting");
    await prisma.aiTestJob.delete({ where: { id } });
    if (job.geminiFile) await opts.ai.deletePdf(job.geminiFile).catch(() => undefined);
    await audit(req, "tests.ai.delete", "ai_test_job", id, { status: job.status });
    return reply.code(204).send();
  });
}
