import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import {
  AI_DIFFICULTIES,
  type AiDiagramsOutput,
  AiDiagramsOutputSchema,
  type AiFigureBox,
  AiFigureBoxSchema,
  type AiQuestionOutput,
  AiQuestionOutputSchema,
  type AiTopicsOutput,
  AiTopicsOutputSchema,
  type AiVerifyOutput,
  AiVerifyOutputSchema,
  IMAGE_TOKEN_RE,
} from "@toshbekov/shared";
import type { z } from "zod";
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
  /** Xom javob diagnostikasi (logga; savol matni/kalitsiz): finishReason, uzunlik, parse/sxema xatolari */
  diag?: string;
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
  /** Chizma tavsiflari (raqamli spec) — server o'zi chizadi */
  diagrams(p: {
    subject: string;
    items: { text: string; explanation: string | null; note: string | null; options: string[] }[];
  }): Promise<AiCall<AiDiagramsOutput>>;
  /** PDF sahifasi rasmida savol chizmasi chegarasi (zaxira: kesib olish) */
  locateFigure(p: {
    subject: string;
    pagePng: Buffer;
    label: string | null;
    note: string | null;
    text: string;
  }): Promise<AiCall<AiFigureBox>>;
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

/** `\n` bilan boshlanuvchi LaTeX buyruqlari (yangi qator emas) */
const LATEX_N = /^(?:neq|ne|nu|neg|nabla|ngeq|nleq|not|notin|nmid|ni|newline|nexists)(?![a-zA-Z])/;

/**
 * AI JSON satrlaridagi LaTeX teskari chiziqlarini tuzatadi: `\sqrt` (JSON'da yaroqsiz escape) va
 * `\frac`, `\times`, `\beta` (yaroqli, lekin formfeed/tab/backspace bo'lib formulani buzadi) →
 * `\\sqrt`. To'g'ri yozilgan `\\frac`, `\"`, `\n` (yangi qator), `\uXXXX` o'zgarmaydi.
 */
export function repairJsonEscapes(text: string): string {
  let out = "";
  let inStr = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i]!;
    if (!inStr) {
      if (ch === '"') inStr = true;
      out += ch;
      continue;
    }
    if (ch === '"') {
      inStr = false;
      out += ch;
      continue;
    }
    if (ch !== "\\") {
      out += ch;
      continue;
    }
    const nx = text[i + 1] ?? "";
    const rest = text.slice(i + 1, i + 12);
    let latex: boolean;
    if (nx === '"' || nx === "\\" || nx === "/") latex = false;
    else if (nx === "u") latex = !/^u[0-9a-fA-F]{4}/.test(rest);
    else if (nx === "n") latex = LATEX_N.test(rest);
    else if ("bfrt".includes(nx) && nx) latex = /^[a-zA-Z]{2}/.test(rest);
    else latex = true; // yaroqsiz escape (\s, \c, \l, \{ ...) — LaTeX
    if (latex) out += "\\\\";
    else {
      out += ch + nx;
      i++;
    }
  }
  return out;
}

/** Kesilgan javobdan `key` massividagi to'liq yopilgan obyektlarni qutqarish */
export function salvageArray(text: string, key: string): unknown[] {
  const m = new RegExp(`"${key}"\\s*:\\s*\\[`).exec(text);
  if (!m) return [];
  const items: unknown[] = [];
  let depth = 0;
  let start = -1;
  let inStr = false;
  for (let i = m.index + m[0].length; i < text.length; i++) {
    const ch = text[i];
    if (inStr) {
      if (ch === "\\") i++;
      else if (ch === '"') inStr = false;
      continue;
    }
    if (ch === '"') inStr = true;
    else if (ch === "{") {
      if (depth++ === 0) start = i;
    } else if (ch === "}") {
      if (--depth === 0 && start >= 0) {
        try {
          items.push(JSON.parse(text.slice(start, i + 1)));
        } catch {
          /* buzilgan obyekt — tashlanadi */
        }
        start = -1;
      }
    } else if (ch === "]" && depth === 0) break;
  }
  return items;
}

type Parsed = { value: unknown; diag: string[] };

