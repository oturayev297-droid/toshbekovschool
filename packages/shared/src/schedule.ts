import { z } from "zod";

// Dars jadvali (haftalik shablon) va davomat (3b-bosqich). Xabarlar o'zbekcha.

/** Dars vaqtlari (1–6). Bitta manba: API (to'qnashuv xabari, "darsga tushish") va web */
export const LESSONS = [
  { n: 1, start: "08:00", end: "08:45" },
  { n: 2, start: "08:55", end: "09:40" },
  { n: 3, start: "09:50", end: "10:35" },
  { n: 4, start: "10:55", end: "11:40" },
  { n: 5, start: "11:50", end: "12:35" },
  { n: 6, start: "12:45", end: "13:30" },
] as const;

/** 0 = Dushanba … 5 = Shanba */
export const DAYS = [
  { short: "Du", name: "Dushanba" },
  { short: "Se", name: "Seshanba" },
  { short: "Ch", name: "Chorshanba" },
  { short: "Pa", name: "Payshanba" },
  { short: "Ju", name: "Juma" },
  { short: "Sh", name: "Shanba" },
] as const;

/** Toshkent vaqti (UTC+5) bo'yicha bugungi sana: "2026-11-28" */
export function tashkentToday(now = new Date()) {
  return new Date(now.getTime() + 5 * 3600 * 1000).toISOString().slice(0, 10);
}

/** Toshkent vaqti: "08:12" */
export function tashkentTime(now = new Date()) {
  return new Date(now.getTime() + 5 * 3600 * 1000).toISOString().slice(11, 16);
}

/** Sana → jadval kuni (0 = Dushanba … 5 = Shanba; yakshanba → null) */
export function dayIndex(date: string): number | null {
  const d = new Date(`${date}T00:00:00Z`).getUTCDay();
  return d === 0 ? null : d - 1;
}

/** Sanaga kun qo'shish: addDays("2026-11-28", -1) → "2026-11-27" */
export function addDays(date: string, days: number) {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/** Haftaning dushanbasi */
export function weekStart(date: string) {
  const i = dayIndex(date);
  return addDays(date, -(i ?? 6));
}

const uuid = (msg: string) => z.string({ required_error: msg }).uuid(msg);

export const DateSchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Sana YYYY-MM-DD formatida bo'lishi kerak")
  .refine((v) => !Number.isNaN(Date.parse(v)), "Sana noto'g'ri");

// --- Dars jadvali ---

export const TimetableEntryInputSchema = z.object({
  day: z
    .number({ invalid_type_error: "Kunni tanlang", required_error: "Kunni tanlang" })
    .int()
    .min(0, "Kun Dushanbadan Shanbagacha")
    .max(5, "Kun Dushanbadan Shanbagacha"),
  lesson: z
    .number({
      invalid_type_error: "Dars raqamini tanlang",
      required_error: "Dars raqamini tanlang",
    })
    .int()
    .min(1, "Dars raqami 1 dan 6 gacha")
    .max(6, "Dars raqami 1 dan 6 gacha"),
  classId: uuid("Sinfni tanlang"),
  subjectId: uuid("Fanni tanlang"),
  teacherId: uuid("O'qituvchini tanlang"),
  roomId: uuid("Xonani tanlang"),
});
export type TimetableEntryInput = z.infer<typeof TimetableEntryInputSchema>;
export const TimetableEntryUpdateSchema = TimetableEntryInputSchema.partial().refine(
  (v) => Object.keys(v).length > 0,
  "O'zgartirish uchun kamida bitta maydon kerak",
);

export const TimetableQuerySchema = z.object({
  classId: z.string().uuid("Sinf noto'g'ri").optional(),
  teacherId: z.string().uuid("O'qituvchi noto'g'ri").optional(),
  roomId: z.string().uuid("Xona noto'g'ri").optional(),
});

export type TimetableEntry = {
  id: string;
  day: number;
  lesson: number;
  classId: string;
  className: string;
  subjectId: string;
  subject: string;
  teacherId: string;
  teacher: string;
  roomId: string;
  room: string;
};

export type TimetableLookups = {
  classes: { id: string; name: string }[];
  subjects: { id: string; name: string }[];
  teachers: { id: string; name: string; subjectId: string | null }[];
  rooms: { id: string; name: string }[];
};

// --- Davomat ---

export const AttendanceStatusSchema = z.enum(["keldi", "kechikdi", "kelmadi", "sababli"], {
  errorMap: () => ({ message: "Holatni tanlang" }),
});
export type AttendanceStatus = z.infer<typeof AttendanceStatusSchema>;

export const LessonDateQuerySchema = z.object({ date: DateSchema });

export const AttendanceSaveSchema = z.object({
  date: DateSchema,
  marks: z
    .array(z.object({ studentId: uuid("O'quvchi noto'g'ri"), status: AttendanceStatusSchema }))
    .min(1, "Kamida bitta o'quvchi belgilang"),
});
export type AttendanceSave = z.infer<typeof AttendanceSaveSchema>;

/** Bitta dars (sana bilan) uchun o'quvchilar ro'yxati va holatlari */
export type LessonRoster = {
  entry: TimetableEntry;
  date: string;
  /** Davomat saqlanganmi (kamida bitta yozuv) */
  saved: boolean;
  markedAt: string | null;
  students: { id: string; fullName: string; status: AttendanceStatus | null }[];
};

/** O'qituvchi: bugungi (yoki tanlangan kun) darslari */
export type TeacherDay = {
  date: string;
  lessons: (TimetableEntry & { students: number; marked: number })[];
};

export type TeacherGroup = {
  classId: string;
  className: string;
  subject: string;
  lessonsPerWeek: number;
  students: { id: string; fullName: string }[];
};

export const RangeQuerySchema = z
  .object({ from: DateSchema, to: DateSchema })
  .refine((v) => v.from <= v.to, { message: "Boshlanish sanasi tugashdan keyin", path: ["to"] })
  .refine((v) => (Date.parse(v.to) - Date.parse(v.from)) / 86_400_000 <= 31, {
    message: "Oraliq 31 kundan oshmasin",
    path: ["to"],
  });

/** Zavuch: sinflar bo'yicha davomat */
export type AttendanceSummaryRow = {
  classId: string;
  className: string;
  /** Oraliqdagi (bugungacha) darslar soni */
  lessons: number;
  /** Davomati belgilangan darslar */
  marked: number;
  /** Belgilangan o'quvchi-dars yozuvlari */
  records: number;
  present: number;
  late: number;
  absent: number;
  excused: number;
  /** (keldi + kechikdi) / yozuvlar, foizda; yozuv bo'lmasa null */
  percent: number | null;
};

export type UnmarkedLesson = TimetableEntry & { date: string };

/** O'quvchi davomati (profil / ota-ona) */
export type StudentAttendance = {
  from: string;
  to: string;
  records: { date: string; lesson: number; subject: string; status: AttendanceStatus }[];
  counts: Record<AttendanceStatus, number>;
  percent: number | null;
};

// --- Yotoqxona: "darsga tushish" (qo'lda, zaxira) ---

export const DormLessonSchema = z.object({
  studentId: uuid("O'quvchi noto'g'ri"),
  /** Dars kuni (shu kuni ertalab darsga tushgan) */
  date: DateSchema,
  time: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Vaqt SS:DD formatida (masalan 08:05)"),
});
