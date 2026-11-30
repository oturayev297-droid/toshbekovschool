import { z } from "zod";

export const QUESTION_TYPES = ["single", "multi", "short"] as const;
export type QuestionType = (typeof QUESTION_TYPES)[number];

export const QuestionInputSchema = z
  .object({
    text: z.string().trim().min(3, "Savol matni kiritilmagan").max(1000, "Savol juda uzun"),
    type: z.enum(QUESTION_TYPES, { errorMap: () => ({ message: "Savol turi noto'g'ri" }) }),
    /** single/multi uchun 2–6 variant; short uchun bo'sh */
    options: z.array(z.string().trim().min(1, "Variant bo'sh").max(300)).max(6).default([]),
    /** single: [indeks]; multi: [indekslar]; short: qabul qilinadigan javoblar */
    answer: z.array(z.string().trim().min(1).max(200)).min(1, "To'g'ri javob belgilanmagan"),
  })
  .superRefine((q, ctx) => {
    if (q.type === "short") return;
    if (q.options.length < 2)
      ctx.addIssue({ code: "custom", message: "Kamida 2 ta variant", path: ["options"] });
    const idx = q.answer.map(Number);
    if (idx.some((i) => !Number.isInteger(i) || i < 0 || i >= q.options.length))
      ctx.addIssue({
        code: "custom",
        message: "To'g'ri javob variantlardan bo'lishi kerak",
        path: ["answer"],
      });
    if (q.type === "single" && q.answer.length !== 1)
      ctx.addIssue({ code: "custom", message: "Bitta to'g'ri javob tanlang", path: ["answer"] });
  });
export type QuestionInput = z.infer<typeof QuestionInputSchema>;

export const TestInputSchema = z.object({
  subjectId: z.string({ required_error: "Fan tanlanmagan" }).uuid("Fan tanlanmagan"),
  topic: z.string().trim().min(2, "Mavzu kiritilmagan").max(120, "Mavzu juda uzun"),
  title: z.string().trim().min(2, "Test nomi kiritilmagan").max(160, "Nom juda uzun"),
  minutes: z.coerce.number().int().min(1, "Kamida 1 daqiqa").max(180, "Ko'pi bilan 180 daqiqa"),
  questions: z
    .array(QuestionInputSchema)
    .min(1, "Kamida bitta savol")
    .max(50, "Ko'pi bilan 50 savol"),
});
export type TestInput = z.infer<typeof TestInputSchema>;

export const TestSubmitSchema = z.object({
  /** savol id → javob (single/multi: indekslar, short: matn) */
  answers: z.record(z.array(z.string().max(300)).max(6)),
});

export type TestListItem = {
  id: string;
  subjectId: string;
  subject: string;
  topic: string;
  title: string;
  minutes: number;
  questions: number;
  published: boolean;
  teacher: string | null;
  attempts: number;
  average: number | null;
  /** O'quvchi uchun: o'z urinishi */
  mine: { status: "boshlangan" | "topshirildi"; score: number | null } | null;
  createdAt: string;
};

export type TestQuestion = {
  id: string;
  text: string;
  type: QuestionType;
  options: string[];
  /** Faqat xodimlarga (va topshirgandan keyin o'quvchiga) */
  answer?: string[];
};

export type TestDetail = Omit<TestListItem, "mine" | "attempts" | "average" | "questions"> & {
  questions: TestQuestion[];
};

/** O'quvchi testni boshlaganda: savollar (javobsiz) va tugash vaqti */
export type TestSession = {
  attemptId: string;
  test: TestDetail;
  deadline: string;
  answers: Record<string, string[]>;
};

export type TestResult = {
  attemptId: string;
  score: number;
  correct: number;
  total: number;
  minutes: number;
  /** Har savol: to'g'rimi va to'g'ri javob */
  review: { questionId: string; correct: boolean; answer: string[]; given: string[] }[];
};

export type TestAttemptRow = {
  id: string;
  studentId: string;
  studentName: string;
  className: string | null;
  score: number;
  correct: number;
  total: number;
  minutes: number;
  submittedAt: string;
};

export type TopicStat = {
  subject: string;
  topic: string;
  tests: number;
  attempts: number;
  average: number | null;
};

/** Baholash: single/multi — to'plam teng; short — katta-kichik harf va bo'shliqlarsiz moslik */
export function isCorrect(type: QuestionType, answer: string[], given: string[] | undefined) {
  if (!given || given.length === 0) return false;
  if (type === "short") {
    const norm = (s: string) => s.trim().toLowerCase().replace(/\s+/g, " ");
    return answer.map(norm).includes(norm(given[0] ?? ""));
  }
  const a = [...answer].sort().join(",");
  const g = [...new Set(given)].sort().join(",");
  return a === g;
}
