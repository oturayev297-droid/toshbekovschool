import { timingSafeEqual } from "node:crypto";
import type { FastifyInstance, FastifyRequest } from "fastify";
import {
  BACKUP_STALE_HOURS,
  BACKUP_STALE_REPEAT_HOURS,
  backupFailText,
  backupOkText,
  BackupReportSchema,
  backupStaleText,
} from "@toshbekov/shared";
import { prisma } from "../../db";
import { AppError } from "../../lib/errors";

/**
 * Zaxira servisi (apps/backup, Railway cron) uchun ichki API: x-backup-secret = BACKUP_API_SECRET.
 * Bot kalitidan alohida — biri sizib chiqsa, ikkinchisiga ta'sir qilmaydi.
 */
function requireBackupSecret(req: FastifyRequest) {
  const secret = process.env.BACKUP_API_SECRET;
  if (!secret || secret.length < 16)
    throw new AppError("FORBIDDEN", "Zaxira API sozlanmagan (BACKUP_API_SECRET)");
  const got = req.headers["x-backup-secret"];
  const a = Buffer.from(typeof got === "string" ? got : "");
  const b = Buffer.from(secret);
  if (a.length !== b.length || !timingSafeEqual(a, b)) {
    req.log.warn({ url: req.url, ip: req.ip }, "Zaxira ichki API: noto'g'ri kalit");
    throw new AppError("UNAUTHORIZED", "Zaxira kaliti noto'g'ri");
  }
}

/** Holat xabarlari oluvchilari: Telegramga ulangan faol direktorlar (yuborishda sinov rejimi amal qiladi) */
const directorLinks = () =>
  prisma.telegramLink.findMany({
    where: { chatId: { not: null }, user: { role: "direktor", active: true } },
    select: { chatId: true },
  });

async function notifyDirectors(text: string, refId: string) {
  const links = await directorLinks();
  for (const l of links)
    await prisma.notificationLog.create({
      data: {
        kind: "backup",
        recipient: l.chatId!,
        payload: { text, parentName: "Direktor" },
        status: "kutilmoqda",
        sendAfter: new Date(),
        refId,
      },
    });
  return links.length;
}

export async function backupRoutes(app: FastifyInstance) {
  app.addHook("preHandler", async (req) => requireBackupSecret(req));

  app.post("/report", async (req) => {
    const r = BackupReportSchema.parse(req.body);
    // Cron javobni olmay qayta yuborsa — takror yozuv va takror xabar bo'lmaydi
    const dup = await prisma.backupRun.findFirst({
      where: { startedAt: new Date(r.startedAt), status: r.status },
      select: { id: true },
    });
    if (dup) return { id: dup.id, duplicate: true };
    const run = await prisma.backupRun.create({
      data: {
        status: r.status,
        startedAt: new Date(r.startedAt),
        finishedAt: new Date(r.finishedAt),
        sizeBytes: r.sizeBytes !== undefined ? BigInt(r.sizeBytes) : null,
        tableCount: r.tableCount ?? null,
        rowCount: r.rowCount ?? null,
        restoreVerified: r.restoreVerified,
        objectKey: r.objectKey ?? null,
        deletedOld: r.deletedOld ?? 0,
        stage: r.stage ?? null,
        error: r.error ?? null,
      },
    });
    const sent = await notifyDirectors(
      r.status === "ok" ? backupOkText(r) : backupFailText(r),
      `backup:${run.id}`,
    );
    if (r.status === "xato") req.log.warn({ stage: r.stage }, "kunlik zaxira muvaffaqiyatsiz");
    return { id: run.id, notified: sent };
  });
}

const WATCH_SINCE = "backup.watch_since";
const STALE_ALERT_AT = "backup.stale_alert_at";

/**
 * Zaxira kuzatuvchisi (API ichida, har soat): oxirgi muvaffaqiyatli zaxiradan BACKUP_STALE_HOURS
 * o'tgan bo'lsa — direktorga ogohlantirish (BACKUP_STALE_REPEAT_HOURS da ko'pi bilan bir marta).
 * Hali birorta zaxira bo'lmasa — hisob kuzatuv boshlangan vaqtdan (bazada saqlanadi, qayta ishga
 * tushishda yo'qolmaydi). Qaytaradi: ogohlantirish yuborildimi.
 */
export async function checkBackupFreshness(now = new Date()): Promise<boolean> {
  const last = await prisma.backupRun.findFirst({
    where: { status: "ok" },
    orderBy: { finishedAt: "desc" },
    select: { finishedAt: true },
  });
  let since = last?.finishedAt ?? null;
  if (!since) {
    const meta = await prisma.appMeta.upsert({
      where: { key: WATCH_SINCE },
      create: { key: WATCH_SINCE, value: now.toISOString() },
      update: {},
    });
    since = new Date(meta.value);
  }
  const hours = (now.getTime() - since.getTime()) / 3_600_000;
  if (hours < BACKUP_STALE_HOURS) return false;
  const alerted = await prisma.appMeta.findUnique({ where: { key: STALE_ALERT_AT } });
  if (alerted && now.getTime() - Date.parse(alerted.value) < BACKUP_STALE_REPEAT_HOURS * 3_600_000)
    return false;
  await prisma.appMeta.upsert({
    where: { key: STALE_ALERT_AT },
    create: { key: STALE_ALERT_AT, value: now.toISOString() },
    update: { value: now.toISOString() },
  });
  await notifyDirectors(
    backupStaleText(Math.floor(hours), last ? last.finishedAt.toISOString() : null),
    `backup-stale:${now.toISOString().slice(0, 13)}`,
  );
  return true;
}
