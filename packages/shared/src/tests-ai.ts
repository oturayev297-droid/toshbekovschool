import { z } from "zod";
import { IMAGE_TOKEN_RE, QuestionInputSchema } from "./tests";
import type { DiagramSource } from "./tests-diagram";

/**
 * PDF dan AI bilan test tuzish (Test moduli 2-bosqich).
 * Oqim: PDF yuklash → AI mavzularni topadi → ustoz mavzu va savol sonini tanlaydi →
 * fon ishida savollar (15–20 talik bo'laklar) yaratiladi va ikkinchi AI o'tishi bilan tekshiriladi →
 * QORALAMA ko'rib chiqiladi → «Testga qo'shish».
 */

/** PDF cheklovlari (server ham, brauzer ham tekshiradi) */
export const AI_PDF_MAX_BYTES = 20 * 1024 * 1024;
export const AI_PDF_MAX_PAGES = 100;
/** Bitta ishdagi savollar soni chegarasi */
export const AI_MAX_QUESTIONS = 100;
export const AI_QUESTION_PRESETS = [20, 40, 60] as const;
export const AI_DEFAULT_QUESTIONS = 60;
export const AI_DIFFICULTIES = ["oson", "orta", "qiyin"] as const;
export type AiDifficulty = (typeof AI_DIFFICULTIES)[number];
/** Mavzular soni chegarasi (AI ko'p qaytarsa — qisqartiriladi) */
export const AI_MAX_TOPICS = 30;

export const AI_JOB_STATUSES = [
  /** PDF qabul qilindi, mavzular navbatda */
  "topics_queued",
  "topics_running",
  /** Ustoz mavzu va son tanlaydi */
  "topics_ready",
  "gen_queued",
  "generating",
  /** Qoralama tayyor — ko'rib chiqish */
  "review",
  /** Testga qo'shildi */
  "added",
  "failed",
] as const;
export type AiJobStatus = (typeof AI_JOB_STATUSES)[number];

export type AiTopic = { name: string; summary: string; pages: string };

export type AiJobListItem = {
  id: string;
  fileName: string;
  subject: string;
  status: AiJobStatus;
  pages: number;
  requested: number;
  generated: number;
  createdBy: string | null;
  createdAt: string;
};

export type AiDraftQuestion = {
  id: string;
  topic: string;
  text: string;
  type: "single" | "multi";
  options: string[];
  answer: string[];
  explanation: string | null;
  /** AI tekshiruvi ishonchsiz deb topdi — ustoz albatta ko'rsin */
  unsure: boolean;
  /** Tekshiruvchi izohi (masalan, boshqa javobni taklif qildi) */
  verifyNote: string | null;
  /** Savol chizmaga tayanadi (AI belgiladi) */
  needsDiagram: boolean;
  diagramNote: string | null;
  /** Chizma belgisi (token) — testga qo'shilganda savol matni oxiriga qo'yiladi */
  diagram: string | null;
  diagramSource: DiagramSource | null;
  /** Chizma qayta chizilmoqda */
  diagramBusy: boolean;
  /**
   * «Chizma tekshirilsin»: chizma kerak, lekin yo'q, PDF dan kesilgan (sonlari yangi savolga
   * mos kelmasligi mumkin) yoki AI yozgan SVG — ustoz albatta ko'rsin
   */
  diagramCheck: boolean;
  /** Ustoz tahrirlagan */
  edited: boolean;
  difficulty: AiDifficulty | null;
  /** PDF dagi manba sahifa */
  sourcePage: number | null;
  /** PDF dagi band (masalan "36 a", "33") */
  label: string | null;
  /** Qayta yaratish navbatda */
  regenerating: boolean;
};

export type AiJobDetail = AiJobListItem & {
  subjectId: string;
  topics: AiTopic[];
  selectedTopics: string[];
  error: string | null;
  /** Qaysi bosqichda xato: qayta urinish shu bosqichdan */
  canRetry: boolean;
  costUsd: number;
  testId: string | null;
  drafts: AiDraftQuestion[];
};

