import { addDays, dayIndex, tashkentToday, weekStart } from "@toshbekov/shared";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { buildApp } from "../src/app";
import { prisma } from "../src/db";
import { as, asUser, mkStudent, resetDb, type TestApp } from "./helpers";

let app: TestApp;
beforeAll(async () => {
  app = await buildApp({ logger: false });
});
afterAll(async () => {
  await app.close();
  await prisma.$disconnect();
});

const dir = () => as(app, "direktor");
const TODAY = tashkentToday();
/** Bugungacha bo'lgan oxirgi shu hafta kuni (0 = Dushanba) */
const pastDay = (day: number) => {
  const d = addDays(weekStart(TODAY), day);
  return d > TODAY ? addDays(d, -7) : d;
};
const MON = pastDay(0);

async function fixture() {
  const [c9a, c9b] = await Promise.all([
    prisma.schoolClass.create({ data: { grade: 9, letter: "A" } }),
    prisma.schoolClass.create({ data: { grade: 9, letter: "B" } }),
  ]);
  const [eng, it_, chem] = await Promise.all([
    prisma.subject.create({ data: { name: "English", price: 900_000 } }),
    prisma.subject.create({ data: { name: "IT", price: 900_000 } }),
    // Ikkinchi fan (aniq 2 ta qoidasi) — 9-A darslarida yo'q, ro'yxatlarga ta'sir qilmaydi
    prisma.subject.create({ data: { name: "Kimyo", price: 850_000 } }),
  ]);
  const [r201, r202] = await Promise.all([
    prisma.room.create({ data: { name: "201" } }),
    prisma.room.create({ data: { name: "202" } }),
  ]);
  const [u1, u2, uStudent, uParentA, uParentB] = await Promise.all([
    prisma.user.create({ data: { fullName: "Nilufar Hasanova", role: "oqituvchi" } }),
    prisma.user.create({ data: { fullName: "Kamola Yusupova", role: "oqituvchi" } }),
    prisma.user.create({ data: { fullName: "Aziza Karimova", role: "oquvchi" } }),
    prisma.user.create({ data: { fullName: "Dilnoza Karimova", role: "otaona" } }),
    prisma.user.create({ data: { fullName: "Rustam Nazarov", role: "otaona" } }),
  ]);
  const [t1, t2, t3] = await Promise.all([
    prisma.teacher.create({
      data: { fullName: "Nilufar Hasanova", subjectId: eng.id, salary: 1, userId: u1.id },
    }),
    prisma.teacher.create({
      data: { fullName: "Kamola Yusupova", subjectId: eng.id, salary: 1, userId: u2.id },
    }),
    prisma.teacher.create({ data: { fullName: "Otabek Qodirov", subjectId: it_.id, salary: 1 } }),
  ]);
  const room = await prisma.dormRoom.create({ data: { number: "201", group: "qiz", floor: 2 } });
  const mk = (fullName: string, classId: string, subj: string[], extra = {}) =>
    mkStudent({ fullName, gender: "qiz", classId, ...extra }, subj);
  const aziza = await mk("Aziza Karimova", c9a.id, [eng.id, it_.id], {
    dormRoomId: room.id,
    userId: uStudent.id,
  });
  await mk("Bobur Nazarov", c9a.id, [eng.id, chem.id]);
  await mk("Lola IT", c9a.id, [it_.id, chem.id]);
  const kamron = await mk("Kamron Karimov", c9b.id, [eng.id, chem.id]);
  const [pA, pB] = await Promise.all([
    prisma.parent.create({
      data: { fullName: "Dilnoza", phone: "+998900000001", userId: uParentA.id },
    }),
    prisma.parent.create({
      data: { fullName: "Rustam", phone: "+998900000002", userId: uParentB.id },
    }),
  ]);
  await prisma.studentParent.createMany({
    data: [
      { studentId: aziza.id, parentId: pA.id },
      { studentId: kamron.id, parentId: pB.id },
    ],
  });
  // Dushanba 1-dars: 9-A English (Nilufar, 201)
  await prisma.timetableEntry.create({
    data: {
      classId: c9a.id,
      day: 0,
      lesson: 1,
      subjectId: eng.id,
      teacherId: t1.id,
      roomId: r201.id,
    },
  });
  // Dushanba 2-dars: 9-A IT (Otabek, 202)
  await prisma.timetableEntry.create({
    data: {
      classId: c9a.id,
      day: 0,
      lesson: 2,
      subjectId: it_.id,
      teacherId: t3.id,
      roomId: r202.id,
    },
  });
  return { c9a, c9b, eng, it_, r201, r202, u1, u2, uStudent, uParentA, uParentB, t1, t2, t3 };
}

