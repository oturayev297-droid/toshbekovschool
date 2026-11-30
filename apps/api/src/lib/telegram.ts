import type { Prisma } from "@prisma/client";

/**
 * Telegram bot havolalari (deep link). Bot username kodga qotirilmaydi — BOT_USERNAME env.
 * Havola: https://t.me/<bot>?start=<KOD> — Telegram'da «Start» bosilganda bot `/start KOD` oladi.
 */

/** Xodim (direktor) ulanish kodi muddati — qisqa, bir marta ishlaydi */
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
