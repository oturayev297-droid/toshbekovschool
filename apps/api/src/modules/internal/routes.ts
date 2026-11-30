import { timingSafeEqual } from "node:crypto";
import type { FastifyInstance, FastifyRequest } from "fastify";
import { normalizePhone, TelegramCodeSchema, type TelegramLinkKind } from "@toshbekov/shared";
import { z } from "zod";
import { prisma } from "../../db";
import { AppError } from "../../lib/errors";
import { STAFF_CODE_TTL_MS } from "../../lib/telegram";

/** Bitta xabar uchun maksimal urinishlar; keyin — "xato" (jurnaldan qo'lda qayta yuboriladi) */
export const MAX_ATTEMPTS = 5;
/** Olingan xabar shu vaqt ichida natija qaytarilmasa — qayta navbatga tushadi */
const LEASE_MS = 60_000;

/** Bot so'rovi: x-bot-secret = BOT_API_SECRET (env). Kalit berilmagan bo'lsa — ichki API o'chiq */
function requireBot(req: FastifyRequest) {
  const secret = process.env.BOT_API_SECRET;
  if (!secret || secret.length < 16)
    throw new AppError("FORBIDDEN", "Bot API sozlanmagan (BOT_API_SECRET)");
  const got = req.headers["x-bot-secret"];
  const a = Buffer.from(typeof got === "string" ? got : "");
  const b = Buffer.from(secret);
  if (a.length !== b.length || !timingSafeEqual(a, b)) {
    // So'rov loglari o'chirilgan yo'llarda ham ko'rinsin (kalit qiymati yozilmaydi)
    req.log.warn({ url: req.url, ip: req.ip }, "Bot ichki API: noto'g'ri kalit");
    throw new AppError("UNAUTHORIZED", "Bot kaliti noto'g'ri");
  }
}

const LinkSchema = z.object({
  code: TelegramCodeSchema,
  chatId: z.string().regex(/^-?\d{1,20}$/),
});
const ResultSchema = z.object({ ok: z.boolean(), error: z.string().max(300).optional() });
const IdParams = z.object({ id: z.string().uuid() });

export const TEST_MODE_ERROR = "Sinov rejimi: faqat sinov raqamlariga yuboriladi";

/**
 * Yetkazish rejimi (xavfsiz standart):
 * - TELEGRAM_DELIVERY=all — hammaga yuboriladi;
 * - aks holda SINOV rejimi: faqat TELEGRAM_TEST_PHONES (vergul bilan, +998...) raqamli ota-ona
 *   yoki xodim chatlariga. Qolgan xabarlar yuborilmaydi — jurnalda "xato" (sinov rejimi) bo'lib
 *   qoladi va keyin qo'lda qayta yuborilishi mumkin.
 * Qaytadi: null — cheklov yo'q; Set — ruxsat etilgan chat id'lar.
 */
export async function allowedChats(): Promise<Set<string> | null> {
  if (process.env.TELEGRAM_DELIVERY === "all") return null;
  const phones = (process.env.TELEGRAM_TEST_PHONES ?? "")
    .split(",")
    .map((s) => normalizePhone(s.trim()))
    .filter(Boolean);
  if (!phones.length) return new Set();
  const [parents, links] = await Promise.all([
    prisma.parent.findMany({
      where: { phone: { in: phones }, telegramChatId: { not: null } },
      select: { telegramChatId: true },
    }),
    prisma.telegramLink.findMany({
      where: { chatId: { not: null }, user: { phone: { in: phones } } },
      select: { chatId: true },
    }),
  ]);
  return new Set([...parents.map((p) => p.telegramChatId!), ...links.map((l) => l.chatId!)]);
}

/**
 * Telegram bot uchun ichki API (apps/bot alohida servis — bazaga to'g'ridan-to'g'ri ulanmaydi):
 * ota-onani bir martalik kod bilan ulash va xabarlar navbati (outbox).
 */
