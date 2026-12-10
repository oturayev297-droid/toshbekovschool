import { z } from "zod";

export const DORM_GROUPS = ["qiz", "ogil"] as const;
export type DormGroupKey = (typeof DORM_GROUPS)[number];

/** Tarbiyachi belgilari: kechqurun uxladi/uxlamadi, ertalab turdi va darsga tushdi */
export const DORM_ACTIONS = ["uxladi", "uxlamadi", "turdi", "darsga"] as const;
export type DormAction = (typeof DORM_ACTIONS)[number];

const time = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Vaqt SS:DD formatida bo'lishi kerak");

export const DormMarkSchema = z
  .object({
    studentId: z.string({ required_error: "O'quvchi tanlanmagan" }).uuid("O'quvchi tanlanmagan"),
    action: z.enum(DORM_ACTIONS, { errorMap: () => ({ message: "Belgi noto'g'ri" }) }),
    /** Berilmasa — hozirgi vaqt (Toshkent) */
    time: time.optional(),
    /** Uxlamadi sababi (salomatlik — sezgir, faqat ruxsatli rollar ko'radi) */
    reason: z.string().trim().max(60, "Sabab juda uzun").optional(),
    reasonNote: z.string().trim().max(300, "Izoh juda uzun").optional(),
  })
  .refine((v) => v.action !== "uxlamadi" || !!v.reason, {
    message: "Uxlamaganlik sababi kiritilmagan",
    path: ["reason"],
  });
export type DormMark = z.infer<typeof DormMarkSchema>;

export const DormUndoSchema = z.object({
  studentId: z.string().uuid("O'quvchi tanlanmagan"),
  action: z.enum(DORM_ACTIONS),
});

export const DormBoardQuerySchema = z.object({
  group: z.enum(DORM_GROUPS).optional(),
  /** Smena sanasi (YYYY-MM-DD); berilmasa — joriy smena */
  date: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .optional(),
});

export type DormBoardStudent = {
  id: string;
  fullName: string;
  className: string | null;
  room: string;
  group: DormGroupKey;
  status: "uxladi" | "uxlamadi" | "belgilanmagan";
  sleep: string | null;
  wake: string | null;
  lesson: string | null;
  lessonSource: "davomat" | "qolda" | null;
  /** Ertalabgi xabar holati (bo'lsa) */
  message: { id: string; status: DeliveryStatusKey; sendAfter: string | null } | null;
  parentsLinked: number;
};

export type DormBoard = {
  date: string;
  /** Joriy vaqt smena ichidami */
  live: boolean;
  settings: { shiftStart: string; shiftEnd: string; undoSeconds: number };
  shift: { group: DormGroupKey; dutyName: string; assistantName: string }[];
  students: DormBoardStudent[];
  totals: { total: number; slept: number; notSlept: number; woke: number; atLesson: number };
};

export const DELIVERY_STATUSES = ["kutilmoqda", "yetkazildi", "navbatda", "xato", "bekor"] as const;
export type DeliveryStatusKey = (typeof DELIVERY_STATUSES)[number];

export type MessageLogItem = {
  id: string;
  kind: string;
  studentName: string | null;
  parentName: string | null;
  text: string;
  status: DeliveryStatusKey;
  attempts: number;
  error: string | null;
  sendAfter: string | null;
  sentAt: string | null;
  createdAt: string;
};

/** Smena jadvali: kun × guruh → navbatchi va yordamchi */
export const DormShiftInputSchema = z.object({
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Sana noto'g'ri"),
  group: z.enum(DORM_GROUPS),
  dutyName: z.string().trim().min(2, "Navbatchi kiritilmagan").max(80),
  assistantName: z.string().trim().max(80).default(""),
});
export type DormShiftInput = z.infer<typeof DormShiftInputSchema>;
export type DormShiftItem = DormShiftInput & { id: string };

/** Ertalabgi birlashgan xabar matni (ota-onaga bitta xabar) */
export function morningMessage(p: { fullName: string; wake: string; lesson: string }) {
  return `${p.fullName}: bugun ${p.wake} da turdi va ${p.lesson} da darsga tushdi. — ToshbekovSchool yotoqxonasi`;
}

/** Telegram ulanish kodi: 8 belgi (o'xshash belgilarsiz) */
export const TelegramCodeSchema = z
  .string()
  .trim()
  .toUpperCase()
  .regex(/^[A-HJ-NP-Z2-9]{8}$/, "Kod 8 belgidan iborat");

/**
 * O'z hisobini ulash tokeni (Profilim → «Telegram ulash», barcha rollar): 30 bayt kripto-tasodifiy,
 * base64url — 40 belgi. Telegram `start` parametri faqat A-Z a-z 0-9 _ - va ≤64 belgini qabul qiladi.
 * Katta-kichik harf farqlanadi (8 belgili koddan farqli ravishda o'zgartirilmaydi).
 */
export const SELF_LINK_TOKEN_LENGTH = 40;
export const SelfLinkTokenSchema = z
  .string()
  .trim()
  .regex(/^[A-Za-z0-9_-]{40}$/, "Token noto'g'ri");

/** Bot qabul qiladigan ulanish matni: o'z hisobi tokeni yoki ota-onaning 8 belgili kodi */
export const TelegramLinkPayloadSchema = z.union([SelfLinkTokenSchema, TelegramCodeSchema]);
