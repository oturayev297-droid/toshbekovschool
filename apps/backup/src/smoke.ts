import { randomBytes } from "node:crypto";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { sanitizeError } from "./plan";
import { s3ConfigFromEnv, s3Storage } from "./storage";

/**
 * Xotira ulanishini tekshirish (R2/B2 kalitlari to'g'rimi): kichik test faylni yuklaydi, ro'yxatda
 * ko'radi, yuklab olib solishtiradi va o'chiradi. Qiymatlar (kalit, endpoint) chiqarilmaydi.
 *   pnpm --filter @toshbekov/backup smoke
 */
const out = (s: string) => process.stdout.write(`${s}\n`);
const dir = await mkdtemp(path.join(tmpdir(), "zx-smoke-"));
const key = `sinov/smoke-${Date.now()}-${randomBytes(4).toString("hex")}.bin`;
let ok = false;
const st = s3Storage(s3ConfigFromEnv());
try {
  const body = randomBytes(64 * 1024);
  await writeFile(path.join(dir, "a.bin"), body);
  await st.put(key, path.join(dir, "a.bin"), "application/octet-stream");
  out("1) yuklash: OK");
  const listed = await st.list("sinov/");
  if (!listed.includes(key)) throw new Error("ro'yxatda ko'rinmadi");
  out("2) ro'yxat: OK");
  await st.get(key, path.join(dir, "b.bin"));
  if (!(await readFile(path.join(dir, "b.bin"))).equals(body))
    throw new Error("yuklab olingan fayl mos emas");
  out("3) yuklab olish va solishtirish: OK");
  await st.remove([key]);
  if ((await st.list("sinov/")).includes(key)) throw new Error("o'chirilmadi");
  out("4) o'chirish: OK");
  ok = true;
} catch (e) {
  out(`XATO: ${sanitizeError(e)}`);
  await st.remove([key]).catch(() => undefined);
} finally {
  await rm(dir, { recursive: true, force: true });
}
out(ok ? "NATIJA: xotira ishlayapti" : "NATIJA: xotira ishlamayapti");
process.exit(ok ? 0 : 1);
