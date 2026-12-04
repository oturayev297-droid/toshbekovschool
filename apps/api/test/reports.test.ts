import { addDays, tashkentToday } from "@toshbekov/shared";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { buildApp } from "../src/app";
import { prisma } from "../src/db";
import { periodFor } from "../src/modules/reports/build";
import { sendWeeklyParentDigest } from "../src/modules/reports/routes";
import { as, asUser, mkStudent, resetDb, type TestApp } from "./helpers";

const SECRET = "test-bot-secret-0123456789";
let app: TestApp;
beforeAll(async () => {
  process.env.BOT_API_SECRET = SECRET;
  app = await buildApp({ logger: false, summarizer: async () => "Qisqa xulosa." });
});
afterAll(async () => {
  await app.close();
  await prisma.$disconnect();
});

const TODAY = tashkentToday();
async function fixture() {
  await resetDb();
  await prisma.aiReport.deleteMany();
  await prisma.notificationLog.deleteMany();
  await prisma.telegramLink.deleteMany();
  const uD = await prisma.user.create({ data: { fullName: "Direktor", role: "direktor" } });
  const ali = await mkStudent({ fullName: "Ali Valiyev", gender: "ogil" });
  const p = await prisma.parent.create({
    data: { fullName: "Ota", phone: "+998901112233", telegramChatId: "1001" },
  });
  await prisma.studentParent.create({ data: { studentId: ali.id, parentId: p.id } });
  return { uD, ali };
}
let f: Awaited<ReturnType<typeof fixture>>;
beforeEach(async () => {
  f = await fixture();
});

describe("Hisobot davrlari", () => {
  it("kunlik — bugun; haftalik — o'tgan hafta; oylik — o'tgan oy; yillik — o'tgan yil", () => {
    expect(periodFor("kunlik", "2026-11-30")).toEqual({
      period: "2026-11-30",
      from: "2026-11-30",
      to: "2026-11-30",
    });
    expect(periodFor("haftalik", "2026-11-30")).toEqual({
      period: "2026-11-23",
      from: "2026-11-23",
      to: "2026-11-29",
    });
    expect(periodFor("oylik", "2026-12-01")).toEqual({
      period: "2026-11",
      from: "2026-11-01",
      to: "2026-11-30",
    });
    expect(periodFor("yillik", "2027-01-01")).toMatchObject({ period: "2026" });
  });
});

describe("Hisobotlar", () => {
  it("direktor hisobot tuzadi: ko'rsatkichlar, AI xulosa; qayta tuzilsa — yangilanadi", async () => {
    await prisma.payment.create({
      data: {
        studentId: f.ali.id,
        month: TODAY.slice(0, 7),
        amount: 500_000,
        method: "naqd",
        paidAt: new Date(),
      },
    });
    const r = await as(app, "direktor").post("/api/reports/generate", { kind: "kunlik" });
    expect(r.statusCode).toBe(200);
    expect(r.json()).toMatchObject({
      kind: "kunlik",
      period: TODAY,
      summary: "Qisqa xulosa.",
      metrics: { students: 1, finance: { collected: 500_000 } },
    });
    await as(app, "direktor").post("/api/reports/generate", { kind: "kunlik" });
    expect((await as(app, "direktor").get("/api/reports")).json().items).toHaveLength(1);
  });

  it("anomaliya: 3+ dars qoldirgan o'quvchi (ismsiz, faqat soni)", async () => {
    const c = await prisma.schoolClass.create({ data: { grade: 5, letter: "A" } });
    const s = await prisma.subject.create({ data: { name: "Fan", price: 1 } });
    const room = await prisma.room.create({ data: { name: "101" } });
    const t = await prisma.teacher.create({ data: { fullName: "U", salary: 1, subjectId: s.id } });
    for (let i = 0; i < 3; i++) {
      const e = await prisma.timetableEntry.create({
        data: {
          classId: c.id,
          subjectId: s.id,
          teacherId: t.id,
          roomId: room.id,
          day: i,
          lesson: 1,
        },
      });
      await prisma.attendance.create({
        data: {
          entryId: e.id,
          studentId: f.ali.id,
          date: new Date(`${TODAY}T00:00:00Z`),
          status: "kelmadi",
        },
      });
    }
    const r = await as(app, "direktor").post("/api/reports/generate", { kind: "kunlik" });
    expect(r.json().anomalies).toContainEqual({
      severity: "orta",
      text: "1 ta o'quvchi 3 va undan ko'p dars qoldirgan",
    });
    expect(JSON.stringify(r.json())).not.toContain("Ali");
  });

  it("direktor botga ulanadi → hisobot Telegram navbatiga tushadi", async () => {
    const code = (await asUser(app, f.uD.id).post("/api/reports/telegram-code", {})).json().code;
    const link = await app.inject({
      method: "POST",
      url: "/api/internal/telegram/link",
      headers: { "x-bot-secret": SECRET },
      payload: { code, chatId: "5005" },
    });
    expect(link.json()).toEqual({ ok: true, fullName: "Direktor", kind: "director" });
    expect((await asUser(app, f.uD.id).get("/api/reports/telegram-status")).json()).toEqual({
      linked: true,
    });
    // Tasdiq oynasi: nechta direktorga ketadi (ulanishdan oldin 0 edi)
    expect((await asUser(app, f.uD.id).get("/api/reports/recipients")).json()).toEqual({
      directors: 1,
    });
    const r = await asUser(app, f.uD.id).post("/api/reports/generate", { kind: "haftalik" });
    expect(r.json().sentTo).toBe(1);
    const msg = await prisma.notificationLog.findFirstOrThrow({ where: { kind: "report" } });
    expect(msg.recipient).toBe("5005");
    expect((msg.payload as { text: string }).text).toContain("Haftalik hisobot");
  });

  it("ota-onalarga haftalik xabar (Telegramga ulanganlarga)", async () => {
    expect(await sendWeeklyParentDigest(addDays(TODAY, 0))).toBe(1);
    const m = await prisma.notificationLog.findFirstOrThrow({ where: { kind: "weekly" } });
    expect((m.payload as { text: string }).text).toContain("Ali Valiyev");
  });

  it("ruxsat: faqat direktor; noto'g'ri tur → 400", async () => {
    for (const role of ["zavuch", "admin", "oqituvchi", "otaona"] as const) {
      expect((await as(app, role).get("/api/reports")).statusCode).toBe(403);
      expect((await as(app, role).get("/api/reports/recipients")).statusCode).toBe(403);
    }
    expect((await as(app, "direktor").get("/api/reports/recipients")).json()).toEqual({
      directors: 0,
    });
    expect(
      (await as(app, "direktor").post("/api/reports/generate", { kind: "soatlik" })).statusCode,
    ).toBe(400);
  });
});
