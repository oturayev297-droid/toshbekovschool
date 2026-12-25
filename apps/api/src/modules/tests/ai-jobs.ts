import { Prisma } from "@prisma/client";
import {
  AI_MAX_TOPICS,
  type AiQuestionOutput,
  type AiTopic,
  type AiVerifyOutput,
  normalizeQuestion,
  splitEvenly,
} from "@toshbekov/shared";
import { budgetExceeded } from "../../ai/config";
import { GeminiError } from "../../ai/gemini";
import {
  type AiCall,
  cleanAiText,
  ensureMath,
  fixBareLatex,
  type PdfRef,
  type PdfTestAi,
} from "../../ai/test-pdf";
import { prisma } from "../../db";
import { createDiagrammer } from "./ai-diagrams";

/**
 * PDF → AI test ishlari uchun fon bajaruvchisi (holat DB'da: ai_test_jobs.status).
 * - Navbatdagi ishni atomik "egallaydi" (FOR UPDATE SKIP LOCKED) — ikki marta bajarilmaydi.
 * - API qayta ishga tushsa, yarim qolgan ishlar navbatga qaytariladi (recover).
 * - Har AI chaqiruvi 3 martagacha qayta uriniladi; oylik va ish bo'yicha xarajat chegarasi tekshiriladi.
 * - Qayta yaratish (bitta savol) — shu bajaruvchida, bitta API nusxasi uchun mo'ljallangan.
 */

export const BATCH_SIZE = 6;
const MAX_TRIES = 3;
/** Gemini fayli shuncha vaqt qolganda qayta yuklanadi */
const FILE_MARGIN_MS = 15 * 60_000;
/** Asl PDF shuncha kundan keyin o'chiriladi (ish tugamagan bo'lsa ham) */
const PDF_KEEP_DAYS = 7;

let retryDelayMs = 2000;
/** Testlar uchun (qayta urinishlar orasidagi kutish) */
export const setAiJobRetryDelay = (ms: number) => {
  retryDelayMs = ms;
};

/** Bitta ish uchun xarajat chegarasi (USD) — env AI_PDF_JOB_MAX_USD, standart 1 */
export function jobCapMicroUsd() {
  const n = Number(process.env.AI_PDF_JOB_MAX_USD);
  return Math.round((Number.isFinite(n) && n > 0 ? n : 1) * 1_000_000);
}

/** Foydalanuvchiga ko'rsatiladigan xato (o'zbekcha) */
export class JobError extends Error {
  constructor(
    message: string,
    public retryable = true,
  ) {
    super(message);
  }
}

export const MSG = {
  busy: "AI hozir band (so'rovlar ko'p). Birozdan keyin «Qayta urinish» ni bosing.",
  key: "AI kaliti sozlanmagan yoki noto'g'ri — direktorga murojaat qiling.",
  unreadable: "AI PDF faylni o'qiy olmadi. Boshqa (matnli, aniq) PDF bilan urinib ko'ring.",
  down: "AI xizmati vaqtincha ishlamayapti. «Qayta urinish» ni bosing.",
  blocked: "AI bu materialni qayta ishlashdan bosh tortdi (xavfsizlik filtri).",
  invalid: "AI javobi noto'g'ri formatda keldi (3 marta urinildi). «Qayta urinish» ni bosing.",
  budget: "Oylik AI xarajat chegarasi tugadi. Keyingi oy yoki chegarani oshirgandan keyin urining.",
  jobCap: "Bu ish uchun AI xarajat chegarasi tugadi — tayyor savollar saqlandi.",
  noTopics: "PDF da o'quv mavzulari topilmadi. Bu darslik yoki o'quv materialimi?",
  pdfGone: "PDF muddati o'tgan (7 kun). Faylni qayta yuklang.",
  noQuestions: "AI savol yarata olmadi. «Qayta urinish» ni bosing yoki boshqa mavzu tanlang.",
  partial: (have: number, want: number) =>
    `AI ${want} ta o'rniga ${have} ta savol yarata oldi (materialda yetarli mazmun yo'q bo'lishi mumkin).`,
};

