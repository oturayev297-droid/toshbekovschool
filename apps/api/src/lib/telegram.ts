import { createHash, randomBytes } from "node:crypto";
import type { Prisma } from "@prisma/client";
import type { TelegramCode } from "@toshbekov/shared";
import { prisma } from "../db";

/**
 * Telegram bot havolalari (deep link). Bot username kodga qotirilmaydi — BOT_USERNAME env.
 * Havola: https://t.me/<bot>?start=<KOD> — Telegram'da «Start» bosilganda bot `/start KOD` oladi.
 */

/** O'z hisobini ulash tokeni muddati (barcha rollar) — qisqa, bir marta ishlaydi */
export const STAFF_CODE_TTL_MS = 10 * 60 * 1000;

/** BOT_USERNAME ("@ToshbekovEDUbot" yoki "ToshbekovEDUbot"); noto'g'ri yoki bo'sh bo'lsa — null */
export function botUsername(): string | null {
  const raw = (process.env.BOT_USERNAME ?? "").trim().replace(/^@/, "");
  return /^[A-Za-z][A-Za-z0-9_]{4,31}$/.test(raw) ? raw : null;
}

/** Deep link; bot sozlanmagan bo'lsa null (UI faqat kodni ko'rsatadi — qo'lda yuborish zaxira) */
export function botLink(code: string): string | null {
  const u = botUsername();
  return u ? `https://t.me/${u}?start=${encodeURIComponent(code)}` : null;
}

/**
 * Uzilgan chatga navbatda turgan xabarlarni bekor qilish (uzilgandan keyin yuborilmasin).
 * Qaytadi: bekor qilingan xabarlar soni.
 */
export async function cancelPendingFor(
  tx: Prisma.TransactionClient,
  chatIds: string[],
): Promise<number> {
  if (!chatIds.length) return 0;
  const r = await tx.notificationLog.updateMany({
    where: { recipient: { in: chatIds }, status: { in: ["kutilmoqda", "navbatda"] } },
    data: { status: "bekor", error: "Telegram uzildi" },
  });
  return r.count;
}

/** Token bazada faqat SHA-256 xeshi sifatida saqlanadi (telegram_links.code) */
export const hashLinkToken = (token: string) => createHash("sha256").update(token).digest("hex");

/**
 * O'z Telegramini ulash tokeni (har qanday rol, faqat o'z hisobi uchun):
 * 30 bayt kripto-tasodifiy (base64url, 40 belgi), bazada xesh, 10 daqiqa, bir marta.
 * Yangi token shu foydalanuvchining ishlatilmagan eski tokenlarini bekor qiladi;
 * hammaning muddati o'tgan ishlatilmagan tokenlari ham tozalanadi. Token logga yozilmaydi.
 */
export async function issueSelfLinkToken(userId: string): Promise<TelegramCode> {
  const token = randomBytes(30).toString("base64url");
  const now = Date.now();
  await prisma.$transaction([
    prisma.telegramLink.deleteMany({
      where: {
        chatId: null,
        OR: [{ userId }, { createdAt: { lt: new Date(now - STAFF_CODE_TTL_MS) } }],
      },
    }),
    prisma.telegramLink.create({ data: { userId, code: hashLinkToken(token) } }),
  ]);
  return {
    code: token,
    expiresAt: new Date(now + STAFF_CODE_TTL_MS).toISOString(),
    link: botLink(token),
  };
}