let f: Awaited<ReturnType<typeof fixture>> & {
  e1: string;
  e2: string;
  aziza: string;
  bobur: string;
  kamron: string;
  lola: string;
};
beforeEach(async () => {
  await resetDb();
  const base = await fixture();
  const entries = await prisma.timetableEntry.findMany({ orderBy: { lesson: "asc" } });
  const st = await prisma.student.findMany();
  const id = (n: string) => st.find((s) => s.fullName === n)!.id;
  f = {
    ...base,
    e1: entries[0].id,
    e2: entries[1].id,
    aziza: id("Aziza Karimova"),
    bobur: id("Bobur Nazarov"),
    kamron: id("Kamron Karimov"),
    lola: id("Lola IT"),
  };
});

const lessonBody = (over: Record<string, unknown> = {}) => ({
  day: 0,
  lesson: 1,
  classId: f.c9b.id,
  subjectId: f.eng.id,
  teacherId: f.t2.id,
  roomId: f.r202.id,
  ...over,
});

describe("Dars jadvali: to'qnashuvlar (409, qaysi dars bilan)", () => {
  it("bo'sh vaqtga dars qo'shiladi", async () => {
    const r = await dir().post("/api/timetable", lessonBody());
    expect(r.statusCode).toBe(201);
    expect(r.json()).toMatchObject({
      className: "9-B",
      subject: "English",
      teacher: "Kamola Yusupova",
    });
  });

  it("sinf to'qnashuvi", async () => {
    const r = await dir().post("/api/timetable", lessonBody({ classId: f.c9a.id }));
    expect(r.statusCode).toBe(409);
    expect(r.json().error.message).toBe(
      "9-A sinfida Dushanba 1-dars band: English (Nilufar Hasanova, 201)",
    );
    expect(r.json().error.details).toEqual({ conflict: "class", conflictId: f.e1 });
  });

  it("o'qituvchi to'qnashuvi", async () => {
    const r = await dir().post("/api/timetable", lessonBody({ teacherId: f.t1.id }));
    expect(r.statusCode).toBe(409);
    expect(r.json().error.message).toBe(
      "Nilufar Hasanova Dushanba 1-darsda 9-A sinfida dars o'tadi (English, 201)",
    );
    expect(r.json().error.details.conflict).toBe("teacher");
  });

  it("xona to'qnashuvi", async () => {
    const r = await dir().post("/api/timetable", lessonBody({ roomId: f.r201.id }));
    expect(r.statusCode).toBe(409);
    expect(r.json().error.message).toBe(
      "201 xonasi Dushanba 1-darsda band: 9-A, English (Nilufar Hasanova)",
    );
  });

  it("tahrirlashda to'qnashuv → 409; o'zi bilan to'qnashmaydi; o'chirish", async () => {
    const moved = await dir().patch(`/api/timetable/${f.e2}`, { lesson: 1 });
    expect(moved.statusCode).toBe(409);
    expect(moved.json().error.details.conflict).toBe("class");
    const same = await dir().patch(`/api/timetable/${f.e1}`, { roomId: f.r201.id });
    expect(same.statusCode).toBe(200);
    const ok = await dir().patch(`/api/timetable/${f.e2}`, { lesson: 3, day: 2 });
    expect(ok.json()).toMatchObject({ day: 2, lesson: 3 });
    expect((await dir().del(`/api/timetable/${f.e2}`)).statusCode).toBe(204);
    expect((await dir().del(`/api/timetable/${f.e2}`)).statusCode).toBe(404);
  });

  it("noto'g'ri qiymatlar → 400; o'qituvchi boshqa fanni o'qitmaydi → 400", async () => {
    const bad = await dir().post("/api/timetable", lessonBody({ lesson: 7, day: 6 }));
    expect(bad.statusCode).toBe(400);
    expect(bad.json().error.details).toMatchObject({
      lesson: "Dars raqami 1 dan 6 gacha",
      day: "Kun Dushanbadan Shanbagacha",
    });
    const wrong = await dir().post("/api/timetable", lessonBody({ subjectId: f.it_.id }));
    expect(wrong.statusCode).toBe(400);
    expect(wrong.json().error.details.teacherId).toBe("Kamola Yusupova «IT» fanini o'qitmaydi");
  });

  it("DB cheklovi: to'g'ridan-to'g'ri ikki dars bir sinfga bir vaqtda yozilmaydi", async () => {
    await expect(
      prisma.timetableEntry.create({
        data: {
          classId: f.c9a.id,
          day: 0,
          lesson: 1,
          subjectId: f.eng.id,
          teacherId: f.t2.id,
          roomId: f.r202.id,
        },
      }),
    ).rejects.toThrow();
  });

  it("ruxsat: zavuch qo'sha oladi; o'qituvchi → 403; ota-ona jadvalni ko'rmaydi → 403", async () => {
    expect((await as(app, "zavuch").post("/api/timetable", lessonBody())).statusCode).toBe(201);
    expect(
      (await asUser(app, f.u1.id).post("/api/timetable", lessonBody({ day: 3 }))).statusCode,
    ).toBe(403);
    expect((await asUser(app, f.uParentA.id).get("/api/timetable")).statusCode).toBe(403);
    expect((await as(app, null).get("/api/timetable")).statusCode).toBe(401);
  });

  it("ko'rinish: sinf/o'qituvchi/xona filtri; o'qituvchi faqat o'zinikini, o'quvchi faqat o'z fanlarini", async () => {
    expect((await dir().get(`/api/timetable?classId=${f.c9a.id}`)).json().items).toHaveLength(2);
    expect((await dir().get(`/api/timetable?roomId=${f.r202.id}`)).json().items[0].subject).toBe(
      "IT",
    );
    const teacher = await asUser(app, f.u1.id).get(`/api/timetable?teacherId=${f.t3.id}`);
    expect(teacher.json().items).toEqual([]);
    const own = await asUser(app, f.u1.id).get("/api/timetable");
    expect(own.json().items.map((e: { subject: string }) => e.subject)).toEqual(["English"]);
    const student = await asUser(app, f.uStudent.id).get("/api/timetable");
    expect(student.json().items).toHaveLength(2);
  });
});

