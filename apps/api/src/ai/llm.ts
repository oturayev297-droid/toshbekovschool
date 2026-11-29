import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import Anthropic from "@anthropic-ai/sdk";

/** Claude modeli (ANTHROPIC_MODEL bilan almashtirish mumkin) */
export const AI_MODEL = process.env.ANTHROPIC_MODEL || "claude-opus-5-5";

export type ChatTurn = { role: "user" | "assistant"; content: string };
export type LlmReply = { text: string; refused: boolean };
/** Testlarda soxtalashtiriladi */
export type MentorLlm = (system: string, messages: ChatTurn[]) => Promise<LlmReply>;

let client: Anthropic | null = null;

/**
 * Claude Messages API: mentor javobi.
 * - Chat — tezkor va arzon bo'lishi uchun `effort: "low"` (adaptive thinking modelda doim yoqiq).
 * - Tizim prompti barqaror — prompt caching (`cache_control`) bilan.
 * - Xavfsizlik klassifikatori rad etsa — server tomonidagi zaxira model (`fallbacks: "default"`);
 *   hammasi rad etsa `refused: true` qaytariladi.
 */
export const claudeMentor: MentorLlm = async (system, messages) => {
  client ??= new Anthropic();
  const response = await client.beta.messages.create({
    model: AI_MODEL,
    max_tokens: 4000,
    betas: ["server-side-fallback-2026-07-01"],
    fallbacks: "default",
    output_config: { effort: "low" },
    cache_control: { type: "ephemeral" },
    system,
    messages,
  });
  if (response.stop_reason === "refusal") return { text: "", refused: true };
  const text = response.content
    .map((b) => (b.type === "text" ? b.text : ""))
    .join("")
    .trim();
  return { text, refused: false };
};

export const aiConfigured = () =>
  !!(process.env.ANTHROPIC_API_KEY || process.env.ANTHROPIC_AUTH_TOKEN);

/** Fan nomi → prompt fayli nomi ("Tanqidiy fikrlash" → "tanqidiy-fikrlash") */
export const mentorSlug = (subject: string) =>
  subject
    .toLowerCase()
    .replace(/[ʻʼ'`]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");

/** Prompt fayllari papkasi: dev'da src, buildda ham manba fayllardan o'qiladi */
function promptsDir() {
  for (const p of [
    resolve(process.cwd(), "src/ai/mentors"),
    resolve(process.cwd(), "apps/api/src/ai/mentors"),
  ])
    if (existsSync(p)) return p;
  throw new Error("Mentor prompt fayllari topilmadi (src/ai/mentors)");
}

const cache = new Map<string, string>();
function readPrompt(name: string): string | null {
  if (cache.has(name)) return cache.get(name)!;
  const file = resolve(promptsDir(), `${name}.md`);
  const text = existsSync(file) ? readFileSync(file, "utf8") : null;
  if (text !== null) cache.set(name, text);
  return text;
}

/**
 * Mentor tizim prompti: umumiy qoidalar + fanning alohida fayli (bo'lsa) + o'quvchi konteksti.
 * Kontekst oxirida — keshlash uchun barqaror qism avval.
 */
export function mentorSystemPrompt(p: {
  subject: string;
  grade: string;
  firstName: string;
  weakTopics: string[];
}) {
  const base = readPrompt("_umumiy") ?? "";
  const own = readPrompt(mentorSlug(p.subject)) ?? "";
  const fill = (s: string) =>
    s.replaceAll("{{subject}}", p.subject).replaceAll("{{grade}}", p.grade);
  const context = [
    "## O'quvchi konteksti",
    `- Ism: ${p.firstName}`,
    `- Sinf: ${p.grade}`,
    p.weakTopics.length
      ? `- Zaif mavzular (test natijalaridan): ${p.weakTopics.join(", ")}`
      : "- Zaif mavzular: hali aniqlanmagan",
  ].join("\n");
  return [fill(base), fill(own), context].filter(Boolean).join("\n\n");
}
