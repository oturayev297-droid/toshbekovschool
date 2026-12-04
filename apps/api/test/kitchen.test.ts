import { addDays, tashkentToday, weekStart } from "@toshbekov/shared";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { buildApp } from "../src/app";
import { prisma } from "../src/db";
import { as, mkStudent, resetDb, type TestApp } from "./helpers";

let app: TestApp;
beforeAll(async () => {
  app = await buildApp({ logger: false });
});
afterAll(async () => {
  await app.close();
  await prisma.$disconnect();
});

const WEEK = weekStart(tashkentToday());
const cook = () => as(app, "oshpaz");
const day = (d: number, lunch = "Osh") => ({
  day: d,
  breakfast: "Bo'tqa",
  lunch,
  snack: "Olma",
  dinner: "Sho'rva",
});

beforeEach(async () => {
  await resetDb();
  await prisma.mealMenu.deleteMany();
  await prisma.notificationLog.deleteMany();
  const s = await mkStudent({ fullName: "Ali Valiyev", gender: "ogil" });
  const [linked, other] = await Promise.all([
    prisma.parent.create({
      data: {
        fullName: "Ota",
        phone: "+998901112233",
        telegramChatId: "1001",
        telegramLinked: true,
      },
    }),
    prisma.parent.create({ data: { fullName: "Ona", phone: "+998901112244" } }),
  ]);
  await prisma.studentParent.createMany({
    data: [
      { studentId: s.id, parentId: linked.id },
      { studentId: s.id, parentId: other.id },
    ],
  });
});

describe("Oshxona menyusi", () => {
  it("oshpaz haftalik menyuni saqlaydi; ota-ona va o'quvchi o'qiy oladi", async () => {
    const r = await cook().put("/api/kitchen/menu", { weekStart: WEEK, days: [day(0), day(1)] });
    expect(r.statusCode).toBe(200);
    expect(r.json().days).toHaveLength(2);
    expect(r.json().days[1]).toMatchObject({ date: addDays(WEEK, 1), lunch: "Osh" });
    for (const role of ["otaona", "oquvchi", "direktor"] as const) {
      const g = await as(app, role).get(`/api/kitchen/menu?week=${WEEK}`);
      expect(g.statusCode).toBe(200);
      expect(g.json().days).toHaveLength(2);
    }
    // Qayta saqlash — yangilaydi (dublikat yo'q)
    await cook().put("/api/kitchen/menu", { weekStart: WEEK, days: [day(0, "Manti")] });
    expect(await prisma.mealMenu.count()).toBe(2);
    const arch = await as(app, "direktor").get("/api/kitchen/weeks");
    expect(arch.json().items).toEqual([{ weekStart: WEEK, days: 2, sentDays: 0 }]);
  });

  it("validatsiya: dushanba bo'lmagan sana, takroriy kun, bo'sh menyu → 400", async () => {
    for (const body of [
      { weekStart: addDays(WEEK, 1), days: [day(0)] },
      { weekStart: WEEK, days: [day(0), day(0)] },
      { weekStart: WEEK, days: [{ day: 0, breakfast: "", lunch: "", snack: "", dinner: "" }] },
      { weekStart: WEEK, days: [] },
    ])
      expect((await cook().put("/api/kitchen/menu", body)).statusCode, JSON.stringify(body)).toBe(
        400,
      );
  });

  it("ruxsat: o'qituvchi, ota-ona, tarbiyachi menyuni o'zgartira olmaydi", async () => {
    for (const role of ["oqituvchi", "otaona", "tarbiyachi", "zavuch"] as const)
      expect(
        (await as(app, role).put("/api/kitchen/menu", { weekStart: WEEK, days: [day(0)] }))
          .statusCode,
      ).toBe(403);
    expect((await as(app, "oqituvchi").get("/api/kitchen/menu")).statusCode).toBe(403);
  });

  it("ota-onalarga yuborish: ulanganlarga xabar, ulanmaganlar soni; yuborilgan kun belgilanadi", async () => {
    await cook().put("/api/kitchen/menu", { weekStart: WEEK, days: [day(0), day(1)] });
    const r = await cook().post("/api/kitchen/menu/send", { weekStart: WEEK, day: 1 });
    expect(r.json()).toEqual({ sent: 1, notLinked: 1, days: 1 });
    const msg = await prisma.notificationLog.findFirstOrThrow({ where: { kind: "menu" } });
    expect(msg.recipient).toBe("1001");
    expect((msg.payload as { text: string }).text).toContain("Tushlik: Osh");
    const w = await cook().get(`/api/kitchen/menu?week=${WEEK}`);
    expect(w.json().days.map((d: { sentAt: string | null }) => !!d.sentAt)).toEqual([false, true]);
    // Bo'sh hafta — yuborib bo'lmaydi
    expect(
      (await cook().post("/api/kitchen/menu/send", { weekStart: addDays(WEEK, 7) })).statusCode,
    ).toBe(400);
  });

  it("tasdiq oynasi uchun oluvchilar soni: yubormaydi, faqat sanaydi; o'qituvchi → 403", async () => {
    const r = await cook().get("/api/kitchen/menu/recipients");
    expect(r.statusCode).toBe(200);
    expect(r.json()).toEqual({ linked: 1, notLinked: 1 });
    expect(await prisma.notificationLog.count()).toBe(0);
    expect((await as(app, "oqituvchi").get("/api/kitchen/menu/recipients")).statusCode).toBe(403);
  });

  it("rejali yuborish: ertangi menyu bir marta yuboriladi", async () => {
    const { sendTomorrowMenuIfDue } = await import("../src/modules/kitchen/routes");
    const tomorrow = addDays(tashkentToday(), 1);
    const start = weekStart(tomorrow);
    const d = (new Date(`${tomorrow}T00:00:00Z`).getUTCDay() + 6) % 7;
    await cook().put("/api/kitchen/menu", { weekStart: start, days: [day(d)] });
    expect(await sendTomorrowMenuIfDue()).toMatchObject({ sent: 1 });
    expect(await sendTomorrowMenuIfDue()).toBeNull();
  });
});
