import { spawnSync } from "node:child_process";

/**
 * Test bazasini tayyorlash: "<nom>_test" bazasi bo'lmasa yaratiladi va migratsiyalar qo'llanadi.
 * DATABASE_URL ni `scripts/with-env.mjs --test` allaqachon "_test" bazaga almashtirgan.
 */
export default function setup() {
  const url = process.env.DATABASE_URL ?? "";
  if (!url.includes("_test")) {
    throw new Error("Testlar faqat *_test bazasida ishlaydi (pnpm test orqali ishga tushiring)");
  }
  const target = new URL(url);
  const dbName = target.pathname.slice(1);
  const admin = new URL(url);
  admin.pathname = "/postgres";

  const create = spawnSync("prisma", ["db", "execute", "--url", admin.toString(), "--stdin"], {
    input: `CREATE DATABASE "${dbName}";`,
    shell: true,
    encoding: "utf8",
  });
  if (create.status !== 0 && !/already exists/i.test(create.stderr + create.stdout)) {
    throw new Error(`Test bazasini yaratib bo'lmadi: ${create.stderr}`);
  }

  const migrate = spawnSync("prisma", ["migrate", "deploy"], { shell: true, encoding: "utf8" });
  if (migrate.status !== 0)
    throw new Error(`Migratsiya xatosi: ${migrate.stderr || migrate.stdout}`);
}
