import { shiftMonth } from "@toshbekov/shared";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { buildApp } from "../src/app";
import { prisma } from "../src/db";
import { currentMonth } from "../src/lib/scope";
import { salaryStatus } from "../src/modules/people/routes";
import { as, asUser, resetDb, type TestApp } from "./helpers";

let app: TestApp;
beforeAll(async () => {
  app = await buildApp({ logger: false });
});
afterAll(async () => {
  await app.close();
  await prisma.$disconnect();
});

const MONTH = currentMonth();
const PREV = shiftMonth(MONTH, -1);
const dir = () => as(app, "direktor");
const buh = () => as(app, "admin");

async function fixture() {
  await resetDb();
  const math = await prisma.subject.create({ data: { name: "Matematika", price: 800_000 } });
  const uT = await prisma.user.create({ data: { fullName: "Nodira Umarova", role: "oqituvchi" } });
  const teacher = await prisma.teacher.create({
    data: { fullName: "Nodira Umarova", subjectId: math.id, salary: 6_000_000, userId: uT.id },
  });
  const cook = await prisma.staff.create({
    data: {
      fullName: "Karim Oshpaz",
      position: "Oshpaz",
      department: "Oshxona",
      salary: 3_000_000,
    },
  });
  return { math, uT, teacher, cook };
}

let f: Awaited<ReturnType<typeof fixture>>;
beforeEach(async () => {
  f = await fixture();
});

describe("O'qituvchilar va xodimlar", () => {
  it("ro'yxat: fan, oylik, hisob holati, joriy oy oylik holati", async () => {
    const r = await buh().get("/api/teachers");
    expect(r.statusCode).toBe(200);
    expect(r.json().items).toEqual([
      expect.objectContaining({
        fullName: "Nodira Umarova",
        subject: "Matematika",
        salary: 6_000_000,
        account: "faol",
        lessonsPerWeek: 0,
        salaryStatus: "kutilmoqda",
      }),
    ]);
    const s = await dir().get("/api/staff");
    expect(s.json().items).toEqual([
      expect.objectContaining({ fullName: "Karim Oshpaz", position: "Oshpaz", salary: 3_000_000 }),
    ]);
  });

  it("qo'shish va tahrirlash: oylik o'zgarishi audit logga, ism hisobga ham yoziladi", async () => {
    const c = await dir().post("/api/teachers", {
      fullName: "Yangi Ustoz",
      phone: "+998 90 555 44 33",
      subjectId: f.math.id,
      salary: 5_000_000,
    });
    expect(c.statusCode).toBe(201);
    const p = await dir().patch(`/api/teachers/${f.teacher.id}`, {
      fullName: "Nodira Umarova-Karimova",
      salary: 6_500_000,
    });
    expect(p.statusCode).toBe(200);
    expect((await prisma.user.findUnique({ where: { id: f.uT.id } }))?.fullName).toBe(
      "Nodira Umarova-Karimova",
    );
    expect(await prisma.auditLog.count({ where: { action: "teacher.salary" } })).toBe(1);
    const st = await buh().post("/api/staff", {
      fullName: "Qorovul Ali",
      position: "Qorovul",
      department: "Xavfsizlik",
      shift: "Tungi",
      salary: 2_500_000,
    });
    expect(st.statusCode).toBe(201);
  });

  it("validatsiya: manfiy oylik, noto'g'ri telefon, yo'q fan → 400; yo'q yozuv → 404", async () => {
    for (const body of [
      { fullName: "Ab", salary: 1 },
      { fullName: "Ustoz Bir", salary: -5 },
      { fullName: "Ustoz Bir", salary: 1, phone: "12345" },
      { fullName: "Ustoz Bir", salary: 1, subjectId: "00000000-0000-4000-8000-000000000000" },
    ])
      expect((await dir().post("/api/teachers", body)).statusCode, JSON.stringify(body)).toBe(400);
    expect(
      (await dir().patch("/api/staff/00000000-0000-4000-8000-000000000000", { salary: 1 }))
        .statusCode,
    ).toBe(404);
  });

  it("ruxsat: zavuch, o'qituvchi, ota-ona ro'yxat va tahrirlashga kira olmaydi", async () => {
    for (const role of ["zavuch", "oqituvchi", "otaona", "oshpaz"] as const) {
      expect((await as(app, role).get("/api/teachers")).statusCode).toBe(403);
      expect((await as(app, role).get("/api/salaries")).statusCode).toBe(403);
      expect((await as(app, role).patch(`/api/staff/${f.cook.id}`, { salary: 1 })).statusCode).toBe(
        403,
      );
    }
  });
});