describe("Davomat: faqat o'z darsi (boshqa o'qituvchi → 403)", () => {
  const marks = () => [
    { studentId: f.aziza, status: "keldi" },
    { studentId: f.bobur, status: "kechikdi" },
  ];

  it("o'qituvchi o'z darsi ro'yxatini oladi (sinf + fan), saqlaydi va tahrirlaydi", async () => {
    const t1 = asUser(app, f.u1.id);
    const r = await t1.get(`/api/attendance/lessons/${f.e1}?date=${MON}`);
    expect(r.statusCode).toBe(200);
    expect(r.json().students.map((s: { fullName: string }) => s.fullName)).toEqual([
      "Aziza Karimova",
      "Bobur Nazarov",
    ]);
    expect(r.json().saved).toBe(false);
    expect(
      (await t1.put(`/api/attendance/lessons/${f.e1}`, { date: MON, marks: marks() })).statusCode,
    ).toBe(200);
    const after = (await t1.get(`/api/attendance/lessons/${f.e1}?date=${MON}`)).json();
    expect(after.saved).toBe(true);
    expect(after.students.map((s: { status: string }) => s.status)).toEqual(["keldi", "kechikdi"]);
    await t1.put(`/api/attendance/lessons/${f.e1}`, {
      date: MON,
      marks: [{ studentId: f.bobur, status: "sababli" }],
    });
    const edited = (await t1.get(`/api/attendance/lessons/${f.e1}?date=${MON}`)).json();
    expect(edited.students[1].status).toBe("sababli");
  });

  it("boshqa o'qituvchining darsi → 403 (ko'rish ham, saqlash ham)", async () => {
    const t2 = asUser(app, f.u2.id);
    const g = await t2.get(`/api/attendance/lessons/${f.e1}?date=${MON}`);
    expect(g.statusCode).toBe(403);
    expect(g.json().error.message).toBe(
      "Bu dars sizniki emas — faqat o'z darslaringizga davomat qilasiz",
    );
    expect(
      (await t2.put(`/api/attendance/lessons/${f.e1}`, { date: MON, marks: marks() })).statusCode,
    ).toBe(403);
    expect(
      (await as(app, "otaona").get(`/api/attendance/lessons/${f.e1}?date=${MON}`)).statusCode,
    ).toBe(403);
  });

  it("zavuch va direktor istalgan darsga davomat qila oladi", async () => {
    const r = await as(app, "zavuch").put(`/api/attendance/lessons/${f.e1}`, {
      date: MON,
      marks: marks(),
    });
    expect(r.statusCode).toBe(200);
  });

  it("xatolar: hafta kuni mos emas, kelajak, begona o'quvchi, noto'g'ri holat → 400", async () => {
    const t1 = asUser(app, f.u1.id);
    const tue = addDays(MON, 1) <= TODAY ? addDays(MON, 1) : addDays(MON, -6);
    const wrongDay = await t1.put(`/api/attendance/lessons/${f.e1}`, { date: tue, marks: marks() });
    expect(wrongDay.statusCode).toBe(400);
    expect(wrongDay.json().error.details.date).toMatch(/hafta kuni/);
    const future = await t1.put(`/api/attendance/lessons/${f.e1}`, {
      date: addDays(MON, 7),
      marks: marks(),
    });
    expect(future.statusCode).toBe(400);
    const outsider = await t1.put(`/api/attendance/lessons/${f.e1}`, {
      date: MON,
      marks: [{ studentId: f.kamron, status: "keldi" }],
    });
    expect(outsider.statusCode).toBe(400);
    const status = await t1.put(`/api/attendance/lessons/${f.e1}`, {
      date: MON,
      marks: [{ studentId: f.aziza, status: "bor" }],
    });
    expect(status.statusCode).toBe(400);
  });

  it("o'qituvchi kabineti: kun darslari va guruhlari; boshqa rol → 403", async () => {
    const t1 = asUser(app, f.u1.id);
    await t1.put(`/api/attendance/lessons/${f.e1}`, { date: MON, marks: marks() });
    const day = (await t1.get(`/api/teacher/day?date=${MON}`)).json();
    expect(day.lessons).toHaveLength(1);
    expect(day.lessons[0]).toMatchObject({ className: "9-A", students: 2, marked: 2 });
    const groups = (await t1.get("/api/teacher/groups")).json();
    expect(groups.items[0]).toMatchObject({
      className: "9-A",
      subject: "English",
      lessonsPerWeek: 1,
    });
    expect((await dir().get("/api/teacher/day")).statusCode).toBe(403);
  });
});

