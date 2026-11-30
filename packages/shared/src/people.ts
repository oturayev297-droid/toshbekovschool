import { z } from "zod";
import { MonthSchema } from "./finance";
import { PhoneSchema } from "./auth";

/** Oylik holati (oy bo'yicha): to'landi / kutilmoqda (oy tugamagan) / kechikdi (oy o'tgan, to'lanmagan) */
export const SALARY_STATUSES = ["tolandi", "kutilmoqda", "kechikdi"] as const;
export type SalaryStatus = (typeof SALARY_STATUSES)[number];

/** Bir oylik uchun yuqori chegara (xato kiritishdan himoya): 200 mln so'm */
export const MAX_SALARY = 200_000_000;

const salary = z.coerce
  .number({ invalid_type_error: "Oylik raqam bo'lishi kerak" })
  .int("Oylik butun son bo'lishi kerak")
  .min(0, "Oylik manfiy bo'lishi mumkin emas")
  .max(MAX_SALARY, "Oylik juda katta");

const optionalPhone = z.preprocess(
  (v) => (typeof v === "string" && v.trim() === "" ? undefined : v),
  PhoneSchema.optional(),
);
const name = (msg: string) =>
  z
    .string({ required_error: msg })
    .trim()
    .min(3, "F.I.Sh. kamida 3 harf")
    .max(120, "F.I.Sh. juda uzun");

/** O'qituvchi: fan, oylik, telefon (hisob Sozlamalar → Foydalanuvchilar dan ochiladi) */
export const TeacherInputSchema = z.object({
  fullName: name("F.I.Sh. kiritilmagan"),
  phone: optionalPhone,
  subjectId: z.preprocess(
    (v) => (v === "" ? null : v),
    z.string().uuid("Fan noto'g'ri").nullable().optional(),
  ),
  salary,
});
export const TeacherUpdateSchema = TeacherInputSchema.partial();
export type TeacherInput = z.infer<typeof TeacherInputSchema>;

/** Xodim: lavozim, bo'lim, smena, oylik */
export const StaffInputSchema = z.object({
  fullName: name("F.I.Sh. kiritilmagan"),
  position: z.string().trim().min(2, "Lavozim kiritilmagan").max(60, "Lavozim juda uzun"),
  department: z.string().trim().min(2, "Bo'lim kiritilmagan").max(60, "Bo'lim juda uzun"),
  shift: z.preprocess(
    (v) => (typeof v === "string" && v.trim() === "" ? null : v),
    z.string().trim().max(40, "Smena juda uzun").nullable().optional(),
  ),
  phone: optionalPhone,
  salary,
});
export const StaffUpdateSchema = StaffInputSchema.partial();
export type StaffInput = z.infer<typeof StaffInputSchema>;

/** Oylik to'lash: o'qituvchi yoki xodim (aniq bittasi), oy; summa berilmasa — belgilangan oylik */
export const SalaryPaySchema = z
  .object({
    teacherId: z.string().uuid().optional(),
    staffId: z.string().uuid().optional(),
    month: MonthSchema,
    amount: salary.refine((n) => n > 0, "Summa 0 dan katta bo'lishi kerak").optional(),
  })
  .refine((v) => !!v.teacherId !== !!v.staffId, {
    message: "O'qituvchi yoki xodim tanlanmagan",
    path: ["teacherId"],
  });
export type SalaryPay = z.infer<typeof SalaryPaySchema>;

export type TeacherListItem = {
  id: string;
  fullName: string;
  phone: string | null;
  subjectId: string | null;
  subject: string | null;
  salary: number;
  /** Tizimga kirish hisobi bormi va faolmi */
  account: "faol" | "ochirilgan" | null;
  lessonsPerWeek: number;
  classes: string[];
  salaryStatus: SalaryStatus;
};

export type StaffListItem = {
  id: string;
  fullName: string;
  position: string;
  department: string;
  shift: string | null;
  phone: string | null;
  salary: number;
  salaryStatus: SalaryStatus;
};

/** Oyliklar vedomosti (bir oy): har o'qituvchi/xodim qatori */
export type PayrollRow = {
  /** "teacher:<id>" | "staff:<id>" */
  id: string;
  kind: "teacher" | "staff";
  personId: string;
  fullName: string;
  role: string;
  salary: number;
  status: SalaryStatus;
  paid: { id: string; amount: number; paidAt: string } | null;
};
export type Payroll = {
  month: string;
  rows: PayrollRow[];
  totals: { fund: number; paid: number; remaining: number; people: number; paidPeople: number };
};

/** Bir kishining oylik tarixi */
export type SalaryHistoryItem = {
  id: string;
  month: string;
  amount: number;
  paidAt: string | null;
};
