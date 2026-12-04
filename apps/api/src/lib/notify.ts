import type { Prisma } from "@prisma/client";
import { DormSettingsSchema, morningMessage } from "@toshbekov/shared";
import { DORM_DEFAULTS } from "../modules/settings/routes";
import { prisma } from "../db";

export const NOT_LINKED = "Telegram ulanmagan";

/** Yotoqxona sozlamalari (smena vaqti, bekor qilish oynasi) */
export async function dormSettings(tx: Prisma.TransactionClient = prisma) {
  const row = await tx.schoolSetting.findUnique({ where: { key: "dorm" } });
  const parsed = DormSettingsSchema.safeParse(row?.value);
  return parsed.success ? parsed.data : DORM_DEFAULTS;
}

/**
 * Ertalabgi BIRLASHGAN xabar (turdi + darsga tushdi): ikkala vaqt ma'lum bo'lganda, har ota-onaga
 * bitta xabar navbatga qo'yiladi — `undoSeconds` soniyadan keyin yuboriladi (shu oynada bekor qilish
 * mumkin). Bir yozuv uchun faol (bekor qilinmagan) xabar bo'lsa — qayta yaratilmaydi.
 * Telegramga ulanmagan ota-ona uchun yozuv "xato" holatida jurnalga tushadi (qayta urinish mumkin).
 * Qaytaradi: navbatga qo'yilgan (ulangan) va ulanmagani uchun ketmaydigan xabarlar soni.
 */
export async function scheduleMorning(
  tx: Prisma.TransactionClient,
  logIds: string[],
): Promise<{ queued: number; notLinked: number }> {
  const none = { queued: 0, notLinked: 0 };
  if (logIds.length === 0) return none;
  const logs = await tx.dormLog.findMany({
    where: {
      id: { in: logIds },
      wake: { not: null },
      lesson: { not: null },
      cancelledAt: null,
    },
    include: {
      student: {
        select: {
          id: true,
          fullName: true,
          parents: { include: { parent: true } },
        },
      },
    },
  });
  if (logs.length === 0) return none;
  const active = await tx.notificationLog.findMany({
    where: { kind: "dorm", refId: { in: logs.map((l) => l.id) }, status: { not: "bekor" } },
    select: { refId: true },
  });
  const done = new Set(active.map((a) => a.refId));
  const { undoSeconds } = await dormSettings(tx);
  const sendAfter = new Date(Date.now() + undoSeconds * 1000);
  let queued = 0;
  let notLinked = 0;
  for (const log of logs) {
    if (done.has(log.id)) continue;
    const text = morningMessage({
      fullName: log.student.fullName,
      wake: log.wake!,
      lesson: log.lesson!,
    });
    for (const { parent } of log.student.parents) {
      await tx.notificationLog.create({
        data: {
          kind: "dorm",
          recipient: parent.telegramChatId ?? `parent:${parent.id}`,
          payload: {
            text,
            parentId: parent.id,
            parentName: parent.fullName,
            studentId: log.student.id,
            studentName: log.student.fullName,
          },
          status: parent.telegramChatId ? "kutilmoqda" : "xato",
          error: parent.telegramChatId ? null : NOT_LINKED,
          sendAfter,
          refId: log.id,
        },
      });
      if (parent.telegramChatId) queued++;
      else notLinked++;
    }
  }
  return { queued, notLinked };
}

/** Bekor qilish oynasidagi (hali yuborilmagan) xabarlarni bekor qiladi; yuborilgan bo'lsa — false */
export async function cancelPending(tx: Prisma.TransactionClient, logId: string) {
  const rows = await tx.notificationLog.findMany({
    where: { kind: "dorm", refId: logId, status: { not: "bekor" } },
  });
  if (
    rows.some(
      (r) =>
        r.status === "yetkazildi" ||
        (r.sendAfter && r.sendAfter <= new Date() && r.status !== "xato"),
    )
  )
    return false;
  await tx.notificationLog.updateMany({
    where: { id: { in: rows.map((r) => r.id) } },
    data: { status: "bekor" },
  });
  return true;
}
