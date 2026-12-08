import { createHash } from "node:crypto";
import { createReadStream } from "node:fs";
import { mkdtemp, rm, stat, unlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import {
  BACKUP_KEEP_MIN,
  BACKUP_RETENTION_DAYS,
  type BackupReport,
  type BackupStage,
} from "@toshbekov/shared";
import { encryptFile, RECIPIENT_RE } from "./crypto";
import { dumpWithCounts, restoreAndCount, withTempCluster } from "./pg";
import {
  compareCounts,
  normalizePrefix,
  objectBase,
  sanitizeError,
  selectExpired,
  totalRows,
} from "./plan";
import { dirStorage, s3Storage, type Storage } from "./storage";

/**
 * Kunlik zaxira (Railway cron, 03:00 Toshkent):
 * 1) pg_dump (izchil snapshot) + qator sonlari → konteynerning vaqtinchalik papkasiga;
 * 2) TIKLASH SINOVI: dump vaqtinchalik bo'sh bazaga tiklanadi, jadval/qator sonlari solishtiriladi;
 * 3) faqat sinovdan o'tsa — age bilan shifrlanadi (ochiq kalit), shifrlanmagan dump darhol o'chiriladi;
 * 4) shifrlangan fayl + manifest tashqi xotiraga (B2/R2) yuklanadi;
 * 5) 30 kundan eski zaxiralar o'chiriladi; 6) natija API'ga (BackupRun + direktorga Telegram).
 * Shifrlanmagan fayl konteynerdan tashqariga chiqmaydi va ish oxirida papka butunlay o'chiriladi.
 */

const log = (msg: string) => process.stdout.write(`[zaxira] ${msg}\n`);

function env(name: string): string {
  const v = process.env[name]?.trim();
  if (!v) throw new Error(`${name} berilmagan`);
  return v;
}

function storageFromEnv(): Storage {
  if (process.env.BACKUP_STORAGE === "dir") return dirStorage(env("BACKUP_DIR"));
  return s3Storage({
    endpoint: env("BACKUP_S3_ENDPOINT"),
    region: process.env.BACKUP_S3_REGION?.trim() || "auto",
    bucket: env("BACKUP_S3_BUCKET"),
    accessKeyId: env("BACKUP_S3_ACCESS_KEY_ID"),
    secretAccessKey: env("BACKUP_S3_SECRET_ACCESS_KEY"),
  });
}

const sha256 = (file: string) =>
  new Promise<string>((resolve, reject) => {
    const h = createHash("sha256");
    createReadStream(file)
      .on("data", (d) => h.update(d))
      .on("error", reject)
      .on("end", () => resolve(h.digest("hex")));
  });

async function report(r: BackupReport): Promise<boolean> {
  const base = process.env.API_INTERNAL_URL?.trim();
  const secret = process.env.BACKUP_API_SECRET?.trim();
  if (!base || !secret) {
    log("API_INTERNAL_URL / BACKUP_API_SECRET berilmagan — natija API'ga yuborilmadi");
    return false;
  }
  for (let i = 1; i <= 3; i++) {
    try {
      const res = await fetch(`${base.replace(/\/$/, "")}/api/internal/backup/report`, {
        method: "POST",
        headers: { "content-type": "application/json", "x-backup-secret": secret },
        body: JSON.stringify(r),
        signal: AbortSignal.timeout(15_000),
      });
      if (res.ok) return true;
      log(`API javobi ${res.status} (urinish ${i})`);
    } catch {
      log(`API'ga ulanib bo'lmadi (urinish ${i})`);
    }
    await new Promise((ok) => setTimeout(ok, 3000 * i));
  }
  return false;
}

export async function runBackup(now = new Date()): Promise<BackupReport> {
  const startedAt = now.toISOString();
  let stage: BackupStage = "sozlama";
  const work = await mkdtemp(path.join(tmpdir(), "zaxira-"));
  try {
    const databaseUrl = env("DATABASE_URL");
    const recipient = env("BACKUP_AGE_RECIPIENT");
    if (!RECIPIENT_RE.test(recipient))
      throw new Error("BACKUP_AGE_RECIPIENT noto'g'ri (age1... ochiq kalit kerak)");
    const storage = storageFromEnv();
    const prefix = normalizePrefix(process.env.BACKUP_PREFIX ?? "zaxira/");
    const days = Number(process.env.BACKUP_RETENTION_DAYS) || BACKUP_RETENTION_DAYS;

    stage = "dump";
    const dump = path.join(work, "db.dump");
    log("bazadan nusxa olinmoqda");
    const { counts, serverVersion } = await dumpWithCounts(databaseUrl, dump);

    stage = "tiklash";
    log("tiklash sinovi: vaqtinchalik bazaga tiklanmoqda");
    const restored = await withTempCluster(work, (url) => restoreAndCount(dump, url));
    const diffs = compareCounts(counts, restored);
    if (diffs.length) throw new Error(`Tiklangan baza mos emas: ${diffs.slice(0, 3).join("; ")}`);
    log(`tiklash sinovi o'tdi: ${Object.keys(counts).length} jadval, ${totalRows(counts)} qator`);

    stage = "shifrlash";
    const enc = path.join(work, "db.dump.age");
    await encryptFile(dump, enc, recipient);
    await unlink(dump); // shifrlanmagan nusxa darhol o'chiriladi
    const { size } = await stat(enc);
    const base = objectBase(prefix, now);
    const manifestFile = path.join(work, "manifest.json");
    await writeFile(
      manifestFile,
      JSON.stringify(
        {
          createdAt: startedAt,
          serverVersion,
          format: "pg_dump custom (-Fc), age X25519",
          file: `${base}.dump.age`,
          sizeBytes: size,
          sha256: await sha256(enc),
          recipient,
          restoreVerified: true,
          tableCount: Object.keys(counts).length,
          rowCount: totalRows(counts),
          tables: counts,
        },
        null,
        2,
      ),
    );

    stage = "yuklash";
    log("tashqi xotiraga yuklanmoqda");
    await storage.put(`${base}.dump.age`, enc, "application/octet-stream");
    await storage.put(`${base}.manifest.json`, manifestFile, "application/json");

    // Eski zaxiralarni o'chirish xato bersa ham bugungi zaxira yaroqli — "ok", lekin ogohlantirish bilan
    let deletedOld = 0;
    let cleanupError: string | undefined;
    try {
      const expired = selectExpired(await storage.list(prefix), now, days, BACKUP_KEEP_MIN, [
        `${base}.dump.age`,
      ]);
      if (expired.length) await storage.remove(expired);
      deletedOld = expired.filter((k) => k.endsWith(".dump.age")).length;
    } catch (e) {
      cleanupError = `Eski zaxiralarni o'chirib bo'lmadi: ${sanitizeError(e)}`.slice(0, 300);
      log(cleanupError);
    }
    log(`tayyor; eski zaxiralar o'chirildi: ${deletedOld}`);

    return {
      status: "ok",
      startedAt,
      finishedAt: new Date().toISOString(),
      sizeBytes: size,
      tableCount: Object.keys(counts).length,
      rowCount: totalRows(counts),
      restoreVerified: true,
      objectKey: `${base}.dump.age`,
      deletedOld,
      ...(cleanupError ? { stage: "tozalash" as const, error: cleanupError } : {}),
    };
  } catch (e) {
    const error = sanitizeError(e);
    log(`XATO (${stage}): ${error}`);
    return {
      status: "xato",
      startedAt,
      finishedAt: new Date().toISOString(),
      restoreVerified: false,
      stage,
      error,
    };
  } finally {
    await rm(work, { recursive: true, force: true }).catch(() => undefined);
  }
}

// To'g'ridan-to'g'ri ishga tushirilganda (cron): zaxira → API'ga hisobot → chiqish kodi
const isMain = process.argv[1] && /index\.(c?js|ts)$/.test(process.argv[1]);
if (isMain) {
  runBackup()
    .then(async (r) => {
      const sent = await report(r);
      process.exit(r.status === "ok" && sent ? 0 : 1);
    })
    .catch(() => process.exit(1));
}
