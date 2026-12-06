import { z } from "zod";
import { type Role, RoleSchema } from "./rbac";

// Kirish va hisoblar (4-bosqich). Ochiq ro'yxatdan o'tish yo'q: hisoblarni maktab yaratadi.

export const SESSION_COOKIE = "ts_session";
/** Sessiya muddati (kun) */
export const SESSION_DAYS = 30;

/** Telefon → +998XXXXXXXXX (bo'shliq, qavs, chiziqchasiz) */
export const normalizePhone = (v: string) => v.replace(/[\s()-]/g, "");
export const PHONE_RE = /^\+998\d{9}$/;

export const PhoneSchema = z
  .string()
  .trim()
  .transform(normalizePhone)
  .pipe(z.string().regex(PHONE_RE, "Telefon +998 XX XXX XX XX formatida bo'lishi kerak"));

export const EmailSchema = z
  .string()
  .trim()
  .toLowerCase()
  .email("Email noto'g'ri (masalan ism@gmail.com)");

export const LoginSchema = z.object({
  /** Telefon, email yoki maktab bergan login */
  login: z
    .string({ required_error: "Telefon yoki loginni kiriting" })
    .trim()
    .min(3, "Telefon yoki loginni kiriting")
    .max(80),
  password: z.string({ required_error: "Parolni kiriting" }).min(1, "Parolni kiriting").max(200),
});
export type LoginInput = z.infer<typeof LoginSchema>;

/** Yangi parol: kamida 8 belgi, harf va raqam */
export const NewPasswordSchema = z
  .string()
  .min(8, "Parol kamida 8 belgi")
  .max(100, "Parol juda uzun")
  .regex(/[A-Za-z]/, "Parolda kamida bitta harf bo'lsin")
  .regex(/\d/, "Parolda kamida bitta raqam bo'lsin");

export const ChangePasswordSchema = z
  .object({
    currentPassword: z.string().min(1, "Joriy parolni kiriting"),
    newPassword: NewPasswordSchema,
  })
  .refine((v) => v.currentPassword !== v.newPassword, {
    message: "Yangi parol joriysidan farq qilsin",
    path: ["newPassword"],
  });

export type AuthUser = {
  id: string;
  fullName: string;
  role: Role;
  /** Bir martalik parol bilan kirgan — avval parolni almashtirish shart */
  mustChangePassword: boolean;
};

export type AuthConfig = {
  /** Google bilan kirish sozlanganmi (GOOGLE_CLIENT_ID/SECRET bor) */
  google: boolean;
  /** Dev "Rol" almashtirish (productionda doim false) */
  devRoleSwitch: boolean;
};

/** Direktor yaratadigan xodim rollari (o'quvchi va ota-ona hisobini zavuch yaratadi) */
export const STAFF_ROLES = [
  "zavuch",
  "admin",
  "oqituvchi",
  "tarbiyachi",
  "psixolog",
  "oshpaz",
] as const;
export const StaffRoleSchema = z.enum(STAFF_ROLES, {
  errorMap: () => ({ message: "Rolni tanlang" }),
});

export const UserCreateSchema = z
  .object({
    fullName: z
      .string({ required_error: "F.I.Sh. kiriting" })
      .trim()
      .min(3, "F.I.Sh. kamida 3 ta harf")
      .max(80),
    role: StaffRoleSchema,
    phone: z.preprocess((v) => (v === "" ? undefined : v), PhoneSchema.optional()),
    email: z.preprocess((v) => (v === "" ? undefined : v), EmailSchema.optional()),
    /** O'qituvchi uchun majburiy */
    subjectId: z.preprocess(
      (v) => (v === "" ? undefined : v),
      z.string().uuid("Fanni tanlang").optional(),
    ),
  })
  .refine((v) => v.phone || v.email, { message: "Telefon yoki email kiriting", path: ["phone"] })
  .refine((v) => v.role !== "oqituvchi" || v.subjectId, {
    message: "O'qituvchi uchun fanni tanlang",
    path: ["subjectId"],
  });
export type UserCreate = z.input<typeof UserCreateSchema>;

export type UserListItem = {
  id: string;
  fullName: string;
  role: Role;
  login: string | null;
  phone: string | null;
  email: string | null;
  active: boolean;
  hasPassword: boolean;
  mustChangePassword: boolean;
  lastLoginAt: string | null;
  /** Faqat ota-ona hisoblari: bog'langan farzandlar (arxivdagilarsiz) */
  children?: string[];
};

/** Bir martalik kirish ma'lumoti — faqat yaratilganda bir marta ko'rsatiladi */
export type TempCredentials = { login: string; password: string };

export const UserListQuerySchema = z.object({
  role: RoleSchema.optional(),
  q: z.string().trim().max(80).optional(),
});

/** O'z profilim: ism va familiya (har kim o'zi kiritadi; o'quvchi ismini zavuch o'zgartiradi) */
const namePart = (msg: string) =>
  z
    .string({ required_error: msg })
    .trim()
    .min(2, `${msg} kamida 2 harf`)
    .max(60, `${msg} juda uzun`)
    .regex(/^[\p{L}ʻʼ'` -]+$/u, `${msg} faqat harflardan iborat bo'lsin`);
export const ProfileUpdateSchema = z.object({
  firstName: namePart("Ism"),
  lastName: namePart("Familiya"),
});
export type ProfileUpdate = z.infer<typeof ProfileUpdateSchema>;

export type MyProfile = {
  id: string;
  fullName: string;
  firstName: string;
  lastName: string;
  role: Role;
  phone: string | null;
  email: string | null;
  login: string | null;
  hasPassword: boolean;
  telegramLinked: boolean;
  lastLoginAt: string | null;
  /** O'quvchi ismini o'zi o'zgartira olmaydi */
  canEditName: boolean;
  /** O'qituvchi hisobi bog'langan bo'lsa */
  teacher: { subject: string | null } | null;
  /** O'quvchi hisobi: sinf va tanlangan fanlar */
  student: { className: string | null; subjects: string[] } | null;
};