function geminiMessage(e: unknown): JobError {
  if (e instanceof JobError) return e;
  if (e instanceof GeminiError) {
    if (e.status === 429) return new JobError(MSG.busy);
    if (e.status === 401 || e.status === 403) return new JobError(MSG.key, false);
    if (e.status === 400 || e.status === 413 || e.status === 422)
      return new JobError(MSG.unreadable);
  }
  return new JobError(MSG.down);
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export type AiRunner = {
  /** Navbatni ishga tushirish (kutmaydi) */
  kick(): void;
  /** Navbat bo'shaguncha kutish (testlar uchun) */
  drain(): Promise<void>;
  /** Yarim qolgan ishlarni navbatga qaytarish (API ishga tushganda) */
  recover(): Promise<void>;
};

export function createAiRunner(ai: PdfTestAi, log: (msg: string) => void): AiRunner {
  let running: Promise<void> | null = null;
  let dirty = false;

  /** AI chaqiruvi: qayta urinish, xarajatni ishga yozish, chegaralar */
  async function call<T>(jobId: string, fn: () => Promise<AiCall<T>>): Promise<T> {
    let last: JobError = new JobError(MSG.invalid);
    for (let i = 0; i < MAX_TRIES; i++) {
      if (i) await sleep(retryDelayMs * i);
      if (await budgetExceeded()) throw new JobError(MSG.budget, false);
      const job = await prisma.aiTestJob.findUniqueOrThrow({
        where: { id: jobId },
        select: { costMicroUsd: true },
      });
      if (job.costMicroUsd >= jobCapMicroUsd()) throw new JobError(MSG.jobCap, false);
      try {
        const r = await fn();
        // Xom javob diagnostikasi (finishReason, uzunlik, parse/sxema xatolari) — savol matnisiz
        if (r.diag) log(`[ai-test] ${jobId.slice(0, 8)} ${r.diag}`.slice(0, 1200));
        if (r.costMicroUsd)
          await prisma.aiTestJob.update({
            where: { id: jobId },
            data: { costMicroUsd: { increment: r.costMicroUsd } },
          });
        if (r.data !== null) return r.data;
        if (r.problem === "blocked") throw new JobError(MSG.blocked, false);
        last = new JobError(MSG.invalid);
      } catch (e) {
        last = geminiMessage(e);
        if (!last.retryable) throw last;
      }
    }
    throw last;
  }

  const diagrammer = createDiagrammer(ai, call, log);

  /** Gemini'dagi PDF nusxasi (muddati tugasa — DB'dagi asl fayldan qayta yuklanadi) */
  async function pdfRef(jobId: string): Promise<PdfRef> {
    const job = await prisma.aiTestJob.findUniqueOrThrow({
      where: { id: jobId },
      select: { geminiFile: true, geminiFileUri: true, geminiFileExp: true, fileName: true },
    });
    if (job.geminiFileUri && job.geminiFileExp && +job.geminiFileExp - Date.now() > FILE_MARGIN_MS)
      return { uri: job.geminiFileUri };
    const row = await prisma.aiTestJob.findUniqueOrThrow({
      where: { id: jobId },
      select: { pdf: true },
    });
    if (!row.pdf) throw new JobError(MSG.pdfGone, false);
    let file;
    try {
      file = await ai.uploadPdf(Buffer.from(row.pdf), job.fileName);
    } catch (e) {
      throw geminiMessage(e);
    }
    await prisma.aiTestJob.update({
      where: { id: jobId },
      data: { geminiFile: file.name, geminiFileUri: file.uri, geminiFileExp: file.expiresAt },
    });
    return { uri: file.uri };
  }

  async function subjectName(jobId: string) {
    const j = await prisma.aiTestJob.findUniqueOrThrow({
      where: { id: jobId },
      select: { subject: { select: { name: true } } },
    });
    return j.subject.name;
  }

  async function doTopics(jobId: string) {
    const file = await pdfRef(jobId);
    const subject = await subjectName(jobId);
    const out = await call(jobId, () => ai.topics(file, subject));
    const seen = new Set<string>();
    const topics: AiTopic[] = [];
    for (const t of out.topics) {
      const name = cleanAiText(t.name).replace(/\s+/g, " ").slice(0, 120);
      if (name.length < 2 || seen.has(name.toLowerCase())) continue;
      seen.add(name.toLowerCase());
      topics.push({
        name,
        summary: cleanAiText(t.summary).slice(0, 300),
        pages: cleanAiText(t.pages).slice(0, 40),
      });
      if (topics.length >= AI_MAX_TOPICS) break;
    }
    if (!out.suitable || topics.length === 0) throw new JobError(MSG.noTopics, false);
    await prisma.aiTestJob.update({
      where: { id: jobId },
      data: { status: "topics_ready", topics, error: null, failedStage: null },
    });
  }

  /** AI savolini tozalash → DB yozuvi (yaroqsiz bo'lsa null) */
  function toDraft(q: AiQuestionOutput) {
    const text = fixBareLatex(cleanAiText(q.text));
    const options = q.options.map((o) => ensureMath(cleanAiText(o)));
    if (text.length < 3 || options.some((o) => !o)) return null;
    if (new Set(options.map((o) => o.toLowerCase())).size !== options.length) return null;
    return {
      text,
      type: q.type,
      options,
      answer: [...new Set(q.answer)].sort((a, b) => a - b).join(","),
      explanation: fixBareLatex(cleanAiText(q.explanation ?? "")) || null,
      needsDiagram: !!q.needsDiagram,
      diagramNote: q.needsDiagram ? cleanAiText(q.diagramNote ?? "") || null : null,
      difficulty: q.difficulty ?? null,
      sourcePage: q.sourcePage ?? null,
      label: cleanAiText(q.label ?? "").slice(0, 20) || null,
      groupKey: cleanAiText(q.groupId ?? "").slice(0, 40) || null,
    };
  }

  /** Dublikatlarni olib tashlash: shu ishdagi mavjudlar va bo'lakning o'zi ichida */
  function unique<T extends { text: string; options: string[] }>(list: T[], existing: string[]) {
    const seen = new Set(existing.map(normalizeQuestion));
    return list.filter((d) => {
      // Matn bir xil, lekin variantlar boshqa bo'lsa ham — takror (umumiy shartli guruhlar
      // matni farq qiladi, chunki band raqami va savol qismi turlicha)
      const k = normalizeQuestion(d.text);
      if (!k || seen.has(k)) return false;
      seen.add(k);
      return true;
    });
  }

  type Draft = NonNullable<ReturnType<typeof toDraft>>;

  /** Ikkinchi AI o'tishi: javoblarni mustaqil tekshirish → ishonchsizlarni belgilash */
  async function verify(jobId: string, subject: string, drafts: Draft[]) {
    let res: AiVerifyOutput | null = null;
    try {
      res = await call(jobId, () =>
        ai.verify({
          subject,
          questions: drafts.map((d) => ({
            text: d.text,
            options: d.options,
            marked: d.answer.split(",").map(Number),
          })),
        }),
      );
    } catch (e) {
      // Chegara tugasa — ish to'xtaydi; boshqa xatoda savollar "tekshirilmagan" deb saqlanadi
      if (e instanceof JobError && (e.message === MSG.budget || e.message === MSG.jobCap)) throw e;
    }
    const L = "ABCDEF";
    return drafts.map((d, i) => {
      const r = res?.results.find((x) => x.index === i);
      if (!r)
        return {
          ...d,
          unsure: true,
          verifyNote: "AI tekshiruvi natija bermadi — o'zingiz tekshiring",
        };
      // Ko'r tekshiruv: tekshiruvchi o'zi yechgan javob belgilangan javob bilan solishtiriladi
      const marked = d.answer
        .split(",")
        .map(Number)
        .sort((a, b) => a - b);
      const found = [...new Set(r.answer)].sort((a, b) => a - b);
      const correct = found.length > 0 && found.join(",") === marked.join(",");
      const unsure = !correct || !r.confident;
      const alt =
        // Taklif faqat tekshiruvchi o'z yechimiga ishonsa (aks holda chalg'itadi)
        !correct && r.confident && r.answer.length
          ? `Tekshiruvchi taklifi: ${r.answer.map((a) => L[a] ?? "?").join(", ")}. `
          : "";
      return {
        ...d,
        unsure,
        verifyNote: unsure ? `${alt}${cleanAiText(r.note)}`.trim().slice(0, 500) || null : null,
      };
    });
  }

  async function doGenerate(jobId: string) {
    const job = await prisma.aiTestJob.findUniqueOrThrow({ where: { id: jobId } });
    const topics = job.selectedTopics as string[];
    const targets = splitEvenly(job.requested, topics.length);
    const subject = await subjectName(jobId);
    const file = await pdfRef(jobId);
    let order = await prisma.aiTestDraft.count({ where: { jobId } });
    let lastErr: JobError | null = null;
    const total = () => prisma.aiTestDraft.count({ where: { jobId } });

    /** Mavzu bo'yicha `target` gacha yaratish. Yaroqsiz partiya ishni yiqitmaydi — qayta so'raladi */
    async function fill(topic: string, target: number, maxRounds: number) {
      for (let rounds = 0; rounds < maxRounds; rounds++) {
        const have = await prisma.aiTestDraft.count({ where: { jobId, topic } });
        const need = target - have;
        if (need <= 0) return;
        const avoid = (
          await prisma.aiTestDraft.findMany({ where: { jobId }, select: { text: true } })
        ).map((d) => d.text);
        const batch = Math.min(BATCH_SIZE, need);
        let qs: AiQuestionOutput[];
        try {
          qs = await call(jobId, () => ai.questions(file, { subject, topic, count: batch, avoid }));
        } catch (e) {
          // Faqat "noto'g'ri format" (3 urinishdan keyin) — keyingi aylanishda qayta so'raladi;
          // byudjet, xavfsizlik filtri, kalit va h.k. — ishni to'xtatadi
          if (e instanceof JobError && e.message === MSG.invalid) {
            lastErr = e;
            continue;
          }
          throw e;
        }
        const drafts = unique(
          qs.map(toDraft).filter((d): d is Draft => d !== null),
          avoid,
        ).slice(0, batch);
        if (!drafts.length) continue;
        const checked = await verify(jobId, subject, drafts);
        // Chizma kerak bo'lganlariga chizma (xato bo'lsa — chizmasiz, «chizma kerak» belgisi bilan)
        const pics = await diagrammer.attach(jobId, subject, checked, job.createdBy);
        await prisma.$transaction([
          prisma.aiTestDraft.createMany({
            data: checked.map((d, i) => ({ ...d, ...pics[i], jobId, topic, order: order++ })),
          }),
          prisma.aiTestJob.update({
            where: { id: jobId },
            data: { generated: { increment: checked.length } },
          }),
        ]);
      }
    }

    try {
      // 1) har mavzu o'z ulushigacha (bo'laklar soni + 3 qo'shimcha urinish)
      for (const [ti, topic] of topics.entries()) {
        const t = targets[ti] ?? 0;
        await fill(topic, t, Math.ceil(t / BATCH_SIZE) + 3);
      }
      // 2) aniq N: yetishmagani mavzular bo'ylab navbat bilan to'ldiriladi
      for (let k = 0, n = await total(); n < job.requested && k < topics.length + 4; k++) {
        const topic = topics[k % topics.length]!;
        const have = await prisma.aiTestDraft.count({ where: { jobId, topic } });
        await fill(topic, have + Math.min(BATCH_SIZE, job.requested - n), 2);
        n = await total();
      }
      const have = await total();
      if (have < job.requested) {
        if (!have) throw lastErr ?? new JobError(MSG.noQuestions);
        await prisma.aiTestJob.update({
          where: { id: jobId },
          data: { status: "review", error: MSG.partial(have, job.requested), failedStage: null },
        });
        return;
      }
    } catch (e) {
      // Xarajat chegarasi: tayyor savollar bilan ko'rib chiqishga o'tiladi
      const have = await total();
      if (e instanceof JobError && e.message === MSG.jobCap && have > 0) {
        await prisma.aiTestJob.update({
          where: { id: jobId },
          data: { status: "review", error: MSG.jobCap, failedStage: null },
        });
        return;
      }
      throw e;
    }
    await prisma.aiTestJob.update({
      where: { id: jobId },
      data: { status: "review", error: null, failedStage: null },
    });
  }

  async function doRegen(draftId: string) {
    const d = await prisma.aiTestDraft.findUniqueOrThrow({ where: { id: draftId } });
    try {
      const subject = await subjectName(d.jobId);
      const file = await pdfRef(d.jobId);
      const avoid = (
        await prisma.aiTestDraft.findMany({ where: { jobId: d.jobId }, select: { text: true } })
      ).map((x) => x.text);
      const qs = await call(d.jobId, () =>
        ai.questions(file, { subject, topic: d.topic, count: 1, avoid }),
      );
      const others = avoid.filter((t) => t !== d.text);
      const [draft] = unique(
        qs.map(toDraft).filter((x): x is Draft => x !== null),
        others,
      );
      if (!draft) throw new JobError(MSG.noQuestions);
      const [checked] = await verify(d.jobId, subject, [draft]);
      const job = await prisma.aiTestJob.findUniqueOrThrow({
        where: { id: d.jobId },
        select: { createdBy: true },
      });
      const [pic] = await diagrammer.attach(d.jobId, subject, [checked!], job.createdBy);
      await prisma.aiTestDraft.update({
        where: { id: draftId },
        data: {
          ...checked!,
          diagram: pic?.diagram ?? null,
          diagramSource: pic?.diagramSource ?? null,
          diagramSpec: pic?.diagramSpec ?? Prisma.DbNull,
          edited: false,
          deleted: false,
          regenerating: false,
        },
      });
    } catch (e) {
      const msg = e instanceof JobError ? e.message : MSG.down;
      await prisma.aiTestDraft.update({
        where: { id: draftId },
        data: { regenerating: false, verifyNote: `Qayta yaratib bo'lmadi: ${msg}` },
      });
    }
  }

  /** Ustoz «Qayta chizish» ni bosdi: joriy matn bo'yicha chizma qayta yaratiladi */
  async function doRedraw(draftId: string) {
    const d = await prisma.aiTestDraft.findUniqueOrThrow({
      where: { id: draftId },
      include: { job: { select: { createdBy: true } } },
    });
    try {
      const subject = await subjectName(d.jobId);
      // Guruh bo'yicha qayta ishlatmaslik uchun groupKey berilmaydi — shu savolga yangi chizma
      const [pic] = await diagrammer.attach(
        d.jobId,
        subject,
        [
          {
            text: d.text,
            options: d.options as string[],
            explanation: d.explanation,
            needsDiagram: true,
            diagramNote: d.diagramNote,
            sourcePage: d.sourcePage,
            label: d.label,
            groupKey: null,
          },
        ],
        d.job.createdBy,
      );
      await prisma.aiTestDraft.update({
        where: { id: draftId },
        data: pic?.diagram
          ? {
              diagram: pic.diagram,
              diagramSource: pic.diagramSource,
              diagramSpec: pic.diagramSpec ?? Prisma.DbNull,
              needsDiagram: true,
              diagramBusy: false,
            }
          : { diagramBusy: false },
      });
    } catch (e) {
      log(`[ai-test] qayta chizish xatosi: ${(e as Error)?.name ?? "?"}`);
      await prisma.aiTestDraft.update({ where: { id: draftId }, data: { diagramBusy: false } });
    }
  }

  /** Navbatdan bittasini atomik egallash */
  async function claim(from: string, to: string): Promise<string | null> {
    const rows = await prisma.$queryRaw<{ id: string }[]>`
      UPDATE "ai_test_jobs" SET "status" = ${to}, "updatedAt" = now()
      WHERE "id" = (
        SELECT "id" FROM "ai_test_jobs" WHERE "status" = ${from}
        ORDER BY "createdAt" LIMIT 1 FOR UPDATE SKIP LOCKED
      )
      RETURNING "id"`;
    return rows[0]?.id ?? null;
  }

  async function fail(jobId: string, stage: "topics" | "generate", e: unknown) {
    const err = geminiMessage(e);
    if (!(e instanceof JobError)) log(`[ai-test] ${stage} xatosi: ${(e as Error)?.name ?? "?"}`);
    await prisma.aiTestJob.update({
      where: { id: jobId },
      data: { status: "failed", failedStage: stage, error: err.message },
    });
  }

  async function step(): Promise<boolean> {
    const t = await claim("topics_queued", "topics_running");
    if (t) {
      await doTopics(t).catch((e) => fail(t, "topics", e));
      return true;
    }
    const g = await claim("gen_queued", "generating");
    if (g) {
      await doGenerate(g).catch((e) => fail(g, "generate", e));
      return true;
    }
    const r = await prisma.aiTestDraft.findFirst({
      where: { regenerating: true, job: { status: "review" } },
      select: { id: true },
    });
    if (r) {
      await doRegen(r.id);
      return true;
    }
    const dr = await prisma.aiTestDraft.findFirst({
      where: { diagramBusy: true, job: { status: "review" } },
      select: { id: true },
    });
    if (dr) {
      await doRedraw(dr.id);
      return true;
    }
    return false;
  }

  async function cleanup() {
    const old = new Date(Date.now() - PDF_KEEP_DAYS * 86_400_000);
    await prisma.aiTestJob.updateMany({
      where: { createdAt: { lt: old }, pdf: { not: null } },
      data: { pdf: null },
    });
  }

  const loop = async () => {
    try {
      await cleanup();
      do {
        dirty = false;
        while (await step());
      } while (dirty);
    } catch (e) {
      log(`[ai-test] bajaruvchi xatosi: ${(e as Error)?.name ?? "?"}`);
    } finally {
      running = null;
    }
  };

  return {
    kick() {
      dirty = true;
      if (!running) running = loop();
    },
    async drain() {
      this.kick();
      while (running) await running;
    },
    async recover() {
      await prisma.aiTestJob.updateMany({
        where: { status: "topics_running" },
        data: { status: "topics_queued" },
      });
      await prisma.aiTestJob.updateMany({
        where: { status: "generating" },
        data: { status: "gen_queued" },
      });
    },
  };
}

export type JobRow = Prisma.AiTestJobGetPayload<{
  include: { subject: { select: { name: true } } };
}>;
