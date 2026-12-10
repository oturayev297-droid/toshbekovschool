import { timingSafeEqual } from "node:crypto";
import type { Prisma } from "@prisma/client";
import type { FastifyInstance, FastifyRequest } from "fastify";
import {
  normalizePhone,
  SelfLinkTokenSchema,
  TelegramLinkPayloadSchema,
  type TelegramLinkKind,
} from "@toshbekov/shared";
import { z } from "zod";
import { prisma } from "../../db";
import { AppError } from "../../lib/errors";
import { hashLinkToken, STAFF_CODE_TTL_MS } from "../../lib/telegram";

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
  code: TelegramLinkPayloadSchema,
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

/** Bitta chat — bitta ota-ona: shu chat boshqasiga ulangan bo'lsa ajratiladi */
async function linkParent(tx: Prisma.TransactionClient, parentId: string, chatId: string) {
  await tx.parent.updateMany({
    where: { telegramChatId: chatId, NOT: { id: parentId } },
    data: { telegramChatId: null, telegramLinked: false },
  });
  await tx.parent.update({
    where: { id: parentId },
    data: {
      telegramChatId: chatId,
      telegramLinked: true,
      telegramCode: null,
      telegramCodeExpiresAt: null,
    },
  });
}

const kindOf = (role: string): TelegramLinkKind =>
  role === "direktor" ? "director" : role === "oquvchi" ? "student" : "staff";

/**
 * Token bilan ulash: xesh bo'yicha topiladi, 10 daqiqa ichida va faqat bir marta
 * (token tranzaksiyada o'chiriladi — parallel ikkinchi so'rov uni topa olmaydi).
 * Ota-ona — ota-ona yozuviga, qolgan rollar — xodim ulanishiga (bir hisob — bitta chat).
 * Audit: telegram.link (token va chat id yozilmaydi).
 */
async function linkSelf(token: string, chatId: string) {
  const hash = hashLinkToken(token);
  const res = await prisma.$transaction(async (tx) => {
    const row = await tx.telegramLink.findFirst({
      where: { code: hash, chatId: null },
      include: { user: { include: { parent: true } } },
    });
    if (!row) return null;
    const claimed = await tx.telegramLink.deleteMany({ where: { id: row.id, code: hash } });
    if (claimed.count !== 1) return null;
    if (row.createdAt.getTime() <= Date.now() - STAFF_CODE_TTL_MS || !row.user.active)
      return "expired" as const;
    const { user } = row;
    const kind: TelegramLinkKind =
      user.role === "otaona" && user.parent ? "parent" : kindOf(user.role);
    if (kind === "parent") await linkParent(tx, user.parent!.id, chatId);
    else {
      await tx.telegramLink.deleteMany({ where: { userId: user.id, chatId: { not: null } } });
      await tx.telegramLink.create({ data: { userId: user.id, chatId, linkedAt: new Date() } });
    }
    await tx.auditLog.create({
      data: {
        actorId: user.id,
        actorName: `${user.fullName} (${user.role})`,
        action: "telegram.link",
        entity: kind === "parent" ? "parent" : "user",
        entityId: kind === "parent" ? user.parent!.id : user.id,
        details: { via: "bot" },
      },
    });
    return { ok: true as const, fullName: user.fullName, kind };
  });
  // Eskirgan token ham o'chirildi (tranzaksiya yakunlandi) — javob: ulanmadi
  return res && res !== "expired" ? res : { ok: false as const };
}

/**
 * Telegram bot uchun ichki API (apps/bot alohida servis — bazaga to'g'ridan-to'g'ri ulanmaydi):
 * ota-onani bir martalik kod bilan ulash va xabarlar navbati (outbox).
 */
export async function internalRoutes(app: FastifyInstance) {
  app.addHook("preHandler", async (req) => requireBot(req));

  app.post("/telegram/link", async (req) => {
    const { code, chatId } = LinkSchema.parse(req.body);
    // 1) O'z hisobini ulash tokeni (Profilim / AI Xodim; barcha rollar): bazada faqat xeshi
    if (SelfLinkTokenSchema.safeParse(code).success) return linkSelf(code, chatId);
    // 2) Ota-onaning 8 belgili kodi (xodim beradi, 24 soat)
    const parent = await prisma.parent.findFirst({
      where: { telegramCode: code, telegramCodeExpiresAt: { gt: new Date() } },
    });
    if (!parent) return { ok: false as const };
    await prisma.$transaction((tx) => linkParent(tx, parent.id, chatId));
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