export type AiUsageInfo = {
  todayUsed: number;
  dailyLimit: number;
  monthSpendUsd: number;
  monthBudgetUsd: number | null;
  configured: boolean;
  imagesMb: number;
  maxPages: number;
  maxMb: number;
};

export const AiUploadTicketInputSchema = z.object({
  subjectId: z.string({ required_error: "Fan tanlanmagan" }).uuid("Fan tanlanmagan"),
  fileName: z.string().trim().min(1, "Fayl tanlanmagan").max(200),
  size: z.coerce
    .number()
    .int()
    .min(1, "Fayl bo'sh")
    .max(AI_PDF_MAX_BYTES, "PDF 20 MB dan katta bo'lmasin"),
});
export type AiUploadTicketInput = z.infer<typeof AiUploadTicketInputSchema>;
/** uploadUrl null — joriy API manzili (dev) */
export type AiUploadTicket = { ticket: string; uploadUrl: string | null; expiresAt: string };

export const AiGenerateInputSchema = z.object({
  topics: z
    .array(z.string().trim().min(1).max(200))
    .min(1, "Kamida bitta mavzu tanlang")
    .max(AI_MAX_TOPICS),
  count: z.coerce
    .number({ invalid_type_error: "Savollar sonini kiriting" })
    .int("Butun son kiriting")
    .min(1, "Kamida 1 ta savol")
    .max(AI_MAX_QUESTIONS, `Ko'pi bilan ${AI_MAX_QUESTIONS} ta savol`),
});
export type AiGenerateInput = z.infer<typeof AiGenerateInputSchema>;

/** Qoralama savolni tahrirlash — oddiy savol qoidalari (faqat single/multi) */
export const AiDraftUpdateSchema = QuestionInputSchema.innerType()
  .extend({ type: z.enum(["single", "multi"]) })
  .superRefine((q, ctx) => {
    const r = QuestionInputSchema.safeParse(q);
    if (!r.success) for (const i of r.error.issues) ctx.addIssue(i);
  });
export type AiDraftUpdate = z.infer<typeof AiDraftUpdateSchema>;

/** Qoralama chizmasini almashtirish (yuklangan rasm belgisi) yoki o'chirish (null) */
export const AiDraftDiagramSchema = z.object({
  diagram: z
    .string()
    .trim()
    .max(300)
    .refine((s) => new RegExp(`^${IMAGE_TOKEN_RE.source}$`).test(s), "Chizma belgisi noto'g'ri")
    .nullable(),
});
export type AiDraftDiagram = z.infer<typeof AiDraftDiagramSchema>;

/** ids — faqat tanlangan savollar (berilmasa — hammasi) */
const AddIds = z.array(z.string().uuid()).min(1, "Kamida bitta savol tanlang").max(100).optional();
export const AiAddToTestSchema = z.discriminatedUnion("kind", [
  z.object({
    kind: z.literal("new"),
    title: z.string().trim().min(2, "Test nomi kiritilmagan").max(160, "Nom juda uzun"),
    topic: z.string().trim().min(2, "Mavzu kiritilmagan").max(120, "Mavzu juda uzun"),
    minutes: z.coerce.number().int().min(1, "Kamida 1 daqiqa").max(180, "Ko'pi bilan 180 daqiqa"),
    ids: AddIds,
  }),
  z.object({
    kind: z.literal("existing"),
    testId: z.string().uuid("Test tanlanmagan"),
    ids: AddIds,
  }),
]);
export type AiAddToTest = z.infer<typeof AiAddToTestSchema>;

/** Savollarni teng taqsimlash: 40 ta / 3 mavzu → [14, 13, 13] */
export function splitEvenly(count: number, parts: number): number[] {
  if (parts <= 0) return [];
  const base = Math.floor(count / parts);
  return Array.from({ length: parts }, (_, i) => base + (i < count % parts ? 1 : 0));
}

