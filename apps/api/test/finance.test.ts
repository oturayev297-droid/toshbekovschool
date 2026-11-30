import { lastMonths, monthStatus, shiftMonth } from "@toshbekov/shared";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { buildApp } from "../src/app";
import { prisma } from "../src/db";
import { ensurePlans, lastDueMonth } from "../src/modules/finance/plans";
import { as, asUser, mkStudent, resetDb, type TestApp } from "./helpers";

let app: TestApp;
beforeAll(async () => {
  app = await buildApp({ logger: false });
});
afterAll(async () => {
  await app.close();
  await prisma.$disconnect();
});

/** Sana barqaror bo'lishi uchun: joriy oyning 20-sanasi (to'lov muddati — 5-sana — o'tgan) */
const now = new Date();
const MONTH = `${now.getUTCFullYear()}-${String(now.getUTCMonth() + 1).padStart(2, "0")}`;
const PREV = shiftMonth(MONTH, -1);
beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(`${MONTH}-20T10:00:00+05:00`));
});
afterEach(() => vi.useRealTimers());

const dir = () => as(app, "direktor");
const buh = () => as(app, "admin");

async function fixture() {
  await resetDb();
  const c5 = await prisma.schoolClass.create({ data: { grade: 5, letter: "A" } });
  const [math, eng] = await Promise.all([
    prisma.subject.create({ data: { name: "Matematika", price: 800_000 } }),
    prisma.subject.create({ data: { name: "English", price: 700_000 } }),
  ]);
  const enrolled = new Date(`${PREV}-01T00:00:00Z`);
  const ali = await mkStudent(
    { fullName: "Ali Valiyev", gender: "ogil", classId: c5.id, enrolledAt: enrolled },
    [math.id, eng.id],
  );
  const vali = await mkStudent(
    { fullName: "Vali Aliyev", gender: "ogil", classId: c5.id, enrolledAt: enrolled },
    [math.id, eng.id],
  );
  const pending = await mkStudent(
    { fullName: "Yangi Bola", gender: "ogil", status: "kutilmoqda" },
    [math.id, eng.id],
  );
  const uParent = await prisma.user.create({ data: { fullName: "Ota Valiyev", role: "otaona" } });
  const uOther = await prisma.user.create({ data: { fullName: "Boshqa Ota", role: "otaona" } });
  const parent = await prisma.parent.create({
    data: { fullName: "Ota Valiyev", phone: "+998901112233", userId: uParent.id },
  });
  // Boshqa ota-ona — Valining otasi (farzandsiz ota-ona tizimga kira olmaydi)
  const other = await prisma.parent.create({
    data: { fullName: "Boshqa Ota", phone: "+998901112244", userId: uOther.id },
  });
  await prisma.studentParent.createMany({
    data: [
      { studentId: ali.id, parentId: parent.id, relation: "ota" },
      { studentId: vali.id, parentId: other.id, relation: "ota" },
    ],
  });
  return { c5, math, eng, ali, vali, pending, uParent, uOther };
}

let f: Awaited<ReturnType<typeof fixture>>;
beforeEach(async () => {
  f = await fixture();
});

describe("Yordamchi hisoblar", () => {
  it("oy holati va muddat", () => {
    expect(monthStatus(100, 100, "2026-11", "2026-11-02")).toBe("tolangan");
    expect(monthStatus(100, 40, "2026-11", "2026-11-02")).toBe("qisman");
    expect(monthStatus(100, 0, "2026-11", "2026-11-05")).toBe("kutilmoqda");
    expect(monthStatus(100, 0, "2026-11", "2026-11-06")).toBe("qarz");
    expect(lastDueMonth("2026-11-05")).toBe("2026-10");
    expect(lastDueMonth("2026-11-06")).toBe("2026-11");
    expect(lastDueMonth("2026-01-03")).toBe("2025-12");
    expect(lastMonths("2026-02", 3)).toEqual(["2025-12", "2026-01", "2026-02"]);
  });

  it("oy rejasi: 2 fan narxi yig'indisi, faqat faol o'quvchilar, qayta ishga tushirish xavfsiz", async () => {
    expect(await ensurePlans(MONTH)).toBe(2);
    expect(await ensurePlans(MONTH)).toBe(0);
    const plans = await prisma.tuitionPlan.findMany({ where: { month: MONTH } });
    expect(plans.map((p) => p.amount)).toEqual([1_500_000, 1_500_000]);
    expect(plans.some((p) => p.studentId === f.pending.id)).toBe(false);
  });
});

