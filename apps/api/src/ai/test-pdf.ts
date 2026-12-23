import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import {
  type AiQuestionOutput,
  AiQuestionOutputSchema,
  type AiTopicsOutput,
  AiTopicsOutputSchema,
  type AiVerifyOutput,
  AiVerifyOutputSchema,
  IMAGE_TOKEN_RE,
} from "@toshbekov/shared";
import { aiModel, recordUsage } from "./config";
import {
  type GeminiFile,
  type GeminiResult,
  geminiDeleteFile,
  geminiGenerate,
  geminiUploadFile,
} from "./gemini";

/**
 * PDF dan test tuzish uchun AI qatlami. Testlarda soxta (mock) bilan almashtiriladi —
 * haqiqiy API chaqirilmaydi. Har chaqiruv narxi qaytariladi (ish chegarasi uchun).
 */
export type AiCall<T> = {
  data: T | null;
  costMicroUsd: number;
  /** null data sababi: blocked — xavfsizlik filtri, invalid — sxemaga mos emas */
  problem?: "blocked" | "invalid";
};

export type PdfRef = { uri: string };

export interface PdfTestAi {
  uploadPdf(pdf: Buffer, displayName: string): Promise<GeminiFile>;
  deletePdf(name: string): Promise<void>;
  topics(file: PdfRef, subject: string): Promise<AiCall<AiTopicsOutput>>;
  questions(
    file: PdfRef,
    p: { subject: string; topic: string; count: number; avoid: string[] },
  ): Promise<AiCall<AiQuestionOutput[]>>;
  verify(p: {
    subject: string;
    /** `marked` faqat server/sinov uchun — modelga yuborilmaydi (ko'r tekshiruv) */
    questions: { text: string; options: string[]; marked: number[] }[];
  }): Promise<AiCall<AiVerifyOutput>>;
}

// ---------------- AI matnini tozalash ----------------

/** Xavfli HTML teglar (matn sifatida ham ko'rsatilmaydi) */
const HTML_TAG_RE =
  /<\/?(?:script|style|iframe|frame|object|embed|link|meta|base|form|input|button|textarea|select|svg|math|img|video|audio|source|a|div|span|p|br|hr|b|i|u|em|strong|font|table|tr|td|th|ul|ol|li|h[1-6]|html|head|body)\b[^>]*>/gi;
/** Ko'rinmas/boshqaruv belgilari (yangi qator va tabdan tashqari) */
const CONTROL_RE =
  // eslint-disable-next-line no-control-regex
  /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F\u200B-\u200F\u202A-\u202E\u2060-\u2064\uFEFF]/g;

/**
 * AI qaytargan matn — ishonchsiz: HTML teglar, rasm belgilari (begona rasmga havola), javascript:
 * va ko'rinmas belgilar olib tashlanadi. Formula ($...$) va jadval saqlanadi.
 */
export function cleanAiText(s: string): string {
  // Formula ($...$, $$...$$) ichidagi `<`, `>` teg emas — HTML faqat formuladan tashqarida tozalanadi
  const parts = s.replace(CONTROL_RE, "").split(/(\$\$[\s\S]*?\$\$|\$[^$\n]+\$)/);
  return parts
    .map((p, i) => (i % 2 ? p : p.replace(HTML_TAG_RE, "")))
    .join("")
    .replace(new RegExp(IMAGE_TOKEN_RE.source, "g"), "")
    .replace(/!\[[^\]]*\]\([^)]*\)/g, "")
    .replace(/\b(?:javascript|vbscript|data)\s*:/gi, "")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

/**
 * Variant `$` siz LaTeX bilan kelsa (masalan `\frac{7}{15}`), butunlay formula sifatida o'raladi —
 * aks holda o'quvchiga xom buyruq ko'rinadi. Faqat qisqa variantlar uchun.
 */