describe("Oyliklar", () => {
  it("holat: to'langan / joriy oy kutilmoqda / o'tgan oy kechikdi", () => {
    expect(salaryStatus(true, "2026-10", "2026-11")).toBe("tolandi");
    expect(salaryStatus(false, "2026-11", "2026-11")).toBe("kutilmoqda");
    expect(salaryStatus(false, "2026-10", "2026-11")).toBe("kechikdi");
  });

  it("oylik to'lash: belgilangan summa, vedomost, qayta to'lash → 409, audit log", async () => {
    const r = await buh().post("/api/salaries", { teacherId: f.teacher.id, month: MONTH });
    expect(r.statusCode).toBe(201);
    expect(
      (await buh().post("/api/salaries", { teacherId: f.teacher.id, month: MONTH })).statusCode,
    ).toBe(409);
    const v = await dir().get(`/api/salaries?month=${MONTH}`);
    expect(v.json().totals).toEqual({
      fund: 9_000_000,
      paid: 6_000_000,
      remaining: 3_000_000,
      people: 2,
      paidPeople: 1,
    });
    expect(await prisma.auditLog.count({ where: { action: "salary.pay" } })).toBe(1);
    // Moliya: chiqim va sof natija
    const fin = await dir().get(`/api/finance/summary?month=${MONTH}`);
    expect(fin.json()).toMatchObject({ expenses: 6_000_000, profit: -6_000_000 });
  });

  it("o'tgan oy kechikkan oylik; boshqa summa (mukofot) bilan to'lash; bekor qilish", async () => {
    const v = await dir().get(`/api/salaries?month=${PREV}`);
    expect(v.json().rows.every((r: { status: string }) => r.status === "kechikdi")).toBe(true);
    const r = await dir().post("/api/salaries", {
      staffId: f.cook.id,
      month: PREV,
      amount: 3_500_000,
    });
    expect(r.statusCode).toBe(201);
    const hist = await dir().get(`/api/staff/${f.cook.id}/salaries`);
    expect(hist.json().items).toEqual([
      expect.objectContaining({ month: PREV, amount: 3_500_000 }),
    ]);
    expect((await dir().del(`/api/salaries/${r.json().id}`)).statusCode).toBe(204);
    expect(await prisma.auditLog.count({ where: { action: "salary.cancel" } })).toBe(1);
  });

  it("validatsiya: kelajak oy, ikkala/hech biri tanlanmagan, oylik 0 → 400", async () => {
    expect(
      (await dir().post("/api/salaries", { teacherId: f.teacher.id, month: shiftMonth(MONTH, 1) }))
        .statusCode,
    ).toBe(400);
    expect(
      (
        await dir().post("/api/salaries", {
          teacherId: f.teacher.id,
          staffId: f.cook.id,
          month: MONTH,
        })
      ).statusCode,
    ).toBe(400);
    expect((await dir().post("/api/salaries", { month: MONTH })).statusCode).toBe(400);
    await prisma.staff.update({ where: { id: f.cook.id }, data: { salary: 0 } });
    expect(
      (await dir().post("/api/salaries", { staffId: f.cook.id, month: MONTH })).statusCode,
    ).toBe(400);
  });

  it("oylik tarixi bor xodimni o'chirib bo'lmaydi → 409; tarixsiz → 204", async () => {
    await dir().post("/api/salaries", { staffId: f.cook.id, month: MONTH });
    expect((await dir().del(`/api/staff/${f.cook.id}`)).statusCode).toBe(409);
    const s = await dir().post("/api/staff", {
      fullName: "Vaqtinchalik Xodim",
      position: "Farrosh",
      department: "Xo'jalik",
      salary: 1_000_000,
    });
    expect((await dir().del(`/api/staff/${s.json().id}`)).statusCode).toBe(204);
  });

  it("o'qituvchi faqat o'z oylik tarixini ko'radi", async () => {
    await dir().post("/api/salaries", { teacherId: f.teacher.id, month: MONTH });
    const r = await asUser(app, f.uT.id).get("/api/me/salaries");
    expect(r.statusCode).toBe(200);
    expect(r.json()).toMatchObject({
      salary: 6_000_000,
      items: [{ month: MONTH, amount: 6_000_000 }],
    });
    expect(
      (await asUser(app, f.uT.id).get(`/api/teachers/${f.teacher.id}/salaries`)).statusCode,
    ).toBe(403);
  });
});
