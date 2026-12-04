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
beforeEach(resetDb);

const dir = () => as(app, "direktor");

describe("Sozlamalar → Sinflar", () => {
  it("GET: direktor ro'yxatni oladi (bo'sh)", async () => {
    const res = await dir().get("/api/settings/classes");
    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({ items: [] });
  });

  it("GET: zavuch, admin, ota-ona → 403", async () => {
    for (const role of ["zavuch", "admin", "otaona"] as const) {
      const res = await as(app, role).get("/api/settings/classes");
      expect(res.statusCode).toBe(403);
      expect(res.json().error.code).toBe("FORBIDDEN");
    }
  });

  it("POST: yaratadi, harfni katta qiladi, tartiblangan ro'yxat", async () => {
    expect((await dir().post("/api/settings/classes", { grade: 9, letter: "b" })).statusCode).toBe(
      201,
    );
    const a = await dir().post("/api/settings/classes", { grade: 9, letter: "A" });
    expect(a.json()).toMatchObject({ grade: 9, letter: "A", name: "9-A", studentCount: 0 });
    const list = (await dir().get("/api/settings/classes"))
      .json()
      .items.map((c: { name: string }) => c.name);
    expect(list).toEqual(["9-A", "9-B"]);
  });

  it("POST: takror → 409, noto'g'ri qiymatlar → 400 maydon xabarlari bilan", async () => {
    await dir().post("/api/settings/classes", { grade: 5, letter: "A" });
    const dup = await dir().post("/api/settings/classes", { grade: 5, letter: "a" });
    expect(dup.statusCode).toBe(409);
    expect(dup.json().error.message).toContain("5-A");
    const bad = await dir().post("/api/settings/classes", { grade: 12, letter: "AB" });
    expect(bad.statusCode).toBe(400);
    expect(Object.keys(bad.json().error.details).sort()).toEqual(["grade", "letter"]);
  });

  it("POST: zavuch yarata olmaydi → 403", async () => {
    const res = await as(app, "zavuch").post("/api/settings/classes", { grade: 1, letter: "A" });
    expect(res.statusCode).toBe(403);
  });

  it("PATCH: o'zgartiradi; boshqa sinf bilan to'qnashsa 409; yo'q bo'lsa 404", async () => {
    const a = (await dir().post("/api/settings/classes", { grade: 7, letter: "A" })).json();
    await dir().post("/api/settings/classes", { grade: 7, letter: "B" });
    const ok = await dir().patch(`/api/settings/classes/${a.id}`, { letter: "C" });
    expect(ok.json().name).toBe("7-C");
    expect((await dir().patch(`/api/settings/classes/${a.id}`, { letter: "B" })).statusCode).toBe(
      409,
    );
    expect((await dir().patch("/api/settings/classes/yoq-id", { letter: "D" })).statusCode).toBe(
      404,
    );
  });

  it("DELETE: o'quvchisi bor sinf → 409; bo'sh sinf → 204", async () => {
    const c = (await dir().post("/api/settings/classes", { grade: 3, letter: "A" })).json();
    await mkStudent({ fullName: "Test O'quvchi", gender: "qiz", classId: c.id });
    const blocked = await dir().del(`/api/settings/classes/${c.id}`);
    expect(blocked.statusCode).toBe(409);
    expect(blocked.json().error.message).toContain("1 ta o'quvchi");
    await prisma.student.deleteMany();
    expect((await dir().del(`/api/settings/classes/${c.id}`)).statusCode).toBe(204);
    expect((await dir().del(`/api/settings/classes/${c.id}`)).statusCode).toBe(404);
  });
});