describe("To'lov kiritish", () => {
  it("buxgalter to'lov kiritadi → 201, audit log yoziladi, ro'yxatda ko'rinadi", async () => {
    const r = await buh().post("/api/finance/payments", {
      studentId: f.ali.id,
      month: MONTH,
      amount: 1_500_000,
      method: "karta",
    });
    expect(r.statusCode).toBe(201);
    const log = await prisma.auditLog.findFirst({ where: { action: "payment.create" } });
    expect(log?.details).toMatchObject({ amount: 1_500_000, month: MONTH });
    const list = await dir().get(`/api/finance/payments?month=${MONTH}`);
    expect(list.json()).toMatchObject({
      total: 1,
      items: [{ studentName: "Ali Valiyev", amount: 1_500_000, method: "karta", className: "5-A" }],
    });
  });

  it("validatsiya: summa, usul, oy formati, kelajak sana → 400 (o'zbekcha xabar)", async () => {
    const base = { studentId: f.ali.id, month: MONTH, amount: 500_000, method: "naqd" };
    const bad = [
      { ...base, amount: 0 },
      { ...base, amount: 500.5 },
      { ...base, method: "bitkoin" },
      { ...base, month: "2026-13" },
      { ...base, paidAt: `${shiftMonth(MONTH, 1)}-01` },
      { ...base, studentId: "x" },
    ];
    for (const body of bad) {
      const r = await dir().post("/api/finance/payments", body);
      expect(r.statusCode, JSON.stringify(body)).toBe(400);
      expect(r.json().error.message).toMatch(/[a-z]/);
    }
  });

  it("tasdiqlanmagan o'quvchiga to'lov kiritilmaydi; yo'q o'quvchi → 404", async () => {
    const base = { month: MONTH, amount: 500_000, method: "naqd" };
    expect(
      (await dir().post("/api/finance/payments", { ...base, studentId: f.pending.id })).statusCode,
    ).toBe(400);
    expect(
      (
        await dir().post("/api/finance/payments", {
          ...base,
          studentId: "00000000-0000-4000-8000-000000000000",
        })
      ).statusCode,
    ).toBe(404);
  });

  it("xato to'lovni o'chirish → 204 va audit logda qoladi", async () => {
    const r = await dir().post("/api/finance/payments", {
      studentId: f.ali.id,
      month: MONTH,
      amount: 100_000,
      method: "naqd",
    });
    const id = r.json().id;
    expect((await dir().del(`/api/finance/payments/${id}`)).statusCode).toBe(204);
    expect(await prisma.payment.count()).toBe(0);
    expect(await prisma.auditLog.count({ where: { action: "payment.delete" } })).toBe(1);
    expect((await dir().del(`/api/finance/payments/${id}`)).statusCode).toBe(404);
  });

  it("ruxsat: zavuch, o'qituvchi, ota-ona to'lov kirita olmaydi va ro'yxatni ko'rmaydi", async () => {
    const body = { studentId: f.ali.id, month: MONTH, amount: 100_000, method: "naqd" };
    for (const role of ["zavuch", "oqituvchi", "otaona", "oquvchi"] as const) {
      expect((await as(app, role).post("/api/finance/payments", body)).statusCode).toBe(403);
      expect((await as(app, role).get("/api/finance/summary")).statusCode).toBe(403);
      expect((await as(app, role).get("/api/finance/debtors")).statusCode).toBe(403);
    }
    expect((await as(app, null).get("/api/finance/summary")).statusCode).toBe(401);
  });
});

