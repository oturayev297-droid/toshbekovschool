import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { decryptFile } from "./crypto";
import { restoreAndCount, withTempCluster } from "./pg";
import { compareCounts, totalRows, type Counts } from "./plan";
import { s3Storage } from "./storage";

/**
 * QO'LDA tiklash tekshiruvi (egasining kompyuterida, maxfiy kalit bilan):
 *   pnpm --filter @toshbekov/backup verify -- --key <maxfiy kalit fayli> --file <x.dump.age> [--manifest <x.manifest.json>]
 *   pnpm --filter @toshbekov/backup verify -- --key <fayl> --s3 <zaxira/2026/12/toshbekov-....dump.age>   (BACKUP_S3_* env bilan)
 * Shifrlangan fayl ochiladi, vaqtinchalik bo'sh bazaga tiklanadi va jadval/qator sonlari manifest bilan
 * solishtiriladi. Ochilgan dump va vaqtinchalik baza oxirida o'chiriladi. Ma'lumotning o'zi chiqarilmaydi.
 */
const args = process.argv.slice(2).filter((a) => a !== "--");
const opt = (name: string) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 ? args[i + 1] : undefined;
};
const out = (s: string) => process.stdout.write(`${s}\n`);

const keyFile = opt("key");
if (!keyFile || (!opt("file") && !opt("s3"))) {
  process.stderr.write(
    "Foydalanish: verify --key <maxfiy kalit> (--file <x.dump.age> | --s3 <kalit>) [--manifest <json>]\n",
  );
  process.exit(2);
}

const work = await mkdtemp(path.join(tmpdir(), "tiklash-"));
let ok = false;
try {
  const identity = (await readFile(keyFile, "utf8"))
    .split(/\r?\n/)
    .find((l) => l.startsWith("AGE-SECRET-KEY-"));
  if (!identity) throw new Error("Kalit faylida AGE-SECRET-KEY topilmadi");

  let enc = opt("file");
  let manifestPath = opt("manifest");
  const s3Key = opt("s3");
  if (s3Key) {
    const e = (n: string) => {
      const v = process.env[n]?.trim();
      if (!v) throw new Error(`${n} berilmagan`);
      return v;
    };
    const st = s3Storage({
      endpoint: e("BACKUP_S3_ENDPOINT"),
      region: process.env.BACKUP_S3_REGION?.trim() || "auto",
      bucket: e("BACKUP_S3_BUCKET"),
      accessKeyId: e("BACKUP_S3_ACCESS_KEY_ID"),
      secretAccessKey: e("BACKUP_S3_SECRET_ACCESS_KEY"),
    });
    enc = path.join(work, "db.dump.age");
    await st.get(s3Key, enc);
    manifestPath = path.join(work, "manifest.json");
    await st.get(s3Key.replace(/\.dump\.age$/, ".manifest.json"), manifestPath);
    out("Yuklab olindi.");
  }
  const dump = path.join(work, "db.dump");
  await decryptFile(enc!, dump, identity);
  out("Shifr ochildi.");
  const restored = await withTempCluster(work, (url) => restoreAndCount(dump, url));
  out(`Tiklandi: ${Object.keys(restored).length} jadval, ${totalRows(restored)} qator.`);
  if (manifestPath) {
    const manifest = JSON.parse(await readFile(manifestPath, "utf8")) as { tables: Counts };
    const diffs = compareCounts(manifest.tables, restored);
    if (diffs.length) throw new Error(`Manifest bilan mos emas: ${diffs.join("; ")}`);
    out("Manifest bilan solishtirildi: barcha jadval va qator sonlari BIR XIL.");
  }
  ok = true;
} catch (e) {
  out(`XATO: ${e instanceof Error ? e.message : String(e)}`);
} finally {
  await rm(work, { recursive: true, force: true }).catch(() => undefined);
}
out(ok ? "NATIJA: tiklash sinovi O'TDI" : "NATIJA: tiklash sinovi O'TMADI");
process.exit(ok ? 0 : 1);
