// Birinchi direktor hisobi (bir martalik). Productionda: Railway → API servisi → shell
// (`railway ssh`), keyin:  node apps/api/dist/create-director.js [--password]
// Env: DIRECTOR_EMAIL, DIRECTOR_PHONE (+998XXXXXXXXX), ixtiyoriy DIRECTOR_NAME.
// --password: bir martalik parol FAQAT shu terminalga bir marta chiqadi (birinchi kirishda
// almashtiriladi). Bu skriptni deploy/pre-deploy buyrug'iga QO'YMANG — chiqishi logga tushadi.
import { createFirstDirector } from "./lib/bootstrap";
import { prisma } from "./db";

const withPassword = process.argv.includes("--password");
const out = (s: string) => process.stdout.write(`${s}\n`);

try {
  const r = await createFirstDirector(
    prisma,
    {
      email: process.env.DIRECTOR_EMAIL,
      phone: process.env.DIRECTOR_PHONE,
      fullName: process.env.DIRECTOR_NAME || undefined,
    },
    withPassword,
  );
  if (!r.ok) {
    out(`To'xtatildi: ${r.reason}`);
    process.exitCode = 1;
  } else {
    out("Direktor hisobi yaratildi. Google bilan (DIRECTOR_EMAIL) kirish mumkin.");
    if (r.password)
      out(
        `Bir martalik parol (faqat hozir ko'rinadi, birinchi kirishda almashtiriladi): ${r.password}`,
      );
  }
} catch {
  out("Xato: direktor hisobini yaratib bo'lmadi (DATABASE_URL va migratsiyalarni tekshiring)");
  process.exitCode = 1;
} finally {
  await prisma.$disconnect();
}
