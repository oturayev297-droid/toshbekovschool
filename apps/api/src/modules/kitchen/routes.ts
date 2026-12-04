import type { FastifyInstance } from "fastify";
import {
  addDays,
  MEALS,
  menuMessage,
  type MenuRecipients,
  MenuSendSchema,
  type MenuWeekSummary,
  MenuWeekInputSchema,
  MenuWeekQuerySchema,
  tashkentToday,
  type WeekMenu,
  weekStart,
} from "@toshbekov/shared";
import { prisma } from "../../db";
import { audit } from "../../lib/audit";
import { requireFull, requirePermission } from "../../lib/auth";
import { AppError } from "../../lib/errors";

const asDate = (d: string) => new Date(`${d}T00:00:00Z`);
const iso = (d: Date) => d.toISOString().slice(0, 10);

/** Haftalik menyu (bazadan) */
export async function loadWeek(start: string): Promise<WeekMenu> {
  const rows = await prisma.mealMenu.findMany({
    where: { weekStart: asDate(start) },
    orderBy: { day: "asc" },
  });
  return {
    weekStart: start,
    days: rows.map((r) => ({
      day: r.day,
      date: addDays(start, r.day),
      breakfast: r.breakfast,
      lunch: r.lunch,
      snack: r.snack,
      dinner: r.dinner,
      sentAt: r.sentAt?.toISOString() ?? null,
    })),
  };
}

/** Menyu oluvchilar: faol farzandi bor ota-onalar (Telegramga ulangan-ulanmaganidan qat'i nazar) */
const menuParents = () =>
  prisma.parent.findMany({
    where: { children: { some: { student: { status: "faol", archivedAt: null } } } },
    select: { id: true, fullName: true, telegramChatId: true },
  });

/** Tasdiq oynasi uchun: nechta ota-onaga ketadi va nechtasi ulanmagan */
export async function menuRecipients(): Promise<MenuRecipients> {
  const parents = await menuParents();
  const linked = parents.filter((p) => p.telegramChatId).length;
  return { linked, notLinked: parents.length - linked };
}

/**
 * Menyuni ota-onalarga yuborish: Telegramga ulangan har ota-onaga bitta xabar (faol farzandi bor).
 * Ulanmaganlar soni qaytariladi (jurnalga yozilmaydi — xabar ixtiyoriy).
 */
export async function sendMenu(start: string, day?: number) {
  const week = await loadWeek(start);
  const days = week.days.filter(
    (d) => (day === undefined || d.day === day) && MEALS.some((m) => d[m]),
  );
  if (days.length === 0)
    throw new AppError("VALIDATION_ERROR", "Yuborish uchun menyu kiritilmagan");
  const parents = await menuParents();
  const linked = parents.filter((p) => p.telegramChatId);
  const text = menuMessage(days);
  await prisma.$transaction([
    ...linked.map((p) =>
      prisma.notificationLog.create({
        data: {
          kind: "menu",
          recipient: p.telegramChatId!,
          payload: { text, parentId: p.id, parentName: p.fullName },
          status: "kutilmoqda",
          sendAfter: new Date(),
          refId: `menu:${start}:${day ?? "week"}`,
        },
      }),
    ),
    prisma.mealMenu.updateMany({
      where: { weekStart: asDate(start), day: { in: days.map((d) => d.day) } },
      data: { sentAt: new Date() },
    }),
  ]);
  return { sent: linked.length, notLinked: parents.length - linked.length, days: days.length };
}

/**
 * Oshxona (8-bosqich): haftalik menyu (kun × 4 ovqat), arxiv, ota-onalarga yuborish.
 * O'qish — oshxona bo'limiga ruxsatli hamma (ota-ona, o'quvchi ham); yozish — direktor, buxgalter, oshpaz.
 */
export async function kitchenRoutes(app: FastifyInstance) {
  const read = { preHandler: requirePermission("kitchen", "read") };
  const full = { preHandler: requireFull("kitchen") };

  app.get("/menu", read, async (req): Promise<WeekMenu> => {
    const { week } = MenuWeekQuerySchema.parse(req.query);
    return loadWeek(weekStart(week ?? tashkentToday()));
  });

  app.put("/menu", full, async (req): Promise<WeekMenu> => {
    const data = MenuWeekInputSchema.parse(req.body);
    await prisma.$transaction(async (tx) => {
      for (const d of data.days) {
        const values = {
          breakfast: d.breakfast,
          lunch: d.lunch,
          snack: d.snack,
          dinner: d.dinner,
        };
        await tx.mealMenu.upsert({
          where: { weekStart_day: { weekStart: asDate(data.weekStart), day: d.day } },
          create: { weekStart: asDate(data.weekStart), day: d.day, ...values },
          // Menyu o'zgarsa — qayta yuborish mumkin bo'lishi uchun belgi tozalanadi
          update: { ...values, sentAt: null },
        });
      }
      await audit(req, "menu.save", "meal_menu", data.weekStart, { days: data.days.length }, tx);
    });
    return loadWeek(data.weekStart);
  });

  /** Arxiv: oxirgi 12 hafta */
  app.get("/weeks", read, async (): Promise<{ items: MenuWeekSummary[] }> => {
    const rows = await prisma.mealMenu.groupBy({
      by: ["weekStart"],
      _count: { _all: true, sentAt: true },
      orderBy: { weekStart: "desc" },
      take: 12,
    });
    return {
      items: rows.map((r) => ({
        weekStart: iso(r.weekStart),
        days: r._count._all,
        sentDays: r._count.sentAt,
      })),
    };
  });

  app.get("/menu/recipients", full, async (): Promise<MenuRecipients> => menuRecipients());

  app.post("/menu/send", full, async (req) => {
    const { weekStart: start, day } = MenuSendSchema.parse(req.body);
    const r = await sendMenu(start, day);
    await audit(req, "menu.send", "meal_menu", start, { day: day ?? "hafta", sent: r.sent });
    return r;
  });
}

/** Rejali yuborish: har kuni MENU_SEND_TIME da ertangi kun menyusi (hali yuborilmagan bo'lsa) */
export async function sendTomorrowMenuIfDue(now = new Date()) {
  const tomorrow = addDays(tashkentToday(now), 1);
  const start = weekStart(tomorrow);
  const day = (new Date(`${tomorrow}T00:00:00Z`).getUTCDay() + 6) % 7;
  const row = await prisma.mealMenu.findUnique({
    where: { weekStart_day: { weekStart: asDate(start), day } },
  });
  if (!row || row.sentAt || !MEALS.some((m) => row[m])) return null;
  return sendMenu(start, day);
}
