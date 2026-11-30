import {
  STUDENT_ANALYSIS_JSON_SCHEMA,
  type StudentAnalysis,
  StudentAnalysisSchema,
} from "@toshbekov/shared";
import { aiModel, recordUsage } from "./config";
import { geminiGenerate } from "./gemini";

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

/** Gemini: JSON javob (sxema promptda) → Zod bilan tekshiriladi; to'xtatilsa yoki noto'g'ri bo'lsa null */
export const geminiAnalyzer: Analyzer = async (input) => {
  const model = aiModel("analysis");
  const r = await geminiGenerate({
    model,
    system: `${SYSTEM}\n\nJavob — faqat shu JSON sxemaga mos bitta JSON obyekt:\n${JSON.stringify(STUDENT_ANALYSIS_JSON_SCHEMA)}`,
    messages: [
      { role: "user", content: `O'quvchi ma'lumotlari (JSON):\n${JSON.stringify(input)}` },
    ],
    maxOutputTokens: 16000,
    json: true,
    timeoutMs: 180_000,
  });
  await recordUsage("analysis", r.model, r.usage);
  if (r.blocked || r.truncated || !r.text) return null;
  try {
    const parsed = StudentAnalysisSchema.safeParse(JSON.parse(r.text));
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
};
