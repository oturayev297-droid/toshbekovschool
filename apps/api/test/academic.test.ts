import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { addDays, dayIndex, tashkentToday } from "@toshbekov/shared";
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

// Aniq bir hafta: 13 kun oldindan 7 kun oldingacha (har hafta kuni bir martadan)
const TO = addDays(tashkentToday(), -7);
const FROM = addDays(TO, -6);
const MONDAY = [0, 1, 2, 3, 4, 5, 6].map((i) => addDays(FROM, i)).find((d) => dayIndex(d) === 0)!;
const at = (d: string) => new Date(`${d}T09:00:00Z`);
const QS = `?from=${FROM}&to=${TO}`;

async function fixture() {
  await resetDb();
  const c7 = await prisma.schoolClass.create({ data: { grade: 7, letter: "A" } });
  const [math, eng] = await Promise.all([
    prisma.subject.create({ data: { name: "Matematika", price: 800_000 } }),
    prisma.subject.create({ data: { name: "English", price: 900_000 } }),
  ]);
  const room = await prisma.room.create({ data: { name: "101" } });
  const [tA, tB] = await Promise.all([
    prisma.teacher.create({
      data: { fullName: "A Ustoz", salary: 1, subjectId: math.id, rating: 4.5 },
    }),
    prisma.teacher.create({ data: { fullName: "B Ustoz", salary: 1, subjectId: eng.id } }),
  ]);
  const s1 = await mkStudent({ fullName: "Ali Valiyev", gender: "ogil", classId: c7.id }, [
    math.id,
    eng.id,
  ]);
  const s2 = await mkStudent({ fullName: "Vali Aliyev", gender: "ogil", classId: c7.id }, [
    math.id,
    eng.id,
  ]);
  // Dushanba 1-dars: A (matematika) — davomat belgilangan; 2-dars: B (English) — belgilanmagan
  const [eA] = await Promise.all([
    prisma.timetableEntry.create({
      data: {
        classId: c7.id,
        subjectId: math.id,
        teacherId: tA.id,
        roomId: room.id,
        day: 0,
        lesson: 1,
      },
    }),
    prisma.timetableEntry.create({
      data: {
        classId: c7.id,
        subjectId: eng.id,
        teacherId: tB.id,
        roomId: room.id,
        day: 0,
        lesson: 2,
      },
    }),
  ]);
  const date = new Date(`${MONDAY}T00:00:00Z`);
  await prisma.attendance.createMany({
    data: [
      { entryId: eA.id, studentId: s1.id, date, status: "keldi" },
      { entryId: eA.id, studentId: s2.id, date, status: "kelmadi" },
    ],
  });
  const test = await prisma.test.create({
    data: {
      subjectId: math.id,
      teacherId: tA.id,
      topic: "Kasrlar",
      title: "T",
      minutes: 5,
      published: true,
    },
  });
  const attempt = (studentId: string, score: number) =>
    prisma.testAttempt.create({
      data: {
        testId: test.id,
        studentId,
        score,
        correct: 1,
        total: 2,
        minutes: 3,
        submittedAt: at(MONDAY),
      },
    });
  await attempt(s1.id, 50);
  await attempt(s2.id, 90);
  return { tA, tB, s1, s2, c7 };
}

let f: Awaited<ReturnType<typeof fixture>>;
beforeEach(async () => {
  f = await fixture();
});

describe("Zavuch: o'qituvchilar sifati va akademik holat (haqiqiy ma'lumot)", () => {
  it("o'qituvchilar sifati: haftalik darslar, davomat belgilash foizi, testlar va o'rtacha ball", async () => {
    const r = await as(app, "zavuch").get(`/api/academic/teachers${QS}`);
    expect(r.statusCode).toBe(200);
    const byName = Object.fromEntries(
      r.json().items.map((x: { fullName: string }) => [x.fullName, x]),
    );
    expect(byName["A Ustoz"]).toMatchObject({
      subject: "Matematika",
      rating: 4.5,
      lessonsPerWeek: 1,
      dueLessons: 1,
      markedLessons: 1,
      markedPercent: 100,
      tests: 1,
      attempts: 2,
      avgScore: 70,
    });
    expect(byName["B Ustoz"]).toMatchObject({
      dueLessons: 1,
      markedLessons: 0,
      markedPercent: 0,
      tests: 0,
      avgScore: null,
    });
    expect(JSON.stringify(r.json())).not.toMatch(/salary|phone/);
  });

  it("akademik holat: sinf o'rtachasi va davomati, «e'tibor kerak» ro'yxati (moliya yo'q)", async () => {
    const r = await as(app, "zavuch").get(`/api/academic/overview${QS}`);
    expect(r.statusCode).toBe(200);
    expect(r.json()).toMatchObject({ from: FROM, to: TO });
    expect(r.json().classes).toEqual([
      expect.objectContaining({
        className: "7-A",
        students: 2,
        avgScore: 70,
        attempts: 2,
        attendancePercent: 50,
      }),
    ]);
    expect(r.json().atRisk).toEqual([
      {
        id: f.s1.id,
        fullName: "Ali Valiyev",
        className: "7-A",
        subjects: ["Matematika", "English"],
        avgScore: 50,
        attempts: 1,
      },
    ]);
    expect(JSON.stringify(r.json())).not.toMatch(/monthlyFee|payment|iq/i);
  });

  it("davrdan tashqaridagi natijalar hisoblanmaydi; standart davr — oxirgi 30 kun", async () => {
    const old = await as(app, "zavuch").get(
      `/api/academic/overview?from=${addDays(FROM, -60)}&to=${addDays(FROM, -40)}`,
    );
    expect(old.json().classes[0]).toMatchObject({
      avgScore: null,
      attempts: 0,
      attendancePercent: null,
    });
    expect(old.json().atRisk).toEqual([]);
    const def = await as(app, "direktor").get("/api/academic/overview");
    expect(def.json()).toMatchObject({ to: tashkentToday(), from: addDays(tashkentToday(), -29) });
  });

  it("ruxsat: faqat direktor va zavuch; ustoz, psixolog, buxgalter, ota-ona, o'quvchi → 403; kirmagan → 401", async () => {
    for (const url of ["/api/academic/teachers", "/api/academic/overview"]) {
      expect((await as(app, "direktor").get(url)).statusCode).toBe(200);
      expect((await as(app, "zavuch").get(url)).statusCode).toBe(200);
      for (const role of [
        "oqituvchi",
        "psixolog",
        "admin",
        "otaona",
        "oquvchi",
        "oshpaz",
        "tarbiyachi",
      ] as const)
        expect((await as(app, role).get(url)).statusCode, `${role} ${url}`).toBe(403);
      expect((await as(app, null).get(url)).statusCode).toBe(401);
    }
    expect((await as(app, "zavuch").get("/api/academic/overview?from=bad")).statusCode).toBe(400);
  });
});