/** AI JSON javobini o'qish: escape ta'miri → parse; kesilgan bo'lsa `salvageKey` massivi qutqariladi */
function parseAi(r: GeminiResult, salvageKey?: string): Parsed {
  const diag = [`finish=${r.finishReason || "?"}`, `len=${r.text.length}`];
  if (r.blocked || !r.text) return { value: undefined, diag: [...diag, "bo'sh/bloklangan"] };
  const text = repairJsonEscapes(r.text.replace(/^```(?:json)?\s*|\s*```$/g, ""));
  try {
    return { value: JSON.parse(text), diag };
  } catch (e) {
    const msg = (e as Error).message;
    const pos = Number(/position (\d+)/.exec(msg)?.[1] ?? -1);
    diag.push(`parse: ${msg.slice(0, 80)}`);
    if (pos >= 0) diag.push(`atrof=${JSON.stringify(text.slice(Math.max(0, pos - 30), pos + 15))}`);
    if (!salvageKey) return { value: undefined, diag };
    const items = salvageArray(text, salvageKey);
    diag.push(`qutqarildi=${items.length}`);
    return { value: items.length ? { [salvageKey]: items } : undefined, diag };
  }
}

/** Sxemadan o'tmagan elementlar: indeks va maydon (matnsiz) */
function issues(i: number, err: z.ZodError) {
  return `#${i}:${err.issues
    .slice(0, 3)
    .map((x) => `${x.path.join(".") || "-"} ${x.message}`.slice(0, 50))
    .join("; ")}`;
}

// ---------------- Gemini javob sxemalari (responseSchema) ----------------

const S = (type: string, extra: object = {}) => ({ type, ...extra });
const QUESTION_FIELDS = [
  "text",
  "explanation",
  "options",
  "answer",
  "difficulty",
  "sourcePage",
  "label",
  "groupId",
  "needsDiagram",
  "diagramNote",
];
export const QUESTIONS_RESPONSE_SCHEMA = S("OBJECT", {
  properties: {
    questions: S("ARRAY", {
      items: S("OBJECT", {
        properties: {
          text: S("STRING"),
          explanation: S("STRING"),
          options: S("ARRAY", { items: S("STRING"), minItems: 4, maxItems: 4 }),
          answer: S("ARRAY", { items: S("INTEGER"), minItems: 1, maxItems: 1 }),
          difficulty: S("STRING", { enum: [...AI_DIFFICULTIES] }),
          sourcePage: S("INTEGER", { nullable: true }),
          label: S("STRING"),
          groupId: S("STRING"),
          needsDiagram: S("BOOLEAN"),
          diagramNote: S("STRING"),
        },
        required: ["text", "explanation", "options", "answer", "difficulty", "needsDiagram"],
        propertyOrdering: QUESTION_FIELDS,
      }),
    }),
  },
  required: ["questions"],
});
const TOPICS_RESPONSE_SCHEMA = S("OBJECT", {
  properties: {
    suitable: S("BOOLEAN"),
    topics: S("ARRAY", {
      items: S("OBJECT", {
        properties: { name: S("STRING"), summary: S("STRING"), pages: S("STRING") },
        required: ["name"],
        propertyOrdering: ["name", "summary", "pages"],
      }),
    }),
  },
  required: ["suitable", "topics"],
  propertyOrdering: ["suitable", "topics"],
});
const VERIFY_RESPONSE_SCHEMA = S("OBJECT", {
  properties: {
    results: S("ARRAY", {
      items: S("OBJECT", {
        properties: {
          index: S("INTEGER"),
          work: S("STRING"),
          answer: S("ARRAY", { items: S("INTEGER") }),
          confident: S("BOOLEAN"),
          note: S("STRING"),
        },
        required: ["index", "work", "answer", "confident"],
        propertyOrdering: ["index", "work", "answer", "confident", "note"],
      }),
    }),
  },
  required: ["results"],
});