export async function internalRoutes(app: FastifyInstance) {
  app.addHook("preHandler", async (req) => requireBot(req));

  app.post("/telegram/link", async (req) => {
    const { code, chatId } = LinkSchema.parse(req.body);
    const parent = await prisma.parent.findFirst({
      where: { telegramCode: code, telegramCodeExpiresAt: { gt: new Date() } },
    });
    if (!parent) {
      // Xodim (direktor) ulanishi: hisobotlar sahifasidan olingan kod (10 daqiqa, bir marta)
      const link = await prisma.telegramLink.findFirst({
        where: { code, chatId: null, createdAt: { gt: new Date(Date.now() - STAFF_CODE_TTL_MS) } },
        include: { user: { select: { fullName: true, role: true } } },
      });
      if (!link) return { ok: false as const };
      await prisma.$transaction([
        prisma.telegramLink.deleteMany({ where: { userId: link.userId, chatId: { not: null } } }),
        prisma.telegramLink.update({
          where: { id: link.id },
          data: { chatId, code: null, linkedAt: new Date() },
        }),
      ]);
      return {
        ok: true as const,
        fullName: link.user.fullName,
        kind: (link.user.role === "direktor" ? "director" : "staff") satisfies TelegramLinkKind,
      };
    }
    await prisma.$transaction([
      // Bitta chat — bitta ota-ona: shu chat boshqasiga ulangan bo'lsa ajratiladi
      prisma.parent.updateMany({
        where: { telegramChatId: chatId, NOT: { id: parent.id } },
        data: { telegramChatId: null, telegramLinked: false },
      }),
      prisma.parent.update({
        where: { id: parent.id },
        data: {
          telegramChatId: chatId,
          telegramLinked: true,
          telegramCode: null,
          telegramCodeExpiresAt: null,
        },
      }),
    ]);
    return {
      ok: true as const,
      fullName: parent.fullName,
      kind: "parent" satisfies TelegramLinkKind,
    };
  });

  /** Yuborish vaqti kelgan xabarlarni olish (lease bilan — ikki marta yuborilmaydi) */
  // Bot bu so'rovni har bir necha soniyada yuboradi — oddiy so'rov loglari yozilmaydi (faqat xato)
  app.post("/outbox/claim", { logLevel: "warn" }, async () => {
    const now = new Date();
    const due = await prisma.notificationLog.findMany({
      where: {
        status: { in: ["kutilmoqda", "navbatda"] },
        sendAfter: { lte: now },
        NOT: { recipient: { startsWith: "parent:" } },
      },
      orderBy: { sendAfter: "asc" },
      take: 20,
    });
    const claimed: { id: string; chatId: string; text: string }[] = [];
    const allowed = await allowedChats();
    for (const m of due) {
      // Sinov rejimi: ruxsat etilmagan chatga yuborilmaydi (avtomatik qayta urinilmaydi)
      if (allowed && !allowed.has(m.recipient)) {
        await prisma.notificationLog.updateMany({
          where: { id: m.id, status: m.status },
          data: { status: "xato", error: TEST_MODE_ERROR },
        });
        continue;
      }
      // Optimistik qulf: boshqa bot nusxasi olgan bo'lsa — o'tkazib yuboriladi
      const r = await prisma.notificationLog.updateMany({
        where: { id: m.id, status: m.status, sendAfter: m.sendAfter },
        data: {
          status: "navbatda",
          attempts: { increment: 1 },
          sendAfter: new Date(now.getTime() + LEASE_MS),
        },
      });
      if (r.count === 1)
        claimed.push({
          id: m.id,
          chatId: m.recipient,
          text: String((m.payload as Record<string, unknown> | null)?.text ?? ""),
        });
    }
    return { items: claimed };
  });

  app.post("/outbox/:id/result", async (req) => {
    const { id } = IdParams.parse(req.params);
    const { ok, error } = ResultSchema.parse(req.body);
    const m = await prisma.notificationLog.findUnique({ where: { id } });
    if (!m) throw new AppError("NOT_FOUND", "Xabar topilmadi");
    if (m.status === "bekor") return { status: m.status };
    const data = ok
      ? { status: "yetkazildi" as const, sentAt: new Date(), error: null }
      : m.attempts >= MAX_ATTEMPTS
        ? { status: "xato" as const, error: error ?? "Yuborilmadi" }
        : {
            status: "navbatda" as const,
            error: error ?? "Yuborilmadi",
            // Qayta urinish: 15, 30, 45 ... soniyadan keyin
            sendAfter: new Date(Date.now() + 15_000 * m.attempts),
          };
    const u = await prisma.notificationLog.update({ where: { id }, data });
    return { status: u.status };
  });
}
