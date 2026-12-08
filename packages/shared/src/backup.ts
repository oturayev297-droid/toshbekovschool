import { z } from "zod";

// Avtomatik kunlik zaxira (21-bosqich): alohida cron servisi (apps/backup) natijani API'ga yuboradi,
// API uni BackupRun jadvaliga yozadi va direktorga Telegram orqali qisqa holat xabarini navbatga qo'yadi.

/** Zaxira olish vaqti (Toshkent) — Railway cron: "0 22 * * *" (UTC) */
export const BACKUP_TIME = "03:00";
/** Necha kunlik zaxiralar saqlanadi */
export const BACKUP_RETENTION_DAYS = 30;
/** Muddatdan eski bo'lsa ham o'chirilmaydigan eng yangi zaxiralar soni (zaxira uzilib qolsa — oxirgilari qoladi) */
export const BACKUP_KEEP_MIN = 3;
/** Shuncha soatdan beri muvaffaqiyatli zaxira bo'lmasa — direktorga ogohlantirish */
export const BACKUP_STALE_HOURS = 36;
/** Ogohlantirish shu oraliqdan tez takrorlanmaydi */
export const BACKUP_STALE_REPEAT_HOURS = 12;

export const BACKUP_STAGES = [
  "sozlama",
  "dump",
  "tiklash",
  "shifrlash",
  "yuklash",
  "tozalash",
] as const;
export type BackupStage = (typeof BACKUP_STAGES)[number];

export const BackupReportSchema = z
  .object({
    status: z.enum(["ok", "xato"]),
    startedAt: z.string().datetime(),
    finishedAt: z.string().datetime(),
    /** Shifrlangan fayl hajmi (bayt) */
    sizeBytes: z.number().int().nonnegative().optional(),
    tableCount: z.number().int().nonnegative().optional(),
    rowCount: z.number().int().nonnegative().optional(),
    /** Vaqtinchalik bazaga tiklab, jadval/qator sonlari solishtirildi */
    restoreVerified: z.boolean(),
    objectKey: z.string().max(300).optional(),
    deletedOld: z.number().int().nonnegative().optional(),
    stage: z.enum(BACKUP_STAGES).optional(),
    error: z.string().max(300).optional(),
  })
  .refine((r) => r.status === "xato" || (r.restoreVerified && r.objectKey && r.sizeBytes), {
    message: "Muvaffaqiyatli zaxira tiklash sinovidan o'tgan va yuklangan bo'lishi kerak",
  });
export type BackupReport = z.infer<typeof BackupReportSchema>;

/** 1536 → "1.5 KB" */
export function formatBytes(n: number): string {
  if (n < 1024) return `${n} B`;
  const units = ["KB", "MB", "GB"];
  let v = n / 1024;
  let i = 0;
  while (v >= 1024 && i < units.length - 1) {
    v /= 1024;
    i++;
  }
  return `${v.toFixed(v < 10 ? 1 : 0)} ${units[i]}`;
}

const group = (n: number) => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, " ");

/** ISO vaqt → "08.12.2026 03:00" (Toshkent, UTC+5) */
export function tashkentStamp(iso: string): string {
  const d = new Date(Date.parse(iso) + 5 * 3600_000).toISOString();
  return `${d.slice(8, 10)}.${d.slice(5, 7)}.${d.slice(0, 4)} ${d.slice(11, 16)}`;
}

const STAGE_LABEL: Record<BackupStage, string> = {
  sozlama: "sozlamalar",
  dump: "bazadan nusxa olish",
  tiklash: "tiklash sinovi",
  shifrlash: "shifrlash",
  yuklash: "tashqi xotiraga yuklash",
  tozalash: "eski zaxiralarni o'chirish",
};

export function backupOkText(r: BackupReport): string {
  return [
    `✅ Zaxira tayyor — ${tashkentStamp(r.finishedAt)}`,
    `Hajm: ${formatBytes(r.sizeBytes ?? 0)} (shifrlangan)`,
    `Jadvallar: ${r.tableCount ?? 0}, qatorlar: ${group(r.rowCount ?? 0)}`,
    "Tiklash sinovi: o'tdi",
    ...(r.deletedOld ? [`Muddati o'tgan ${r.deletedOld} ta eski zaxira o'chirildi`] : []),
    ...(r.error ? [`Diqqat: ${r.error}`] : []),
    "— ToshbekovSchool",
  ].join("\n");
}

export function backupFailText(r: BackupReport): string {
  return [
    `⚠️ Zaxira OLINMADI — ${tashkentStamp(r.finishedAt)}`,
    `Bosqich: ${r.stage ? STAGE_LABEL[r.stage] : "noma'lum"}`,
    ...(r.error ? [`Xato: ${r.error}`] : []),
    "Railway'dagi «backup» servisi loglarini tekshiring yoki dasturchiga xabar bering. — ToshbekovSchool",
  ].join("\n");
}

export function backupStaleText(hours: number, lastOkIso: string | null): string {
  return [
    `⚠️ ${hours} soatdan beri muvaffaqiyatli zaxira yo'q.`,
    lastOkIso ? `Oxirgi zaxira: ${tashkentStamp(lastOkIso)}` : "Hali birorta ham zaxira olinmagan.",
    "Railway'dagi «backup» servisini tekshiring. — ToshbekovSchool",
  ].join("\n");
}
