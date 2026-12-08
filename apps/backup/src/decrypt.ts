import { existsSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { decryptFile } from "./crypto";

/**
 * Haqiqiy tiklash uchun shifrni ochish (egasining kompyuterida):
 *   pnpm --filter @toshbekov/backup decrypt -- --key <maxfiy kalit fayli> --file <x.dump.age> --out <db.dump>
 * Natija — oddiy pg_dump fayli (pg_restore bilan tiklanadi). Ish tugagach --out faylni O'CHIRING:
 * unda parol xeshlari va bolalar ma'lumotlari ochiq turadi.
 */
const args = process.argv.slice(2).filter((a) => a !== "--");
const opt = (n: string) => {
  const i = args.indexOf(`--${n}`);
  return i >= 0 ? args[i + 1] : undefined;
};
const [key, file, out] = [opt("key"), opt("file"), opt("out")];
if (!key || !file || !out) {
  process.stderr.write(
    "Foydalanish: decrypt --key <maxfiy kalit> --file <x.dump.age> --out <db.dump>\n",
  );
  process.exit(2);
}
if (existsSync(out)) {
  process.stderr.write("--out fayli allaqachon bor — ustidan yozilmaydi.\n");
  process.exit(2);
}
const identity = (await readFile(key, "utf8"))
  .split(/\r?\n/)
  .find((l) => l.startsWith("AGE-SECRET-KEY-"));
if (!identity) {
  process.stderr.write("Kalit faylida AGE-SECRET-KEY topilmadi.\n");
  process.exit(2);
}
await decryptFile(file, out, identity);
process.stdout.write(`Ochildi: ${out}\nTiklagach bu faylni o'chiring.\n`);
