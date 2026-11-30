// Ildizdagi .env ni yuklab, buyruqni ishga tushiradi (prisma, tsx, vitest uchun).
// --test: DATABASE_URL dagi baza nomi "<nom>_test" ga almashtiriladi — avtotestlar dev
// bazasidagi ma'lumotlarga tegmaydi.
// Foydalanish: node scripts/with-env.mjs [--test] <buyruq> [argumentlar...]
import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { resolve } from "node:path";

const envPath = resolve(import.meta.dirname, "../../../.env");
if (existsSync(envPath)) process.loadEnvFile(envPath);

const args = process.argv.slice(2);
if (args[0] === "--test") {
  args.shift();
  const url = new URL(process.env.DATABASE_URL ?? "");
  const db = url.pathname.replace(/^\//, "");
  if (!db.endsWith("_test")) url.pathname = `/${db}_test`;
  process.env.DATABASE_URL = url.toString();
  process.env.NODE_ENV = "test";
  // Avtotestlar haqiqiy AI'ni chaqirmasin (xarajat): kalit olib tashlanadi, AI soxtalashtiriladi
  delete process.env.GEMINI_API_KEY;
  // Navbat testlari hammaga yuborish rejimida; sinov rejimi alohida testda yoqiladi
  process.env.TELEGRAM_DELIVERY = "all";
  delete process.env.TELEGRAM_TEST_PHONES;
}

// pnpm skriptidan tashqarida ham prisma/tsx/vitest topilsin
const bin = resolve(import.meta.dirname, "../node_modules/.bin");
const pathKey = Object.keys(process.env).find((k) => k.toLowerCase() === "path") ?? "PATH";
process.env[pathKey] = `${bin}${process.platform === "win32" ? ";" : ":"}${process.env[pathKey]}`;

if (!args.length) {
  console.error("Buyruq berilmadi");
  process.exit(1);
}

const result = spawnSync(args[0], args.slice(1), {
  stdio: "inherit",
  shell: true,
  env: process.env,
});
process.exit(result.status ?? 1);