// ---------- AI javoblari (server tekshiradi; AI matni ishonchsiz ma'lumot) ----------

const aiText = (max: number) => z.string().trim().min(1).max(max);

export const AiTopicsOutputSchema = z.object({
  /** PDF test/darslik materiali emasmi (masalan, bo'sh yoki boshqa narsa) */
  suitable: z.boolean(),
  topics: z
    .array(
      z.object({
        name: aiText(200),
        summary: z
          .string()
          .trim()
          .default("")
          .transform((s) => s.slice(0, 400)),
        pages: z.coerce
          .string()
          .trim()
          .default("")
          .transform((s) => s.slice(0, 60)),
      }),
    )
    .max(60),
});
export type AiTopicsOutput = z.infer<typeof AiTopicsOutputSchema>;

/** Uzun matn sxemadan yiqitmaydi — qisqartiriladi */
const clipped = (max: number) =>
  z
    .string()
    .trim()
    .default("")
    .transform((s) => s.slice(0, max));
/** "true"/"false" satr ham qabul qilinadi */
const looseBool = z.preprocess(
  (v) => (v === "true" ? true : v === "false" ? false : v),
  z.boolean().default(false),
);

export const AiQuestionOutputSchema = z
  .object({
    text: aiText(4000),
    /** Har doim bitta to'g'ri javob (mavjud A–D tizimi) */
    type: z.literal("single").catch("single").default("single"),
    options: z.array(aiText(1000)).length(4),
    /** To'g'ri variant indeksi (0 dan) — bitta; `2` yoki `"2"` ham `[2]` deb olinadi */
    answer: z.preprocess(
      (v) => (Array.isArray(v) ? v : v === undefined || v === null ? v : [v]),
      z.array(z.coerce.number().int().min(0).max(3)).length(1),
    ),
    explanation: clipped(2000),
    difficulty: z.enum(AI_DIFFICULTIES).catch("orta"),
    sourcePage: z.coerce.number().int().min(1).max(2000).nullable().catch(null).default(null),
    /** PDF dagi band: "36 a", "33" */
    label: z.coerce.string().trim().max(20).catch("").default(""),
    /** Umumiy shartli guruh (bitta chizma bir nechta savolga) */
    groupId: z.coerce.string().trim().max(40).catch("").default(""),
    needsDiagram: looseBool,
    diagramNote: clipped(600),
  })
  .refine(
    (q) => new Set(q.options.map((o) => o.toLowerCase())).size === q.options.length,
    "duplicate options",
  );
export type AiQuestionOutput = z.infer<typeof AiQuestionOutputSchema>;

/** Dublikatni aniqlash uchun savol matnini soddalashtirish */
export const normalizeQuestion = (s: string) =>
  s
    .toLowerCase()
    .replace(/\\(?:left|right|displaystyle|,|;|!)/g, "")
    .replace(/[\s${}.,:;!?()[\]"'`«»—–-]+/g, "");

export const AiVerifyOutputSchema = z.object({
  results: z.array(
    z.object({
      index: z.number().int().min(0),
      /** Tekshiruvchining qisqa yechimi (javobdan oldin yoziladi — aniqlik uchun) */
      work: z
        .string()
        .default("")
        .transform((s) => s.slice(0, 2000)),
      /** Eski maydon — e'tiborga olinmaydi: server o'zi `answer` ni belgilangan javob bilan solishtiradi */
      correct: z.boolean().optional(),
      /** Tekshiruvchi ishonchi */
      confident: z.boolean(),
      /** Tekshiruvchi topgan to'g'ri javob(lar) */
      answer: z.array(z.number().int().min(0).max(5)).max(6).default([]),
      note: z
        .string()
        .trim()
        .default("")
        .transform((s) => s.slice(0, 400)),
    }),
  ),
});
export type AiVerifyOutput = z.infer<typeof AiVerifyOutputSchema>;
