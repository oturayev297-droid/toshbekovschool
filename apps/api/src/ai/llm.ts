import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { aiModel, recordUsage } from "./config";
import { geminiConfigured, geminiGenerate } from "./gemini";

export type ChatTurn = { role: "user" | "assistant"; content: string };
export type LlmReply = { text: string; refused: boolean };
/** Testlarda soxtalashtiriladi */
export type MentorLlm = (system: string, messages: ChatTurn[]) => Promise<LlmReply>;

/**
 * Gemini: mentor javobi. Xavfsizlik filtri to'xtatsa `refused: true` (mentor muloyim rad javobini
 * beradi). Fikrlash tokenlari ham chiqish chegarasiga kiradi — chegara shunga yetarli.
 */
export const geminiMentor: MentorLlm = async (system, messages) => {
  const model = aiModel("mentor");
  const r = await geminiGenerate({ model, system, messages, maxOutputTokens: 8000 });
  await recordUsage("mentor", r.model, r.usage);
  if (r.blocked) return { text: "", refused: true };
  return { text: r.text, refused: false };
};

export const aiConfigured = geminiConfigured;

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
