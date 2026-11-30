// `pnpm seed:reset` — faqat namunaviy (isSample = true) ma'lumotni o'chiradi.
import { Prisma, PrismaClient } from "@prisma/client";
import { assertSampleAllowed, resetSample } from "./lib";

assertSampleAllowed();
const prisma = new PrismaClient();
try {
  const counts = await resetSample(prisma);
  const total = Object.values(counts).reduce((a, b) => a + b, 0);
  console.warn(`Namunaviy ma'lumot o'chirildi: ${total} ta yozuv`);
  for (const [k, v] of Object.entries(counts)) if (v) console.warn(`  ${k}: ${v}`);
} catch (e) {
  if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2003") {
    console.error(
      "O'chirib bo'lmadi: haqiqiy ma'lumot namunaviy yozuvga bog'langan (masalan haqiqiy o'quvchi namunaviy sinfda). Avval uni boshqa sinf yoki xonaga o'tkazing.",
    );
  } else {
    console.error("Xato:", e instanceof Error ? e.message : e);
  }
  process.exitCode = 1;
} finally {
  await prisma.$disconnect();
}
