import { z } from "zod";
import { EmailSchema, PhoneSchema, type TempCredentials } from "./auth";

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

const id = (msg: string) => z.string({ invalid_type_error: msg, required_error: msg }).uuid(msg);
const optionalId = (msg: string) =>
  z.preprocess((v) => (v === "" ? null : v), id(msg).nullable()).optional();

const fullNameSchema = z
  .string({ required_error: "F.I.Sh. kiriting" })
  .trim()
  .min(3, "F.I.Sh. kamida 3 ta harf")
  .max(80, "F.I.Sh. 80 ta belgidan oshmasin");

const date = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Sana YYYY-MM-DD formatida bo'lishi kerak")
  .refine((v) => !Number.isNaN(Date.parse(v)), "Sana noto'g'ri");

// --- O'quvchi ---

/** Boshlang'ich sinflar (Prezident maktabiga tayyorlov): 1–4. Ular "boshlangich" guruhidagi fanlardan tanlaydi */
export const PRIMARY_MAX_GRADE = 4;
export const isPrimaryGrade = (grade: number) => grade <= PRIMARY_MAX_GRADE;

export const StudentStatusSchema = z.enum(["kutilmoqda", "faol", "rad_etilgan"]);
export type StudentStatus = z.infer<typeof StudentStatusSchema>;

/** Yosh (to'liq yillar) — tug'ilgan sanadan, `today` (YYYY-MM-DD) bo'yicha */
export function ageFrom(birthDate: string, today: string) {
  const [by, bm, bd] = birthDate.split("-").map(Number);
  const [ty, tm, td] = today.split("-").map(Number);
  return ty - by - (tm < bm || (tm === bm && td < bd) ? 1 : 0);
}

const name = (label: string) =>
  z
    .string({ required_error: `${label} kiriting` })
    .trim()
    .min(2, `${label} kamida 2 ta harf`)
    .max(40, `${label} 40 ta belgidan oshmasin`);

/** Aniq 2 ta fan: forma, API (Zod) va baza (DEFERRED trigger) */
const subjectIds = z
  .array(id("Fan noto'g'ri tanlangan"), { required_error: "Aniq 2 ta fan tanlang" })
  .length(MAX_SUBJECTS, "Aniq 2 ta fan tanlang")
  .refine((a) => new Set(a).size === a.length, "Bir fan ikki marta tanlangan");

const birthDate = date.refine(
  (v) => v <= new Date().toISOString().slice(0, 10),
  "Tug'ilgan sana kelajakda bo'lmaydi",
);

/**
 * Ota-ona aloqasi: telefon majburiy (Telegram, parol bilan kirish), email ixtiyoriy (Google bilan kirish).
 * Shu telefon bo'yicha mavjud ota-ona topiladi yoki yangisi (hisobi bilan) yaratiladi.
 */
export const StudentParentContactSchema = z.object({
  fullName: z.preprocess(
    (v) => (v === "" ? undefined : v),
    z.string().trim().min(3, "Ota-ona F.I.Sh. kamida 3 ta harf").max(80).optional(),
  ),
  phone: z
    .string({ required_error: "Ota-ona telefonini kiriting" })
    .min(1, "Ota-ona telefonini kiriting")
    .pipe(PhoneSchema),
  email: z.preprocess(
    (v) => (v === "" ? undefined : v),
    z.string().trim().toLowerCase().email("Email noto'g'ri (masalan ism@gmail.com)").optional(),
  ),
});

export const StudentInputSchema = z.object({
  firstName: name("Ism"),
  lastName: name("Familiya"),
  gender: GenderSchema,
  birthDate,
  classId: id("Sinfni tanlang"),
  dormRoomId: optionalId("Yotoqxona xonasi noto'g'ri tanlangan"),
  subjectIds,
  parent: StudentParentContactSchema,
});
export type StudentInput = z.input<typeof StudentInputSchema>;

/** Tahrirlash: ota-ona alohida (bog'lash/ajratish); fanlar berilsa — aniq 2 ta */
export const StudentUpdateSchema = z
  .object({
    firstName: name("Ism"),
    lastName: name("Familiya"),
    gender: GenderSchema,
    birthDate,
    classId: id("Sinfni tanlang"),
    dormRoomId: optionalId("Yotoqxona xonasi noto'g'ri tanlangan"),
    subjectIds,
  })
  .partial()
  .refine((v) => Object.keys(v).length > 0, "O'zgartirish uchun kamida bitta maydon kerak");
export type StudentUpdate = z.input<typeof StudentUpdateSchema>;

export const SetSubjectsSchema = z.object({ subjectIds });

export const RejectSchema = z.object({
  reason: z
    .string({ required_error: "Rad etish sababini yozing" })
    .trim()
    .min(5, "Sababni batafsilroq yozing (kamida 5 belgi)")
    .max(500),
});

export const ReviewQuerySchema = z.object({
  status: StudentStatusSchema.default("kutilmoqda"),
});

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

/** price — fan narxi; moliyani ko'rmaydigan rolga (ustoz, psixolog va b.) null */
export type StudentSubjectRef = { id: string; name: string; price: number | null };