describe("Yotoqxona: «darsga tushish» 1-dars davomatidan", () => {
  const shift = () => new Date(`${addDays(MON, -1)}T00:00:00Z`);
  const log = () =>
    prisma.dormLog.findUnique({ where: { studentId_date: { studentId: f.aziza, date: shift() } } });

  it("1-dars «keldi» → smena yozuvida 08:00 (davomat); «kelmadi» → olib tashlanadi", async () => {
    const t1 = asUser(app, f.u1.id);
    await t1.put(`/api/attendance/lessons/${f.e1}`, {
      date: MON,
      marks: [
        { studentId: f.aziza, status: "keldi" },
        { studentId: f.bobur, status: "keldi" },
      ],
    });
    expect(await log()).toMatchObject({ lesson: "08:00", lessonSource: "davomat" });
    // Yotoqxonada yashamaydigan o'quvchiga yozuv yaratilmaydi
    expect(await prisma.dormLog.count({ where: { studentId: f.bobur } })).toBe(0);
    await t1.put(`/api/attendance/lessons/${f.e1}`, {
      date: MON,
      marks: [{ studentId: f.aziza, status: "kelmadi" }],
    });
    expect(await log()).toMatchObject({ lesson: null, lessonSource: null });
  });

  it("2-dars davomati «darsga tushish»ga ta'sir qilmaydi", async () => {
    await dir().put(`/api/attendance/lessons/${f.e2}`, {
      date: MON,
      marks: [{ studentId: f.aziza, status: "keldi" }],
    });
    expect(await log()).toBeNull();
  });

  it("qo'lda (zaxira): davomat bo'lmasa tarbiyachi kiritadi; davomat bo'lsa → 409; zavuch → 403", async () => {
    const tutor = as(app, "tarbiyachi");
    const manual = await tutor.put("/api/dorm/lesson", {
      studentId: f.aziza,
      date: MON,
      time: "08:20",
    });
    expect(manual.statusCode).toBe(200);
    expect(await log()).toMatchObject({ lesson: "08:20", lessonSource: "qolda" });
    // Davomat keyin belgilansa — asosiy manba davomat
    await asUser(app, f.u1.id).put(`/api/attendance/lessons/${f.e1}`, {
      date: MON,
      marks: [{ studentId: f.aziza, status: "keldi" }],
    });
    expect(await log()).toMatchObject({ lesson: "08:00", lessonSource: "davomat" });
    const blocked = await tutor.put("/api/dorm/lesson", {
      studentId: f.aziza,
      date: MON,
      time: "08:30",
    });
    expect(blocked.statusCode).toBe(409);
    const future = await tutor.put("/api/dorm/lesson", {
      studentId: f.aziza,
      date: addDays(TODAY, 1),
      time: "08:10",
    });
    expect(future.statusCode).toBe(400);
    expect(future.json().error.details.date).toMatch(/Kelajakdagi/);
    const notDorm = await tutor.put("/api/dorm/lesson", {
      studentId: f.bobur,
      date: MON,
      time: "08:30",
    });
    expect(notDorm.statusCode).toBe(409);
    expect(
      (
        await as(app, "zavuch").put("/api/dorm/lesson", {
          studentId: f.aziza,
          date: MON,
          time: "08:30",
        })
      ).statusCode,
    ).toBe(403);
  });
});

