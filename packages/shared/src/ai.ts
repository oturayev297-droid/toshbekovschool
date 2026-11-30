import { z } from "zod";

/** AI Markaz: o'quvchi tahlili (Claude structured output → shu sxema bilan tekshiriladi) */
export const ANALYSIS_LEVELS = ["boshlangich", "orta", "yaxshi", "alo"] as const;

export const StudentAnalysisSchema = z.object({
  level: z.enum(ANALYSIS_LEVELS),
  summary: z.string(),
  strengths: z.array(z.string()),
  weaknesses: z.array(z.string()),
  behavior: z.string(),
  /** Taxminiy ko'rsatkich — tashxis emas */
  iqEstimate: z.object({ value: z.number().int(), note: z.string() }),
  goal: z.string(),
  mistakes: z.array(z.string()),
  practice: z.array(z.object({ topic: z.string(), task: z.string() })),
  weeklyPlan: z.array(z.object({ day: z.string(), task: z.string() })),
  /** Ota-onaga: muloyim va konstruktiv */
  parentMessage: z.string(),
});
export type StudentAnalysis = z.infer<typeof StudentAnalysisSchema>;

/** Claude uchun JSON schema (structured outputs) */
export const STUDENT_ANALYSIS_JSON_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: [
    "level",
    "summary",
    "strengths",
    "weaknesses",
    "behavior",
    "iqEstimate",
    "goal",
    "mistakes",
    "practice",
    "weeklyPlan",
    "parentMessage",
  ],
  properties: {
    level: { type: "string", enum: [...ANALYSIS_LEVELS] },
    summary: { type: "string" },
    strengths: { type: "array", items: { type: "string" } },
    weaknesses: { type: "array", items: { type: "string" } },
    behavior: { type: "string" },
    iqEstimate: {
      type: "object",
      additionalProperties: false,
      required: ["value", "note"],
      properties: { value: { type: "integer" }, note: { type: "string" } },
    },
    goal: { type: "string" },
    mistakes: { type: "array", items: { type: "string" } },
    practice: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["topic", "task"],
        properties: { topic: { type: "string" }, task: { type: "string" } },
      },
    },
    weeklyPlan: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["day", "task"],
        properties: { day: { type: "string" }, task: { type: "string" } },
      },
    },
    parentMessage: { type: "string" },
  },
} as const;

export type StudentAnalysisReport = {
  id: string;
  studentId: string;
  createdAt: string;
  /** Ota-ona/o'quvchi uchun qisqartirilgan (xulq-atvor va IQ yo'q) */
  audience: "staff" | "family";
  analysis: Partial<StudentAnalysis> & Pick<StudentAnalysis, "level" | "summary">;
};

export type AnalysisOverviewItem = {
  studentId: string;
  fullName: string;
  className: string | null;
  level: (typeof ANALYSIS_LEVELS)[number] | null;
  summary: string | null;
  createdAt: string | null;
};