export function ensureMath(s: string): string {
  if (s.includes("$") || !/\\[a-zA-Z]+|\^\{|_\{/.test(s)) return s;
  return `$${s}$`;
}

/** Matndagi formuladan tashqarida qolgan LaTeX buyruqlari (`\\dots`, `\\frac{1}{2}`) `$...$` ga olinadi. */
export function fixBareLatex(s: string): string {
  return s
    .split(/(\$\$[\s\S]*?\$\$|\$[^$\n]+\$)/)
    .map((p, i) => (i % 2 ? p : p.replace(/\\[a-zA-Z]+(?:\{[^{}$]*\}){0,2}/g, (m) => `$${m}$`)))
    .join("");
}

// ---------------- Promptlar ----------------

function promptsDir() {
  for (const p of [
    resolve(process.cwd(), "src/ai/prompts"),
    resolve(process.cwd(), "apps/api/src/ai/prompts"),
  ])
    if (existsSync(p)) return p;
  throw new Error("AI prompt fayllari topilmadi (src/ai/prompts)");
}
const cache = new Map<string, string>();
function prompt(name: string, subject: string) {
  let text = cache.get(name);
  if (text === undefined) {
    text = readFileSync(resolve(promptsDir(), `${name}.md`), "utf8");
    cache.set(name, text);
  }
  const base = cache.get("_u") ?? readFileSync(resolve(promptsDir(), "test-pdf-umumiy.md"), "utf8");
  cache.set("_u", base);
  return `${text}\n\n${base}`.replaceAll("{{subject}}", subject.slice(0, 80));
}

// ---------------- Gemini ----------------

function parseJson(r: GeminiResult): unknown {
  if (r.blocked || r.truncated || !r.text) return undefined;
  try {
    return JSON.parse(r.text.replace(/^```(?:json)?\s*|\s*```$/g, ""));
  } catch {
    return undefined;
  }
}

const PDF = (f: PdfRef) => [{ uri: f.uri, mime: "application/pdf" }];

export const geminiPdfTestAi: PdfTestAi = {
  uploadPdf: (pdf, name) => geminiUploadFile(pdf, "application/pdf", name),
  deletePdf: (name) => geminiDeleteFile(name),

  async topics(file, subject) {
    const r = await geminiGenerate({
      model: aiModel("test_pdf"),
      system: prompt("test-pdf-mavzular", subject),
      messages: [{ role: "user", content: "Biriktirilgan PDF dagi mavzularni JSON qilib ber." }],
      files: PDF(file),
      maxOutputTokens: 8000,
      json: true,
      temperature: 0.2,
      timeoutMs: 180_000,
    });
    const cost = await recordUsage("test_pdf", r.model, r.usage);
    if (r.blocked) return { data: null, costMicroUsd: cost, problem: "blocked" };
    const parsed = AiTopicsOutputSchema.safeParse(parseJson(r));
    return parsed.success
      ? { data: parsed.data, costMicroUsd: cost }
      : { data: null, costMicroUsd: cost, problem: "invalid" };
  },

  async questions(file, p) {
    const avoid = p.avoid.slice(-60).map((t) => `- ${t.slice(0, 160)}`);
    const r = await geminiGenerate({
      model: aiModel("test_pdf"),
      system: prompt("test-pdf-savollar", p.subject),
      messages: [
        {
          role: "user",
          content: [
            `Mavzu: ${p.topic}`,
            `Savollar soni: ${p.count}`,
            avoid.length ? `Avval yaratilganlar (takrorlama):\n${avoid.join("\n")}` : "",
          ]
            .filter(Boolean)
            .join("\n\n"),
        },
      ],
      files: PDF(file),
      maxOutputTokens: 32000,
      json: true,
      temperature: 0.7,
      timeoutMs: 240_000,
    });
    const cost = await recordUsage("test_pdf", r.model, r.usage);
    if (r.blocked) return { data: null, costMicroUsd: cost, problem: "blocked" };
    const raw = parseJson(r) as { questions?: unknown } | undefined;
    const list = Array.isArray(raw?.questions) ? raw.questions : [];
    // Har savol alohida tekshiriladi — noto'g'rilari tashlanadi, qolgani saqlanadi
    const ok = list.flatMap((q) => {
      const v = AiQuestionOutputSchema.safeParse(q);
      return v.success ? [v.data] : [];
    });
    return ok.length
      ? { data: ok.slice(0, p.count), costMicroUsd: cost }
      : { data: null, costMicroUsd: cost, problem: "invalid" };
  },

  async verify(p) {
    const r = await geminiGenerate({
      model: aiModel("test_pdf"),
      system: prompt("test-pdf-tekshiruv", p.subject),
      messages: [
        {
          role: "user",
          content: `Tekshiriladigan savollar (JSON):\n${JSON.stringify(
            p.questions.map((q, index) => ({ index, text: q.text, options: q.options })),
          )}`,
        },
      ],
      maxOutputTokens: 60000,
      json: true,
      temperature: 0,
      timeoutMs: 240_000,
    });
    const cost = await recordUsage("test_pdf", r.model, r.usage);
    if (r.blocked) return { data: null, costMicroUsd: cost, problem: "blocked" };
    const parsed = AiVerifyOutputSchema.safeParse(parseJson(r));
    return parsed.success
      ? { data: parsed.data, costMicroUsd: cost }
      : { data: null, costMicroUsd: cost, problem: "invalid" };
  },
};
