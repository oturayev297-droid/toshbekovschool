import { existsSync } from "node:fs";
import { writeFile } from "node:fs/promises";
import { generateX25519Identity, identityToRecipient } from "age-encryption";

/**
 * Kalit juftligi yaratish: `pnpm --filter @toshbekov/backup keygen -- <fayl yo'li>`.
 * Maxfiy kalit faqat ko'rsatilgan faylga yoziladi (ekranga chiqmaydi); ekranga faqat OCHIQ kalit
 * (age1...) chiqadi — u Railway'dagi BACKUP_AGE_RECIPIENT ga qo'yiladi.
 */
const out = process.argv.slice(2).find((a) => a !== "--");
if (!out) {
  process.stderr.write("Foydalanish: keygen <maxfiy kalit fayli>\n");
  process.exit(2);
}
if (existsSync(out)) {
  process.stderr.write("Fayl allaqachon bor — ustidan yozilmaydi.\n");
  process.exit(2);
}
const identity = await generateX25519Identity();
const recipient = await identityToRecipient(identity);
await writeFile(
  out,
  [
    "# ToshbekovSchool — zaxiralarni OCHISH uchun MAXFIY kalit (age X25519).",
    `# Yaratildi: ${new Date().toISOString()}`,
    `# Ochiq kalit (Railway BACKUP_AGE_RECIPIENT): ${recipient}`,
    "# Bu faylni parol menejeriga va qog'ozga ko'chiring, keyin kompyuterdan o'chiring.",
    "# Railway'ga, repoga, chatga YOZMANG. Usiz zaxirani hech kim (siz ham) ocha olmaydi.",
    identity,
    "",
  ].join("\n"),
  { mode: 0o600, flag: "wx" },
);
process.stdout.write(`Ochiq kalit: ${recipient}\n`);
