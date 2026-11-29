import Anthropic from "@anthropic-ai/sdk";
import {
  STUDENT_ANALYSIS_JSON_SCHEMA,
  type StudentAnalysis,
  StudentAnalysisSchema,
} from "@toshbekov/shared";
import { aiModel, recordUsage } from "./config";

/** O'quvchi ma'lumotlari (tahlil uchun) — ism o'rniga faqat ism (familiyasiz), aloqa ma'lumotisiz */
export type AnalysisInput = {
  firstName: string;
  grade: string;
  subjects: string[];
  tests: { subject: string; topic: string; score: number }[];
  attendance: { total: number; present: number; late: number; absent: number; excused: number };
  dorm: { nights: number; slept: number; notSlept: number } | null;
};

/** Testlarda soxtalashtiriladi */
export type Analyzer = (input: AnalysisInput) => Promise<StudentAnalysis | null>;

const SYSTEM = `Sen ToshbekovSchool maktabining AI tahlilchisisan. Berilgan o'quvchi ma'lumotlaridan
(test natijalari mavzular bo'yicha, davomat, yotoqxona) o'quvchining bilim darajasi, kuchli va zaif
tomonlari, xulq-atvor kuzatuvi, xatolar tahlili, moslashtirilgan mashqlar va haftalik shaxsiy o'quv
rejasini tuzasan. Faqat berilgan ma'lumotga tayan; ma'lumot kam bo'lsa — shuni ochiq ayt.

Qoidalar:
- Hammasi o'zbek tilida (lotin), aniq va qisqa.
- iqEstimate — faqat TAXMINIY ko'rsatkich (70–130 oralig'ida), tashxis emas; "note" da buni ayt.
- goal — maqsadga (masalan, Prezident maktabi yoki keyingi daraja) erishish muddati bahosi, taxminiy.
- weeklyPlan — Dushanbadan Shanbagacha 6 kun, har kunga bitta aniq vazifa.
- practice — zaif mavzular bo'yicha 3–5 ta mashq.
- parentMessage — ota-onaga: muloyim, konstruktiv, ayblovsiz; kuchli tomondan boshla, keyin qanday yordam berish mumkinligini ayt.
- Shaxsiy ma'lumot, tashxis, psixologik yorliqlar qo'yma.`;

let client: Anthropic | null = null;

/** Claude: structured output (JSON schema) → Zod bilan tekshiriladi; rad etilsa yoki noto'g'ri bo'lsa null */
export const claudeAnalyzer: Analyzer = async (input) => {
  client ??= new Anthropic();
  const model = aiModel("analysis");
  const response = await client.beta.messages.create({
    model,
    max_tokens: 16000,
    betas: ["server-side-fallback-2026-07-01"],
    fallbacks: "default",
    output_config: {
      effort: "medium",
      format: {
        type: "json_schema",
        schema: STUDENT_ANALYSIS_JSON_SCHEMA as unknown as Record<string, unknown>,
      },
    },
    system: SYSTEM,
    messages: [
      { role: "user", content: `O'quvchi ma'lumotlari (JSON):\n${JSON.stringify(input)}` },
    ],
  });
  await recordUsage("analysis", model, response.usage);
  if (response.stop_reason === "refusal" || response.stop_reason === "max_tokens") return null;
  const text = response.content.map((b) => (b.type === "text" ? b.text : "")).join("");
  try {
    const parsed = StudentAnalysisSchema.safeParse(JSON.parse(text));
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
};
