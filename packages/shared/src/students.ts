import { z } from "zod";

// O'quvchilar va ota-onalar (3a-bosqich). Xabarlar o'zbekcha — UI'da toast va maydon ostida.

export const MAX_SUBJECTS = 2;
export const MAX_PARENTS = 2;

export const GenderSchema = z.enum(["qiz", "ogil"], {
  errorMap: () => ({ message: "Jinsini tanlang" }),
});
export type Gender = z.infer<typeof GenderSchema>;

/** Joriy oy bo'yicha to'lov holati: reja va to'lovlardan hisoblanadi */
export const PaymentStatusSchema = z.enum(["tolangan", "qisman", "qarz"]);
export type PaymentStatus = z.infer<typeof PaymentStatusSchema>;

const id = (msg: string) => z.string({ invalid_type_error: msg }).uuid(msg);
const optionalId = (msg: string) =>
  z.preprocess((v) => (v === "" ? null : v), id(msg).nullable()).optional();

const fullName = z
  .string({ required_error: "F.I.Sh. kiriting" })
  .trim()
  .min(3, "F.I.Sh. kamida 3 ta harf")
  .max(80, "F.I.Sh. 80 ta belgidan oshmasin");

const date = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Sana YYYY-MM-DD formatida bo'lishi kerak")
  .refine((v) => !Number.isNaN(Date.parse(v)), "Sana noto'g'ri");

// --- O'quvchi ---

/**
 * Fanlar ro'yxati: bu yerda faqat shakl tekshiriladi. "Ko'pi bilan 2 ta" qoidasi API'da
 * 409 (CONFLICT) bilan qaytadi — bu biznes qoida, DB ham (slot 1/2) uni ushlaydi.
 */
const subjectIds = z
  .array(id("Fan noto'g'ri tanlangan"))
  .refine((a) => new Set(a).size === a.length, "Bir fan ikki marta tanlangan");

export const StudentInputSchema = z.object({
  fullName,
  gender: GenderSchema,
  birthDate: z.preprocess((v) => (v === "" ? null : v), date.nullable()).optional(),
  classId: optionalId("Sinf noto'g'ri tanlangan"),
  dormRoomId: optionalId("Yotoqxona xonasi noto'g'ri tanlangan"),
  subjectIds: subjectIds.default([]),
});
export type StudentInput = z.input<typeof StudentInputSchema>;

export const StudentUpdateSchema = StudentInputSchema.partial()
  .extend({ subjectIds: subjectIds.optional() })
  .refine((v) => Object.keys(v).length > 0, "O'zgartirish uchun kamida bitta maydon kerak");
export type StudentUpdate = z.input<typeof StudentUpdateSchema>;

export const AddSubjectSchema = z.object({ subjectId: id("Fan noto'g'ri tanlangan") });

export const StudentListQuerySchema = z.object({
  q: z.string().trim().max(80).optional(),
  classId: z.string().uuid("Sinf noto'g'ri").optional(),
  subjectId: z.string().uuid("Fan noto'g'ri").optional(),
  payment: PaymentStatusSchema.optional(),
  archived: z
    .enum(["true", "false"])
    .optional()
    .transform((v) => v === "true"),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
});
export type StudentListQuery = z.input<typeof StudentListQuerySchema>;

export type StudentSubjectRef = { id: string; name: string; price: number };

export type StudentListItem = {
  id: string;
  fullName: string;
  gender: Gender;
  classId: string | null;
  className: string | null;
  subjects: StudentSubjectRef[];
  /** Fanlar narxi yig'indisi (so'm) */
  monthlyFee: number;
  /** Joriy oy holati; oy uchun reja bo'lmasa null */
  payment: PaymentStatus | null;
  parentsCount: number;
  dormRoom: string | null;
  archived: boolean;
};

export type Paged<T> = { items: T[]; total: number; page: number; pageSize: number };

export type ParentRef = {
  id: string;
  fullName: string;
  phone: string;
  relation: string | null;
  telegramLinked: boolean;
};

export type StudentDetail = StudentListItem & {
  birthDate: string | null;
  enrolledAt: string;
  dormRoomId: string | null;
  parents: ParentRef[];
};

export type StudentFinance = {
  month: string;
  monthlyFee: number;
  months: { month: string; planned: number; paid: number; status: PaymentStatus }[];
  payments: { id: string; month: string; amount: number; method: string; paidAt: string }[];
  /** Barcha oylar bo'yicha qarz */
  debt: number;
};

export type StudentDorm = {
  room: { number: string; floor: number; group: "qiz" | "ogil" } | null;
  logs: {
    id: string;
    date: string;
    status: string;
    sleep: string | null;
    wake: string | null;
    /** "Darsga tushish" vaqti va manbasi (davomat — 1-dars davomatidan; qolda — tarbiyachi) */
    lesson: string | null;
    lessonSource: "davomat" | "qolda" | null;
  }[];
};

export type StudentTests = {
  attempts: {
    id: string;
    subject: string;
    title: string;
    topic: string;
    score: number;
    correct: number;
    total: number;
    submittedAt: string;
  }[];
  average: number | null;
};

/** O'quvchi formasi tanlovlari */
export type StudentLookups = {
  classes: { id: string; name: string }[];
  subjects: { id: string; name: string; price: number; active: boolean }[];
  dormRooms: { id: string; number: string; group: Gender; capacity: number; occupied: number }[];
};

// --- Ota-ona ---

export const RelationSchema = z.enum(["ona", "ota", "vasiy"], {
  errorMap: () => ({ message: "Kimligini tanlang (ona, ota yoki vasiy)" }),
});
export type Relation = z.infer<typeof RelationSchema>;

export const ParentInputSchema = z.object({
  fullName,
  phone: z
    .string({ required_error: "Telefon kiriting" })
    .trim()
    .transform((v) => v.replace(/[\s()-]/g, ""))
    .pipe(z.string().regex(/^\+998\d{9}$/, "Telefon +998 XX XXX XX XX formatida bo'lishi kerak")),
});
export type ParentInput = z.input<typeof ParentInputSchema>;
export const ParentUpdateSchema = ParentInputSchema.partial().refine(
  (v) => Object.keys(v).length > 0,
  "O'zgartirish uchun kamida bitta maydon kerak",
);

export const LinkParentSchema = z.object({
  parentId: id("Ota-ona noto'g'ri tanlangan"),
  relation: RelationSchema.optional(),
});

export const ParentListQuerySchema = z.object({
  q: z.string().trim().max(80).optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
});

export type ParentListItem = {
  id: string;
  fullName: string;
  phone: string;
  telegramLinked: boolean;
  /** Faol kod bor-yo'qligi (kodning o'zi faqat yaratilganda qaytadi) */
  codePending: boolean;
  children: { id: string; fullName: string; className: string | null }[];
};

export type TelegramCode = { code: string; expiresAt: string };

// --- Dashboard ---

export type DashboardSummary = {
  month: string;
  students: number;
  staff: { teachers: number; staff: number; total: number };
  revenueMonth: number;
  debt: { amount: number; students: number };
  /** Bugungi davomat: (keldi + kechikdi) / belgilanganlar; belgilanmagan bo'lsa percent = null */
  attendanceToday: {
    percent: number | null;
    records: number;
    lessonsMarked: number;
    lessons: number;
  };
};

/** "Ota-ona kabineti → farzandlarim" */
export type MyChild = {
  id: string;
  fullName: string;
  className: string | null;
  subjects: string[];
};