describe("Sozlamalar → Fanlar va narxlar", () => {
  it("POST/GET: yaratadi, standart guruh asosiy va faol", async () => {
    const res = await dir().post("/api/settings/subjects", { name: "English", price: 900000 });
    expect(res.statusCode).toBe(201);
    expect(res.json()).toMatchObject({
      name: "English",
      price: 900000,
      group: "asosiy",
      active: true,
    });
    expect((await dir().get("/api/settings/subjects")).json().items).toHaveLength(1);
  });

  it("POST: nom katta-kichik harfdan qat'i nazar takror → 409; manfiy narx → 400", async () => {
    await dir().post("/api/settings/subjects", { name: "IT", price: 900000 });
    expect((await dir().post("/api/settings/subjects", { name: "it", price: 1 })).statusCode).toBe(
      409,
    );
    const bad = await dir().post("/api/settings/subjects", { name: "Kimyo", price: -5 });
    expect(bad.statusCode).toBe(400);
    expect(bad.json().error.details.price).toBeTruthy();
  });

  it("PATCH: narx va faollik; bo'sh tana → 400; admin → 403", async () => {
    const s = (await dir().post("/api/settings/subjects", { name: "SAT", price: 1200000 })).json();
    const upd = await dir().patch(`/api/settings/subjects/${s.id}`, {
      price: 1300000,
      active: false,
    });
    expect(upd.json()).toMatchObject({ price: 1300000, active: false });
    expect((await dir().patch(`/api/settings/subjects/${s.id}`, {})).statusCode).toBe(400);
    expect(
      (await as(app, "admin").patch(`/api/settings/subjects/${s.id}`, { price: 1 })).statusCode,
    ).toBe(403);
  });

  it("DELETE: o'quvchi tanlagan fan → 409 (nofaol qilish taklifi); bo'sh fan → 204", async () => {
    const s = (
      await dir().post("/api/settings/subjects", { name: "Biologiya", price: 850000 })
    ).json();
    const other = await prisma.subject.create({ data: { name: "Kimyo", price: 1 } });
    await mkStudent({ fullName: "Test", gender: "ogil" }, [s.id, other.id]);
    const blocked = await dir().del(`/api/settings/subjects/${s.id}`);
    expect(blocked.statusCode).toBe(409);
    expect(blocked.json().error.message).toContain("nofaol");
    await prisma.student.deleteMany();
    expect((await dir().del(`/api/settings/subjects/${s.id}`)).statusCode).toBe(204);
  });

  it("DB cheklovi: o'quvchiga 3-fan (slot 3) qo'shib bo'lmaydi", async () => {
    const subs = await Promise.all(
      ["A1", "A2", "A3"].map((name) => prisma.subject.create({ data: { name, price: 1 } })),
    );
    const st = await mkStudent({ fullName: "Test", gender: "qiz" }, [subs[0].id, subs[1].id]);
    await expect(
      prisma.studentSubject.create({ data: { studentId: st.id, subjectId: subs[2].id, slot: 3 } }),
    ).rejects.toThrow();
    await expect(
      prisma.studentSubject.create({ data: { studentId: st.id, subjectId: subs[2].id, slot: 2 } }),
    ).rejects.toThrow();
  });
});

describe("Sozlamalar → O'quv xonalari", () => {
  it("POST: yaratadi va audit yozadi; bo'sh nom → 400; takror (katta-kichik harf farqsiz) → 409", async () => {
    const r = await dir().post("/api/settings/classrooms", { name: " 101-xona " });
    expect(r.statusCode).toBe(201);
    expect(r.json()).toMatchObject({ name: "101-xona", lessonCount: 0 });
    expect(await prisma.auditLog.count({ where: { action: "classroom.create" } })).toBe(1);
    expect((await dir().post("/api/settings/classrooms", { name: "  " })).statusCode).toBe(400);
    expect((await dir().post("/api/settings/classrooms", { name: "101-XONA" })).statusCode).toBe(
      409,
    );
    const list = (await dir().get("/api/settings/classrooms")).json();
    expect(list.items.map((x: { name: string }) => x.name)).toEqual(["101-xona"]);
  });

  it("yangi xona dars jadvali tanlovida chiqadi; darsi bor xonani o'chirib bo'lmaydi", async () => {
    const room = (await dir().post("/api/settings/classrooms", { name: "Fizika xonasi" })).json();
    const lookups = (await as(app, "zavuch").get("/api/timetable/lookups")).json();
    expect(lookups.rooms.map((x: { id: string }) => x.id)).toContain(room.id);

    const cls = await prisma.schoolClass.create({ data: { grade: 7, letter: "A" } });
    const subject = await prisma.subject.create({ data: { name: "Fizika", price: 100 } });
    const teacher = await prisma.teacher.create({
      data: { fullName: "Ustoz", salary: 0, subjectId: subject.id },
    });
    await prisma.timetableEntry.create({
      data: {
        day: 1,
        lesson: 1,
        classId: cls.id,
        subjectId: subject.id,
        teacherId: teacher.id,
        roomId: room.id,
      },
    });
    const del = await dir().del(`/api/settings/classrooms/${room.id}`);
    expect(del.statusCode).toBe(409);
    expect(del.json().error.message).toContain("1 ta dars");
    await prisma.timetableEntry.deleteMany();
    expect((await dir().del(`/api/settings/classrooms/${room.id}`)).statusCode).toBe(204);
    expect((await dir().del(`/api/settings/classrooms/${room.id}`)).statusCode).toBe(404);
  });

  it("zavuch va ustoz o'quv xonasi qo'sha olmaydi → 403", async () => {
    for (const role of ["zavuch", "oqituvchi"] as const)
      expect((await as(app, role).post("/api/settings/classrooms", { name: "X" })).statusCode).toBe(
        403,
      );
  });
});

