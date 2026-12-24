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
  /** Gemini finishReason (diagnostika uchun: STOP, MAX_TOKENS, ...) */
  finishReason: string;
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
  /** Birinchi foydalanuvchi xabariga biriktiriladigan fayllar (Files API uri) */
  files?: { uri: string; mime: string }[];
  /** Birinchi xabarga qo'shiladigan kichik rasm/fayl (base64, ~20 MB gacha so'rov) */
  inline?: { mime: string; data: string }[];
  /** Harorat (aniq javoblar uchun past) */
  temperature?: number;
  /** JSON javob sxemasi (Gemini responseSchema — model faqat shu tuzilmada, yaroqli JSON yozadi) */
  schema?: object;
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
    finishReason: reason,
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
      contents: p.messages.map((m, i) => ({
        role: m.role === "assistant" ? "model" : "user",
        parts: [
          ...(i === 0 && p.files
            ? p.files.map((f) => ({ file_data: { mime_type: f.mime, file_uri: f.uri } }))
            : []),
          ...(i === 0 && p.inline
            ? p.inline.map((f) => ({ inline_data: { mime_type: f.mime, data: f.data } }))
            : []),
          { text: m.content },
        ],
      })),
      generationConfig: {
        maxOutputTokens: p.maxOutputTokens,
        ...(p.temperature !== undefined ? { temperature: p.temperature } : {}),
        ...(p.json ? { responseMimeType: "application/json" } : {}),
        ...(p.json && p.schema ? { responseSchema: p.schema } : {}),
      },
    }),
  });
}

// ---------------- Files API (PDF) ----------------

export type GeminiFile = { name: string; uri: string; expiresAt: Date };

type FileMeta = { name?: string; uri?: string; state?: string; expirationTime?: string };

/**
 * Faylni Gemini Files API'ga yuklash (resumable, 2 qadam) va ACTIVE bo'lishini kutish.
 * Fayl Gemini'da 48 soat saqlanadi; ish tugagach geminiDeleteFile bilan o'chiriladi.
 */
export async function geminiUploadFile(
  buf: Buffer,
  mime: string,
  displayName: string,
): Promise<GeminiFile> {
  const key = process.env.GEMINI_API_KEY;
  if (!key) throw new GeminiError(401);
  const start = await fetch(`https://generativelanguage.googleapis.com/upload/v1beta/files`, {
    method: "POST",
    headers: {
      "x-goog-api-key": key,
      "X-Goog-Upload-Protocol": "resumable",
      "X-Goog-Upload-Command": "start",
      "X-Goog-Upload-Header-Content-Length": String(buf.length),
      "X-Goog-Upload-Header-Content-Type": mime,
      "content-type": "application/json",
    },
    signal: AbortSignal.timeout(60_000),
    body: JSON.stringify({ file: { display_name: displayName.slice(0, 100) } }),
  }).catch((): null => null);
  const url = start?.headers.get("x-goog-upload-url");
  if (!start?.ok || !url) throw new GeminiError(start?.status ?? 504);
  const up = await fetch(url, {
    method: "POST",
    headers: {
      "X-Goog-Upload-Command": "upload, finalize",
      "X-Goog-Upload-Offset": "0",
      "content-type": mime,
    },
    signal: AbortSignal.timeout(180_000),
    body: new Uint8Array(buf),
  }).catch((): null => null);
  if (!up?.ok) throw new GeminiError(up?.status ?? 504);
  let meta = ((await up.json()) as { file?: FileMeta }).file ?? {};
  // PDF qayta ishlanguncha (PROCESSING) kutish
  for (let i = 0; meta.state === "PROCESSING" && i < 60; i++) {
    await new Promise((r) => setTimeout(r, 2000));
    const r = await fetch(`${BASE}/${meta.name}`, {
      headers: { "x-goog-api-key": key },
      signal: AbortSignal.timeout(30_000),
    }).catch((): null => null);
    if (r?.ok) meta = (await r.json()) as FileMeta;
  }
  if (!meta.name || !meta.uri || meta.state === "FAILED" || meta.state === "PROCESSING")
    throw new GeminiError(422);
  return {
    name: meta.name,
    uri: meta.uri,
    expiresAt: meta.expirationTime
      ? new Date(meta.expirationTime)
      : new Date(Date.now() + 47 * 3600_000),
  };
}

/** Faylni o'chirish (xato bo'lsa jim — baribir 48 soatda o'zi o'chadi) */
export async function geminiDeleteFile(name: string) {
  const key = process.env.GEMINI_API_KEY;
  if (!key || !/^files\/[\w-]+$/.test(name)) return;
  await fetch(`${BASE}/${name}`, {
    method: "DELETE",
    headers: { "x-goog-api-key": key },
    signal: AbortSignal.timeout(30_000),
  }).catch(() => undefined);
}
