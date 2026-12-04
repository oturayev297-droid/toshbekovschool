import { z } from "zod";

// Sozlamalar: sinflar, fanlar va narxlar, yotoqxona xonalari, smena vaqti.
// Xabarlar o'zbekcha — UI'da toast va maydon ostida ko'rsatiladi.

const time = z
  .string()
  .regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Vaqt SS:DD formatida bo'lishi kerak (masalan 22:00)");

// --- Sinflar ---
export const SchoolClassInputSchema = z.object({
  grade: z
    .number({ invalid_type_error: "Sinf raqami son bo'lishi kerak" })
    .int("Sinf raqami butun son bo'lishi kerak")
    .min(1, "Sinf 1 dan 11 gacha bo'lishi kerak")
    .max(11, "Sinf 1 dan 11 gacha bo'lishi kerak"),
  letter: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z]$/, "Harf bitta lotin harfi bo'lishi kerak (A, B, …)"),
});
export type SchoolClassInput = z.infer<typeof SchoolClassInputSchema>;
export const SchoolClassSchema = SchoolClassInputSchema.extend({
  id: z.string(),
  name: z.string(),
  studentCount: z.number().int(),
});
export type SchoolClass = z.infer<typeof SchoolClassSchema>;

// --- Fanlar va narxlar ---
export const SubjectGroupSchema = z.enum(["asosiy", "boshlangich"]);
export const SubjectInputSchema = z.object({
  name: z
    .string()
    .trim()
    .min(2, "Fan nomi kamida 2 ta harf")
    .max(60, "Fan nomi 60 ta belgidan oshmasin"),
  price: z
    .number({ invalid_type_error: "Narx son bo'lishi kerak" })
    .int("Narx butun son bo'lishi kerak (so'm)")
    .min(0, "Narx manfiy bo'lmaydi")
    .max(100_000_000, "Narx juda katta"),
  group: SubjectGroupSchema.default("asosiy"),
  active: z.boolean().default(true),
});
export type SubjectInput = z.infer<typeof SubjectInputSchema>;
export const SubjectUpdateSchema = SubjectInputSchema.partial().refine(
  (v) => Object.keys(v).length > 0,
  "O'zgartirish uchun kamida bitta maydon kerak",
);
export type SubjectUpdate = z.infer<typeof SubjectUpdateSchema>;
export const SubjectSchema = z.object({
  id: z.string(),
  name: z.string(),
  price: z.number().int(),
  group: SubjectGroupSchema,
  active: z.boolean(),
  studentCount: z.number().int(),
});
export type Subject = z.infer<typeof SubjectSchema>;

// --- O'quv xonalari (dars jadvali uchun) ---
export const ClassroomInputSchema = z.object({
  name: z
    .string({ required_error: "Xona nomini kiriting" })
    .trim()
    .min(1, "Xona nomini kiriting")
    .max(40, "Xona nomi 40 belgidan oshmasin"),
});
export type ClassroomInput = z.infer<typeof ClassroomInputSchema>;
export const ClassroomSchema = ClassroomInputSchema.extend({
  id: z.string(),
  /** Jadvaldagi darslar soni (bor bo'lsa o'chirib bo'lmaydi) */
  lessonCount: z.number().int(),
});
export type Classroom = z.infer<typeof ClassroomSchema>;

// --- Yotoqxona xonalari ---
export const DormGroupSchema = z.enum(["qiz", "ogil"]);
export type DormGroup = z.infer<typeof DormGroupSchema>;
export const DormRoomInputSchema = z.object({
  number: z
    .string()
    .trim()
    .regex(/^\d{3}$/, "Xona raqami 3 xonali son bo'lishi kerak (masalan 201)"),
  group: DormGroupSchema,
  capacity: z
    .number({ invalid_type_error: "Sig'im son bo'lishi kerak" })
    .int()
    .min(1, "Sig'im kamida 1")
    .max(8, "Sig'im 8 dan oshmasin"),
});
export type DormRoomInput = z.infer<typeof DormRoomInputSchema>;
export const DormRoomUpdateSchema = DormRoomInputSchema.partial().refine(
  (v) => Object.keys(v).length > 0,
  "O'zgartirish uchun kamida bitta maydon kerak",
);
export const DormRoomSchema = DormRoomInputSchema.extend({
  id: z.string(),
  floor: z.number().int(),
  occupied: z.number().int(),
});
export type DormRoom = z.infer<typeof DormRoomSchema>;

// --- Smena va bekor qilish oynasi ---
export const DormSettingsSchema = z
  .object({
    shiftStart: time,
    shiftEnd: time,
    undoSeconds: z
      .number({ invalid_type_error: "Soniya son bo'lishi kerak" })
      .int()
      .min(0, "0 dan 30 gacha")
      .max(30, "0 dan 30 gacha"),
  })
  .refine((v) => v.shiftStart !== v.shiftEnd, {
    message: "Smena boshlanishi va tugashi bir xil bo'lmasin",
    path: ["shiftEnd"],
  });
export type DormSettings = z.infer<typeof DormSettingsSchema>;