describe("Qarzdorlik (misol hisoblar)", () => {
  /**
   * Ikki oy (o'tgan + joriy), har biri 1 500 000:
   * - Ali: o'tgan oy 1 500 000 to'lagan, joriy oy 500 000 → qarz 1 000 000 (1 oy, qisman);
   * - Vali: hech narsa to'lamagan → qarz 3 000 000 (2 oy).
   */
  async function pay() {
    await ensurePlans(PREV);
    for (const [studentId, month, amount] of [
      [f.ali.id, PREV, 1_500_000],
      [f.ali.id, MONTH, 500_000],
    ] as const)
      await dir().post("/api/finance/payments", { studentId, month, amount, method: "naqd" });
  }

  it("qarzdorlar ro'yxati: qarz miqdori bo'yicha kamayish tartibida", async () => {
    await pay();
    const r = await buh().get("/api/finance/debtors");
    expect(r.statusCode).toBe(200);
    expect(r.json()).toEqual({
      total: 4_000_000,
      items: [
        expect.objectContaining({
          fullName: "Vali Aliyev",
          debt: 3_000_000,
          months: 2,
          since: PREV,
        }),
        expect.objectContaining({
          fullName: "Ali Valiyev",
          debt: 1_000_000,
          months: 1,
          parentPhone: "+998901112233",
          monthlyFee: 1_500_000,
        }),
      ],
    });
  });

  it("oy xulosasi: reja, tushum, qoldiq, umumiy qarz, usul bo'yicha", async () => {
    await pay();
    const r = await dir().get("/api/finance/summary");
    expect(r.json()).toMatchObject({
      month: MONTH,
      expected: 3_000_000,
      collected: 500_000,
      remaining: 2_500_000,
      debt: 4_000_000,
      debtors: 2,
      students: 2,
    });
    expect(r.json().byMonth.at(-1)).toEqual({
      month: MONTH,
      expected: 3_000_000,
      collected: 500_000,
      expenses: 0,
    });
    expect(r.json().byMethod).toContainEqual({ method: "naqd", amount: 500_000 });
  });

  it("to'lovlar jadvali: oy holatlari", async () => {
    await pay();
    const r = await dir().get("/api/finance/schedule");
    const ali = r.json().rows.find((x: { fullName: string }) => x.fullName === "Ali Valiyev");
    expect(ali.cells.slice(-2).map((c: { status: string }) => c.status)).toEqual([
      "tolangan",
      "qisman",
    ]);
  });

  it("to'liq to'lagandan keyin qarzdorlar ro'yxatidan chiqadi; dashboard ham shu hisobda", async () => {
    await pay();
    await dir().post("/api/finance/payments", {
      studentId: f.ali.id,
      month: MONTH,
      amount: 1_000_000,
      method: "otkazma",
    });
    const r = await dir().get("/api/finance/debtors");
    expect(r.json().items.map((d: { fullName: string }) => d.fullName)).toEqual(["Vali Aliyev"]);
    const dash = await dir().get("/api/dashboard/summary");
    expect(dash.json().debt).toEqual({ amount: 3_000_000, students: 1 });
  });

  it("ota-ona faqat o'z farzandi moliyasini ko'radi", async () => {
    await pay();
    const own = await asUser(app, f.uParent.id).get(`/api/students/${f.ali.id}/finance`);
    expect(own.statusCode).toBe(200);
    expect(own.json()).toMatchObject({ monthlyFee: 1_500_000, debt: 1_000_000 });
    expect(
      (await asUser(app, f.uParent.id).get(`/api/students/${f.vali.id}/finance`)).statusCode,
    ).toBe(404);
    expect(
      (await asUser(app, f.uOther.id).get(`/api/students/${f.ali.id}/finance`)).statusCode,
    ).toBe(404);
  });
});