describe("Sozlamalar → Yotoqxona xonalari", () => {
  it("POST: qavat raqamdan hisoblanadi; noto'g'ri raqam → 400; takror → 409", async () => {
    const r = await dir().post("/api/settings/dorm-rooms", {
      number: "205",
      group: "qiz",
      capacity: 2,
    });
    expect(r.statusCode).toBe(201);
    expect(r.json()).toMatchObject({ number: "205", floor: 2, occupied: 0 });
    expect(
      (await dir().post("/api/settings/dorm-rooms", { number: "20A", group: "qiz", capacity: 2 }))
        .statusCode,
    ).toBe(400);
    expect(
      (await dir().post("/api/settings/dorm-rooms", { number: "205", group: "ogil", capacity: 2 }))
        .statusCode,
    ).toBe(409);
  });

  it("PATCH/DELETE: yashovchisi bor xona — sig'imni kamaytirib va o'chirib bo'lmaydi", async () => {
    const r = (
      await dir().post("/api/settings/dorm-rooms", { number: "101", group: "ogil", capacity: 2 })
    ).json();
    await mkStudent({ fullName: "A", gender: "ogil", dormRoomId: r.id });
    await mkStudent({ fullName: "B", gender: "ogil", dormRoomId: r.id });
    expect(
      (await dir().patch(`/api/settings/dorm-rooms/${r.id}`, { capacity: 1 })).statusCode,
    ).toBe(409);
    expect(
      (await dir().patch(`/api/settings/dorm-rooms/${r.id}`, { group: "qiz" })).statusCode,
    ).toBe(409);
    expect(
      (await dir().patch(`/api/settings/dorm-rooms/${r.id}`, { capacity: 3 })).json().capacity,
    ).toBe(3);
    const del = await dir().del(`/api/settings/dorm-rooms/${r.id}`);
    expect(del.statusCode).toBe(409);
    expect(del.json().error.message).toContain("2 ta o'quvchi");
    await prisma.student.deleteMany();
    expect((await dir().del(`/api/settings/dorm-rooms/${r.id}`)).statusCode).toBe(204);
  });

  it("tarbiyachi xonalar sozlamasini o'zgartira olmaydi → 403", async () => {
    const res = await as(app, "tarbiyachi").post("/api/settings/dorm-rooms", {
      number: "102",
      group: "ogil",
      capacity: 2,
    });
    expect(res.statusCode).toBe(403);
  });
});

describe("Sozlamalar → Smena vaqti", () => {
  it("GET: saqlanmagan bo'lsa standart 22:00–07:00, 5 soniya", async () => {
    expect((await dir().get("/api/settings/dorm")).json()).toEqual({
      shiftStart: "22:00",
      shiftEnd: "07:00",
      undoSeconds: 5,
    });
  });

  it("PUT: saqlaydi va qayta o'qiladi", async () => {
    const body = { shiftStart: "21:30", shiftEnd: "07:00", undoSeconds: 5 };
    expect((await dir().put("/api/settings/dorm", body)).statusCode).toBe(200);
    expect((await dir().get("/api/settings/dorm")).json()).toEqual(body);
  });

  it("PUT: noto'g'ri vaqt, bir xil boshlanish/tugash, oyna > 30 → 400", async () => {
    const bad = await dir().put("/api/settings/dorm", {
      shiftStart: "25:00",
      shiftEnd: "07:00",
      undoSeconds: 5,
    });
    expect(bad.json().error.details.shiftStart).toBeTruthy();
    const same = await dir().put("/api/settings/dorm", {
      shiftStart: "22:00",
      shiftEnd: "22:00",
      undoSeconds: 5,
    });
    expect(same.json().error.details.shiftEnd).toBeTruthy();
    expect(
      (
        await dir().put("/api/settings/dorm", {
          shiftStart: "22:00",
          shiftEnd: "07:00",
          undoSeconds: 60,
        })
      ).statusCode,
    ).toBe(400);
  });

  it("PUT: ota-ona → 403", async () => {
    const res = await as(app, "otaona").put("/api/settings/dorm", {
      shiftStart: "22:00",
      shiftEnd: "07:00",
      undoSeconds: 5,
    });
    expect(res.statusCode).toBe(403);
  });
});