describe("Nazorat va ota-ona ko'rinishi", () => {
  it("zavuch: sinflar bo'yicha davomat va belgilanmagan darslar; o'qituvchi → 403", async () => {
    // Bugun dushanba bo'lsa, darslar hali boshlanmagan bo'lishi mumkin — o'tgan dushanba olinadi
    const D = MON === TODAY ? addDays(MON, -7) : MON;
    await asUser(app, f.u1.id).put(`/api/attendance/lessons/${f.e1}`, {
      date: D,
      marks: [
        { studentId: f.aziza, status: "keldi" },
        { studentId: f.bobur, status: "kelmadi" },
      ],
    });
    const z = as(app, "zavuch");
    const sum = (await z.get(`/api/attendance/summary?from=${D}&to=${D}`)).json();
    expect(sum.items).toEqual([
      expect.objectContaining({ className: "9-A", lessons: 2, marked: 1, records: 2, percent: 50 }),
    ]);
    const un = (await z.get(`/api/attendance/unmarked?from=${D}&to=${D}`)).json();
    expect(un.items.map((u: { subject: string; date: string }) => [u.subject, u.date])).toEqual([
      ["IT", D],
    ]);
    expect(
      (await asUser(app, f.u1.id).get(`/api/attendance/summary?from=${D}&to=${D}`)).statusCode,
    ).toBe(403);
    const range = await z.get(`/api/attendance/summary?from=${D}&to=${addDays(D, 40)}`);
    expect(range.statusCode).toBe(400);
  });

  it("o'quvchisi yo'q dars nazoratda sanalmaydi (belgilanmagan emas)", async () => {
    // 9-B da IT ni tanlagan o'quvchi yo'q
    await prisma.timetableEntry.create({
      data: {
        classId: f.c9b.id,
        day: 0,
        lesson: 3,
        subjectId: f.it_.id,
        teacherId: f.t3.id,
        roomId: f.r202.id,
      },
    });
    const z = as(app, "zavuch");
    const un = (await z.get(`/api/attendance/unmarked?from=${MON}&to=${MON}`)).json();
    expect(un.items.map((u: { className: string }) => u.className)).not.toContain("9-B");
    const sum = (await z.get(`/api/attendance/summary?from=${MON}&to=${MON}`)).json();
    expect(sum.items.find((r: { className: string }) => r.className === "9-B")).toBeUndefined();
  });

  it("ota-ona faqat o'z farzandi davomatini ko'radi (begona → 404)", async () => {
    await asUser(app, f.u1.id).put(`/api/attendance/lessons/${f.e1}`, {
      date: MON,
      marks: [{ studentId: f.aziza, status: "keldi" }],
    });
    const own = await asUser(app, f.uParentA.id).get(`/api/students/${f.aziza}/attendance`);
    expect(own.statusCode).toBe(200);
    expect(own.json()).toMatchObject({ counts: { keldi: 1 }, percent: 100 });
    expect(own.json().records[0]).toMatchObject({ date: MON, lesson: 1, subject: "English" });
    const other = await asUser(app, f.uParentB.id).get(`/api/students/${f.aziza}/attendance`);
    expect(other.statusCode).toBe(404);
  });

  it("dashboard: bugungi davomat haqiqiy hisoblanadi", async () => {
    const day = dayIndex(TODAY);
    if (day === null) return; // yakshanba — dars yo'q
    const e = await prisma.timetableEntry.create({
      data: {
        classId: f.c9a.id,
        day,
        lesson: 6,
        subjectId: f.eng.id,
        teacherId: f.t2.id,
        roomId: f.r202.id,
      },
    });
    await dir().put(`/api/attendance/lessons/${e.id}`, {
      date: TODAY,
      marks: [
        { studentId: f.aziza, status: "keldi" },
        { studentId: f.bobur, status: "kelmadi" },
      ],
    });
    const s = (await dir().get("/api/dashboard/summary")).json();
    expect(s.attendanceToday).toMatchObject({ percent: 50, records: 2, lessonsMarked: 1 });
  });
});