export type StudentListItem = {
  id: string;
  fullName: string;
  firstName: string;
  lastName: string;
  status: StudentStatus;
  /** To'liq yillar (tug'ilgan sana bo'lmasa null) */
  age: number | null;
  gender: Gender;
  classId: string | null;
  className: string | null;
  subjects: StudentSubjectRef[];
  /** Fanlar narxi yig'indisi (so'm); null — bu rolga ko'rsatilmaydi (ustoz, psixolog va b.) */
  monthlyFee: number | null;
  /**
   * Joriy oy holati; oy uchun reja bo'lmasa yoki rolga moliya ko'rsatilmasa (zavuch, ustoz,
   * psixolog va b.) — null
   */
  payment: PaymentStatus | null;
  parentsCount: number;
  dormRoom: string | null;
  archived: boolean;
};

export type Paged<T> = { items: T[]; total: number; page: number; pageSize: number };

export type ParentRef = {
  id: string;
  /** Ota-ona hisobi (parolni tiklash uchun) */
  userId: string | null;
  email: string | null;
  fullName: string;
  phone: string;
  relation: string | null;
  telegramLinked: boolean;
};

export type StudentDetail = StudentListItem & {
  rejectReason: string | null;
  /** O'quvchining o'z hisobi (maktab bergan login) */
  login: string | null;
  birthDate: string | null;
  enrolledAt: string;
  dormRoomId: string | null;
  parents: ParentRef[];
};

export type StudentFinance = {
  month: string;
  monthlyFee: number;
  months: { month: string; planned: number; paid: number; status: PaymentStatus }[];
  payments: {
    id: string;
    month: string;
    amount: number;
    method: string;
    paidAt: string;
    receiptId: string | null;
  }[];
  /** Barcha oylar bo'yicha qarz (faqat muddati o'tgan oylar) */
  debt: number;
  /** O'quvchining to'lov kuni: null — maktab standarti; effective — amaldagi kun */
  dueDay: number | null;
  effectiveDueDay: number;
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
  classes: { id: string; name: string; grade: number }[];
  subjects: {
    id: string;
    name: string;
    /** Oylik narx; moliyani ko'rmaydigan rolga (psixolog) — null */
    price: number | null;
    active: boolean;
    group: "asosiy" | "boshlangich";
  }[];
  dormRooms: { id: string; number: string; group: Gender; capacity: number; occupied: number }[];
};

/** Tasdiq navbati (direktor) va zavuch yaratganlari */
export type StudentReviewItem = {
  id: string;
  fullName: string;
  className: string | null;
  birthDate: string | null;
  age: number | null;
  subjects: StudentSubjectRef[];
  monthlyFee: number;
  parents: { fullName: string; phone: string; email: string | null }[];
  status: StudentStatus;
  rejectReason: string | null;
  createdBy: string | null;
  createdAt: string;
  reviewedBy: string | null;
  reviewedAt: string | null;
};

// --- Ota-ona ---

export const RelationSchema = z.enum(["ona", "ota", "vasiy"], {
  errorMap: () => ({ message: "Kimligini tanlang (ona, ota yoki vasiy)" }),
});
export type Relation = z.infer<typeof RelationSchema>;

export const ParentInputSchema = z.object({
  fullName: fullNameSchema,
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

/**
 * Direktor ota-ona hisobini qo'lda ochadi (Sozlamalar → Foydalanuvchilar): hisob + ota-ona yozuvi +
 * farzand(lar)ga bog'lash + bir martalik parol — bitta amalda.
 */
export const MAX_CHILDREN_PER_FORM = 5;
export const ParentAccountCreateSchema = z.object({
  fullName: fullNameSchema,
  phone: z.preprocess(
    (v) => (typeof v === "string" && v.trim() === "" ? undefined : v),
    z.string({ required_error: "Telefon kiriting" }).pipe(PhoneSchema),
  ),
  email: z.preprocess((v) => (v === "" ? undefined : v), EmailSchema.optional()),
  relation: RelationSchema,
  studentIds: z
    .array(z.string().uuid("O'quvchi noto'g'ri tanlangan"), {
      required_error: "Kamida bitta farzandni tanlang",
    })
    .min(1, "Kamida bitta farzandni tanlang")
    .max(MAX_CHILDREN_PER_FORM, `Bir martada ko'pi bilan ${MAX_CHILDREN_PER_FORM} ta farzand`)
    .refine((v) => new Set(v).size === v.length, "Bir farzand ikki marta tanlangan"),
});
export type ParentAccountCreate = z.input<typeof ParentAccountCreateSchema>;
export type ParentAccountCreated = {
  userId: string;
  parentId: string;
  fullName: string;
  children: { id: string; fullName: string; active: boolean }[];
  /** Farzandlardan kamida biri tasdiqlangan (faol) bo'lsagina ota-ona kira oladi */
  canLogin: boolean;
  credentials: TempCredentials;
};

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

export type TelegramCode = {
  code: string;
  expiresAt: string;
  /** Deep link: https://t.me/<bot>?start=<KOD> (BOT_USERNAME berilmagan bo'lsa null) */
  link: string | null;
};
/** Bot ulanish natijasi: kim sifatida ulandi (bot javobi rolga mos bo'ladi) */
export type TelegramLinkKind = "director" | "staff" | "student" | "parent";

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