const FIGURE_BOX_SCHEMA = S("OBJECT", {
  properties: {
    found: S("BOOLEAN"),
    box_2d: S("ARRAY", { items: S("INTEGER"), minItems: 4, maxItems: 4 }),
    labels: S("ARRAY", { items: S("STRING") }),
  },
  required: ["found"],
  propertyOrdering: ["found", "box_2d", "labels"],
});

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
      schema: TOPICS_RESPONSE_SCHEMA,
      temperature: 0.2,
      timeoutMs: 180_000,
    });
    const cost = await recordUsage("test_pdf", r.model, r.usage);
    if (r.blocked) return { data: null, costMicroUsd: cost, problem: "blocked" };
    const { value, diag } = parseAi(r);
    const parsed = AiTopicsOutputSchema.safeParse(value);
    return parsed.success
      ? { data: parsed.data, costMicroUsd: cost }
      : {
          data: null,
          costMicroUsd: cost,
          problem: "invalid",
          diag: `mavzular: ${[...diag, value === undefined ? "" : issues(0, parsed.error)].join(" ")}`,
        };
  },

  async questions(file, p) {
    // Oldingi savollar JSON satri ko'rinishida: model LaTeX'ni JSON'da to'g'ri (`\\frac`) yozishni ko'radi
    const avoid = p.avoid.slice(-60).map((t) => `- ${JSON.stringify(t.slice(0, 160))}`);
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
      schema: QUESTIONS_RESPONSE_SCHEMA,
      temperature: 0.7,
      timeoutMs: 240_000,
    });
    const cost = await recordUsage("test_pdf", r.model, r.usage);
    if (r.blocked) return { data: null, costMicroUsd: cost, problem: "blocked" };
    const { value, diag } = parseAi(r, "questions");
    const raw = value as { questions?: unknown } | undefined;
    const list = Array.isArray(raw?.questions) ? raw.questions : [];
    // Har savol alohida tekshiriladi — yaroqsizlari tashlanadi (yetishmagani qayta so'raladi)
    const bad: string[] = [];
    const ok = list.flatMap((q, i) => {
      const v = AiQuestionOutputSchema.safeParse(q);
      if (!v.success) bad.push(issues(i, v.error));
      return v.success ? [v.data] : [];
    });
    const note =
      bad.length || !ok.length
        ? `savollar: ${[...diag, `keldi=${list.length}`, `yaroqli=${ok.length}`, ...bad.slice(0, 4)].join(" ")}`
        : undefined;
    return ok.length
      ? { data: ok.slice(0, p.count), costMicroUsd: cost, diag: note }
      : { data: null, costMicroUsd: cost, problem: "invalid", diag: note };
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
      schema: VERIFY_RESPONSE_SCHEMA,
      temperature: 0,
      timeoutMs: 240_000,
    });
    const cost = await recordUsage("test_pdf", r.model, r.usage);
    if (r.blocked) return { data: null, costMicroUsd: cost, problem: "blocked" };
    const { value, diag } = parseAi(r);
    const parsed = AiVerifyOutputSchema.safeParse(value);
    return parsed.success
      ? { data: parsed.data, costMicroUsd: cost }
      : {
          data: null,
          costMicroUsd: cost,
          problem: "invalid",
          diag: `tekshiruv: ${[...diag, value === undefined ? "" : issues(0, parsed.error)].join(" ")}`,
        };
  },

  async diagrams(p) {
    const r = await geminiGenerate({
      model: aiModel("test_pdf"),
      system: prompt("test-pdf-chizma", p.subject),
      messages: [
        {
          role: "user",
          content: `Chizma kerak bo'lgan savollar (JSON):\n${JSON.stringify(
            p.items.map((q, index) => ({
              index,
              text: q.text.slice(0, 1500),
              options: q.options,
              explanation: (q.explanation ?? "").slice(0, 800),
              diagramNote: (q.note ?? "").slice(0, 600),
            })),
          )}`,
        },
      ],
      // Tavsif murakkab (ichma-ich, ixtiyoriy maydonlar) — responseSchema o'rniga JSON rejimi + zod
      maxOutputTokens: 24000,
      json: true,
      temperature: 0.2,
      timeoutMs: 240_000,
    });
    const cost = await recordUsage("test_pdf", r.model, r.usage);
    if (r.blocked) return { data: null, costMicroUsd: cost, problem: "blocked" };
    const { value, diag } = parseAi(r, "diagrams");
    const parsed = AiDiagramsOutputSchema.safeParse(value);
    return parsed.success
      ? { data: parsed.data, costMicroUsd: cost }
      : {
          data: null,
          costMicroUsd: cost,
          problem: "invalid",
          diag: `chizma: ${[...diag, value === undefined ? "" : issues(0, parsed.error)].join(" ")}`,
        };
  },

  async locateFigure(p) {
    const r = await geminiGenerate({
      model: aiModel("test_pdf"),
      system: prompt("test-pdf-chizma-joy", p.subject),
      messages: [
        {
          role: "user",
          content: [
            p.label ? `Savol raqami: ${p.label.slice(0, 20)}` : "",
            p.note ? `Chizma izohi: ${p.note.slice(0, 400)}` : "",
            `Savol matni (qo'shni savollar bilan adashtirma): ${p.text.slice(0, 800)}`,
          ]
            .filter(Boolean)
            .join("\n"),
        },
      ],
      inline: [{ mime: "image/png", data: p.pagePng.toString("base64") }],
      maxOutputTokens: 4000,
      json: true,
      schema: FIGURE_BOX_SCHEMA,
      temperature: 0,
      timeoutMs: 120_000,
    });
    const cost = await recordUsage("test_pdf", r.model, r.usage);
    if (r.blocked) return { data: null, costMicroUsd: cost, problem: "blocked" };
    const { value, diag } = parseAi(r);
    const parsed = AiFigureBoxSchema.safeParse(value);
    return parsed.success
      ? { data: parsed.data, costMicroUsd: cost }
      : { data: null, costMicroUsd: cost, problem: "invalid", diag: `joy: ${diag.join(" ")}` };
  },
};
