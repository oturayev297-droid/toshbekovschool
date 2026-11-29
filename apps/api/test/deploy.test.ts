import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { sampleBlockedReason } from "../prisma/seed/lib";
import { createFirstDirector } from "../src/lib/bootstrap";
import { verifyPassword } from "../src/lib/password";
import { prisma } from "../src/db";
import { resetDb } from "./helpers";

beforeEach(resetDb);
afterAll(async () => {
  await prisma.$disconnect();
});

describe("seed:sample / seed:reset productionda to'siq", () => {
  it("NODE_ENV=production → rad etiladi", () => {
    expect(sampleBlockedReason({ NODE_ENV: "production" })).toMatch(/Productionda/);
  });
  it("Railway muhiti → rad etiladi (NODE_ENV berilmagan bo'lsa ham)", () => {
    expect(sampleBlockedReason({ RAILWAY_ENVIRONMENT_NAME: "production" })).toMatch(/Railway/);
  });
  it("dev/test → ruxsat", () => {
    expect(sampleBlockedReason({ NODE_ENV: "development" })).toBeNull();
    expect(sampleBlockedReason({ NODE_ENV: "test" })).toBeNull();
  });
});

describe("Birinchi direktor (bir martalik skript)", () => {
  const input = { email: "Direktor@Maktab.uz", phone: "+998 90 123 45 67" };

  it("Google uchun: parolsiz, email kichik harfda, telefon normallashgan; boshqa ma'lumot yo'q", async () => {
    const r = await createFirstDirector(prisma, input, false);
    expect(r).toMatchObject({ ok: true, password: null });
    const u = await prisma.user.findFirstOrThrow({ where: { role: "direktor" } });
    expect(u).toMatchObject({
      email: "direktor@maktab.uz",
      phone: "+998901234567",
      passwordHash: null,
      mustChangePassword: false,
      isSample: false,
      active: true,
    });
    expect(await prisma.user.count()).toBe(1);
    expect(await prisma.student.count()).toBe(0);
    expect(await prisma.schoolClass.count()).toBe(0);
  });

  it("--password: bir martalik parol (xeshlangan, birinchi kirishda almashtirish majburiy)", async () => {
    const r = await createFirstDirector(prisma, input, true);
    if (!r.ok || !r.password) throw new Error("parol kutilgan edi");
    const u = await prisma.user.findFirstOrThrow({ where: { role: "direktor" } });
    expect(u.mustChangePassword).toBe(true);
    expect(u.passwordHash).not.toContain(r.password);
    expect(await verifyPassword(r.password, u.passwordHash!)).toBe(true);
  });

  it("qayta ishga tushirilsa — ikkinchi direktor yaratilmaydi", async () => {
    await createFirstDirector(prisma, input, false);
    const again = await createFirstDirector(
      prisma,
      { email: "boshqa@maktab.uz", phone: "+998901111111" },
      true,
    );
    expect(again).toMatchObject({ ok: false });
    expect(await prisma.user.count({ where: { role: "direktor" } })).toBe(1);
  });

  it("email yoki telefon noto'g'ri/yo'q → xato, hech narsa yaratilmaydi", async () => {
    expect(await createFirstDirector(prisma, { email: "x", phone: "123" }, false)).toMatchObject({
      ok: false,
    });
    expect(await createFirstDirector(prisma, {}, false)).toMatchObject({ ok: false });
    expect(await prisma.user.count()).toBe(0);
  });
});
