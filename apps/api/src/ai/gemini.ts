/**
 * Google Gemini API (REST, generateContent) — kichik mijoz, qo'shimcha paketsiz.
 * Kalit faqat env'da: GEMINI_API_KEY. Kalit va so'rov matni logga yozilmaydi.
 */
const BASE = "https://generativelanguage.googleapis.com/v1beta";
/** Asosiy model band bo'lsa — zaxira (env: AI_MODEL_FALLBACK) */
const FALLBACK_MODEL = "gemini-2.5-flash-lite";

export type GeminiTurn = { role: "user" | "assistant"; content: string };

export type GeminiUsage = { inputTokens: number; outputTokens: number; cachedTokens: number };

export type GeminiResult = {
  /** Javob bergan model (zaxira modelga o'tilgan bo'lishi mumkin) */
  model: string;
  text: string;
  /** Xavfsizlik filtri to'xtatdi (javob yo'q) */
  blocked: boolean;
  /** Javob token chegarasida kesildi */
  truncated: boolean;
  usage: GeminiUsage;
};

/** API xatosi: faqat HTTP holati (xabar matni logga chiqmasin) */
export class GeminiError extends Error {
  constructor(public status: number) {
    super(`Gemini API xatosi (${status})`);
  }
  get rateLimited() {
    return this.status === 429;
  }
}

export const geminiConfigured = () => !!process.env.GEMINI_API_KEY;

type Response = {
  candidates?: {
    content?: { parts?: { text?: string; thought?: boolean }[] };
    finishReason?: string;
  }[];
  promptFeedback?: { blockReason?: string };
  usageMetadata?: {
    promptTokenCount?: number;
    candidatesTokenCount?: number;
    thoughtsTokenCount?: number;
    cachedContentTokenCount?: number;
  };
};

/** Qayta urinish oralig'i (ms); testlarda 0 qilinadi */
let RETRY_DELAY_MS = 1500;
export const setRetryDelay = (ms: number) => {
  RETRY_DELAY_MS = ms;
};

const BLOCKED = new Set(["SAFETY", "PROHIBITED_CONTENT", "BLOCKLIST", "SPII", "RECITATION"]);

export async function geminiGenerate(p: {
  model: string;
  system: string;
  messages: GeminiTurn[];
  maxOutputTokens: number;
  /** JSON javob (structured output) */
  json?: boolean;
  timeoutMs?: number;
}): Promise<GeminiResult> {
  const key = process.env.GEMINI_API_KEY;
  if (!key) throw new GeminiError(401);
  // Model vaqtincha band (500/503) yoki javob kelmasa (timeout): bir marta qayta urinadi,
  // keyin zaxira model (AI_MODEL_FALLBACK) bilan
  const fallback = process.env.AI_MODEL_FALLBACK || FALLBACK_MODEL;
  const models = fallback && fallback !== p.model ? [p.model, fallback] : [p.model];
  let status = 0;
  for (const model of models) {
    for (let attempt = 0; attempt < 2; attempt++) {
      if (attempt) await new Promise((r) => setTimeout(r, RETRY_DELAY_MS));
      const res = await call({ ...p, model }, key).catch((): null => null);
      status = res?.status ?? 504;
      if (res?.ok) return parse((await res.json()) as Response, model);
      if (!TRANSIENT.has(status)) throw new GeminiError(status);
    }
  }
  throw new GeminiError(status);
}

/** Vaqtinchalik xatolar (qayta urinish mumkin); 504 — timeout yoki tarmoq */
const TRANSIENT = new Set([500, 502, 503, 504]);

function parse(j: Response, model: string): GeminiResult {
  const u = j.usageMetadata ?? {};
  const usage: GeminiUsage = {
    inputTokens: u.promptTokenCount ?? 0,
    // Fikrlash tokenlari ham chiqish narxida hisoblanadi
    outputTokens: (u.candidatesTokenCount ?? 0) + (u.thoughtsTokenCount ?? 0),
    cachedTokens: u.cachedContentTokenCount ?? 0,
  };
  const c = j.candidates?.[0];
  const reason = c?.finishReason ?? "";
  const text = (c?.content?.parts ?? [])
    .filter((x) => !x.thought)
    .map((x) => x.text ?? "")
    .join("")
    .trim();
  return {
    model,
    text,
    blocked: !!j.promptFeedback?.blockReason || BLOCKED.has(reason),
    truncated: reason === "MAX_TOKENS",
    usage,
  };
}

/** Bitta HTTP so'rov (kalit faqat headerda, URL'da emas) */
function call(p: Parameters<typeof geminiGenerate>[0], key: string) {
  return fetch(`${BASE}/models/${encodeURIComponent(p.model)}:generateContent`, {
    method: "POST",
    headers: { "content-type": "application/json", "x-goog-api-key": key },
    signal: AbortSignal.timeout(p.timeoutMs ?? 90_000),
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: p.system }] },
      contents: p.messages.map((m) => ({
        role: m.role === "assistant" ? "model" : "user",
        parts: [{ text: m.content }],
      })),
      generationConfig: {
        maxOutputTokens: p.maxOutputTokens,
        ...(p.json ? { responseMimeType: "application/json" } : {}),
      },
    }),
  });
}
