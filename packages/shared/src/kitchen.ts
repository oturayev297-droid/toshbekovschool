import { z } from "zod";

/** 4 mahal ovqat (kalit — DB ustuni) */
export const MEALS = ["breakfast", "lunch", "snack", "dinner"] as const;
export type MealKey = (typeof MEALS)[number];

/** Rejali yuborish: har kuni shu vaqtda (Toshkent) ertangi menyu ota-onalarga */
export const MENU_SEND_TIME = "18:00";

const dish = z.string().trim().max(200, "Juda uzun");

export const MenuDaySchema = z.object({
  /** 0 = Dushanba … 6 = Yakshanba */
  day: z.number().int().min(0).max(6),
  breakfast: dish,
  lunch: dish,
  snack: dish,
  dinner: dish,
});
export type MenuDay = z.infer<typeof MenuDaySchema>;

const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Sana noto'g'ri");

export const MenuWeekInputSchema = z
  .object({
    weekStart: date.refine(
      (d) => new Date(`${d}T00:00:00Z`).getUTCDay() === 1,
      "Hafta dushanbadan boshlanadi",
    ),
    days: z.array(MenuDaySchema).min(1, "Kamida bitta kun").max(7),
  })
  .refine((v) => new Set(v.days.map((d) => d.day)).size === v.days.length, {
    message: "Kunlar takrorlanmasin",
    path: ["days"],
  })
  .refine((v) => v.days.some((d) => MEALS.some((m) => d[m].length > 0)), {
    message: "Menyu bo'sh — kamida bitta ovqat kiriting",
    path: ["days"],
  });
export type MenuWeekInput = z.infer<typeof MenuWeekInputSchema>;

export const MenuWeekQuerySchema = z.object({ week: date.optional() });

export const MenuSendSchema = z.object({
  weekStart: date,
  /** Berilmasa — butun hafta bitta xabarda */
  day: z.number().int().min(0).max(6).optional(),
});

export type WeekMenu = {
  weekStart: string;
  days: (MenuDay & { date: string; sentAt: string | null })[];
};

export type MenuWeekSummary = { weekStart: string; days: number; sentDays: number };

/** Yuborishdan oldingi tasdiq uchun: menyu kimga ketadi (faol farzandi bor ota-onalar) */
export type MenuRecipients = { linked: number; notLinked: number };

const DAY_NAMES = [
  "Dushanba",
  "Seshanba",
  "Chorshanba",
  "Payshanba",
  "Juma",
  "Shanba",
  "Yakshanba",
];
const MEAL_NAMES: Record<MealKey, string> = {
  breakfast: "Nonushta",
  lunch: "Tushlik",
  snack: "Peshinlik",
  dinner: "Kechki ovqat",
};

/** Ota-onaga yuboriladigan menyu matni (Telegram) */
export function menuMessage(days: (MenuDay & { date: string })[]) {
  const blocks = days.map((d) => {
    const lines = MEALS.filter((m) => d[m]).map((m) => `• ${MEAL_NAMES[m]}: ${d[m]}`);
    return `${DAY_NAMES[d.day]} (${d.date.split("-").reverse().join(".")}):\n${lines.join("\n")}`;
  });
  return `ToshbekovSchool oshxonasi — menyu\n\n${blocks.join("\n\n")}`;
}
