import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { buildApp } from "../src/app";
import { prisma } from "../src/db";
import { lastDueMonth } from "../src/modules/finance/plans";
import { currentMonth } from "../src/lib/scope";
import { as, asUser, mkStudent, resetDb, type TestApp } from "./helpers";

let app: TestApp;
beforeAll(async () => {
  app = await buildApp({ logger: false });
});
afterAll(async () => {
  vi.useRealTimers();
  await app.close();
  await prisma.$disconnect();
});

const dir = () => as(app, "direktor");
// Sana qotiriladi (faqat Date; taymerlar haqiqiy): natija test kuniga bog'liq bo'lmasin.
// To'lov muddati (oyning 5-sanasi) oldidan va keyin ham tekshirish: TEST_NOW=2026-12-01T07:00:00Z
vi.useFakeTimers({
  toFake: ["Date"],
  now: new Date(process.env.TEST_NOW || "2026-12-15T07:00:00Z"),
});
const MONTH = currentMonth();
/** Joriy oy to'lov muddati o'tganmi (5-sanadan keyin) — qarz shunga qarab hisoblanadi */
const DUE = lastDueMonth() === MONTH;

/** Ikki oila: A oilasida Aziza (2 fan) va Kamron, B oilasida Bobur. Qo'shimcha fan — Kimyo. */
async function fixture() {
  const [c9, c5] = await Promise.all([
    prisma.schoolClass.create({ data: { grade: 9, letter: "A" } }),
    prisma.schoolClass.create({ data: { grade: 5, letter: "A" } }),
  ]);
  const [eng, it_, chem, off] = await Promise.all([
    prisma.subject.create({ data: { name: "English", price: 900_000 } }),
    prisma.subject.create({ data: { name: "IT", price: 900_000 } }),
    prisma.subject.create({ data: { name: "Kimyo", price: 850_000 } }),
    prisma.subject.create({ data: { name: "Nofaol", price: 100_000, active: false } }),
  ]);
  const [rus, bio] = await Promise.all([
    prisma.subject.create({ data: { name: "Rus tili", price: 800_000 } }),
    prisma.subject.create({ data: { name: "Biologiya", price: 800_000 } }),
  ]);
  const [userA, userB] = await Promise.all([
    prisma.user.create({ data: { fullName: "Dilnoza Karimova", role: "otaona" } }),
    prisma.user.create({ data: { fullName: "Rustam Nazarov", role: "otaona" } }),
  ]);
  const [pA, pB] = await Promise.all([
    prisma.parent.create({
      data: { fullName: "Dilnoza Karimova", phone: "+998901234567", userId: userA.id },
    }),
    prisma.parent.create({
      data: { fullName: "Rustam Nazarov", phone: "+998911112233", userId: userB.id },
    }),
  ]);
  const mk = (fullName: string, gender: "qiz" | "ogil", classId: string, subj: string[]) =>
    mkStudent({ fullName, gender, classId }, subj);
  const aziza = await mk("Aziza Karimova", "qiz", c9.id, [eng.id, it_.id]);
  const kamron = await mk("Kamron Karimov", "ogil", c5.id, [eng.id, rus.id]);
  const bobur = await mk("Bobur Nazarov", "ogil", c9.id, [chem.id, bio.id]);
  await prisma.studentParent.createMany({
    data: [
      { studentId: aziza.id, parentId: pA.id, relation: "ona" },
      { studentId: kamron.id, parentId: pA.id, relation: "ona" },
      { studentId: bobur.id, parentId: pB.id, relation: "ota" },
    ],
  });
  // Joriy oy: Aziza to'lagan, Kamron qisman, Bobur qarz; o'tgan oydan Bobur qarzi ham bor
  await prisma.tuitionPlan.createMany({
    data: [
      { studentId: aziza.id, month: MONTH, amount: 1_800_000 },
      { studentId: kamron.id, month: MONTH, amount: 900_000 },
      { studentId: bobur.id, month: MONTH, amount: 850_000 },
      { studentId: bobur.id, month: "2000-01", amount: 100_000 },
    ],
  });
  await prisma.payment.createMany({
    data: [
      { studentId: aziza.id, month: MONTH, amount: 1_800_000, method: "naqd", paidAt: new Date() },
      { studentId: kamron.id, month: MONTH, amount: 400_000, method: "karta", paidAt: new Date() },
    ],
  });
  return { c9, c5, eng, it_, chem, off, userA, userB, pA, pB, aziza, kamron, bobur };
}

let f: Awaited<ReturnType<typeof fixture>>;
beforeEach(async () => {
  await resetDb();
  f = await fixture();
});

describe("O'quvchilar → ro'yxat", () => {
  it("direktor hammani ko'radi; qidiruv, sinf, fan va to'lov filtri", async () => {
    let r = await dir().get("/api/students");
    expect(r.statusCode).toBe(200);
    expect(r.json().total).toBe(3);
    const aziza = r.json().items.find((s: { id: string }) => s.id === f.aziza.id);
    expect(aziza).toMatchObject({
      className: "9-A",
      monthlyFee: 1_800_000,
      payment: "tolangan",
      parentsCount: 1,
    });

    r = await dir().get("/api/students?q=karim");
    expect(r.json().items.map((s: { fullName: string }) => s.fullName)).toEqual([
      "Aziza Karimova",
      "Kamron Karimov",
    ]);
    r = await dir().get(`/api/students?classId=${f.c9.id}`);
    expect(r.json().total).toBe(2);
    r = await dir().get(`/api/students?subjectId=${f.chem.id}`);
    expect(r.json().items[0].fullName).toBe("Bobur Nazarov");
    r = await dir().get("/api/students?payment=qisman");
    expect(r.json().items.map((s: { id: string }) => s.id)).toEqual([f.kamron.id]);
    r = await dir().get("/api/students?payment=qarz");
    expect(r.json().items.map((s: { id: string }) => s.id)).toEqual([f.bobur.id]);
  });

  it("sahifalash: total va page", async () => {
    const r = await dir().get("/api/students?page=2&pageSize=2");
    expect(r.json()).toMatchObject({ total: 3, page: 2, pageSize: 2 });
    expect(r.json().items).toHaveLength(1);
  });

  it("noto'g'ri filtr → 400; rolsiz → 401; oshpaz → 403", async () => {
    expect((await dir().get("/api/students?pageSize=500")).statusCode).toBe(400);
    expect((await dir().get("/api/students?payment=boshqa")).statusCode).toBe(400);
    expect((await as(app, null).get("/api/students")).statusCode).toBe(401);
    expect((await as(app, "oshpaz").get("/api/students")).statusCode).toBe(403);
  });

  it("zavuch ham ro'yxatni ko'radi", async () => {
    expect((await as(app, "zavuch").get("/api/students")).json().total).toBe(3);
  });
});

describe("Moliya ko'rinishi: ro'yxat va profilda rolga qarab", () => {
  const pick = (r: { json: () => { items: { id: string }[] } }, id: string) =>
    r.json().items.find((s) => s.id === id) as Record<string, unknown>;

  it("direktor va buxgalter — narx va to'lov holati; zavuch — faqat narx; psixolog — hech biri", async () => {
    for (const role of ["direktor", "admin"] as const) {
      const a = pick(await as(app, role).get("/api/students"), f.aziza.id);
      expect(a).toMatchObject({ monthlyFee: 1_800_000, payment: "tolangan" });
    }
    const z = pick(await as(app, "zavuch").get("/api/students"), f.aziza.id);
    expect(z).toMatchObject({ monthlyFee: 1_800_000, payment: null });
    const p = pick(await as(app, "psixolog").get("/api/students"), f.aziza.id);
    expect(p).toMatchObject({ monthlyFee: null, payment: null });

    // Profil ham xuddi shunday
    const zd = (await as(app, "zavuch").get(`/api/students/${f.aziza.id}`)).json();
    expect(zd).toMatchObject({ monthlyFee: 1_800_000, payment: null });
    const pd = (await as(app, "psixolog").get(`/api/students/${f.aziza.id}`)).json();
    expect(pd).toMatchObject({ monthlyFee: null, payment: null });
    const dd = (await dir().get(`/api/students/${f.aziza.id}`)).json();
    expect(dd).toMatchObject({ monthlyFee: 1_800_000, payment: "tolangan" });
  });

  it("to'lov holati filtri: zavuch, psixolog, ustoz → 403; direktor, buxgalter → 200", async () => {
    for (const role of ["zavuch", "psixolog", "oqituvchi"] as const)
      expect((await as(app, role).get("/api/students?payment=qarz")).statusCode).toBe(403);
    for (const role of ["direktor", "admin"] as const)
      expect((await as(app, role).get("/api/students?payment=qarz")).statusCode).toBe(200);
  });

  it("fan narxlari ham moliya: psixologga ro'yxat va profilda null, zavuchga ko'rinadi", async () => {
    const p = pick(await as(app, "psixolog").get("/api/students"), f.aziza.id) as {
      subjects: { price: number | null }[];
    };
    expect(p.subjects.map((x) => x.price)).toEqual([null, null]);
    const pd = (await as(app, "psixolog").get(`/api/students/${f.aziza.id}`)).json();
    expect(pd.subjects.every((x: { price: unknown }) => x.price === null)).toBe(true);
    const z = pick(await as(app, "zavuch").get("/api/students"), f.aziza.id) as {
      subjects: { price: number | null }[];
    };
    expect(z.subjects.map((x) => x.price)).toEqual([900_000, 900_000]);
  });

  it("lookups: psixolog filtrlari uchun oladi (narxsiz); zavuch — narx bilan; boshqalar → 403", async () => {
    const ps = await as(app, "psixolog").get("/api/students/lookups");
    expect(ps.statusCode).toBe(200);
    expect(ps.json().classes.map((c: { name: string }) => c.name)).toEqual(["5-A", "9-A"]);
    expect(ps.json().subjects.length).toBeGreaterThan(0);
    expect(ps.json().subjects.every((x: { price: unknown }) => x.price === null)).toBe(true);
    const z = await as(app, "zavuch").get("/api/students/lookups");
    expect(z.json().subjects.find((x: { name: string }) => x.name === "English").price).toBe(
      900_000,
    );
    for (const role of ["oqituvchi", "otaona", "oquvchi", "oshpaz", "tarbiyachi"] as const)
      expect((await as(app, role).get("/api/students/lookups")).statusCode, role).toBe(403);
  });

  it("moliya tabi: zavuch, psixolog, ustoz → 403", async () => {
    for (const role of ["zavuch", "psixolog", "oqituvchi"] as const)
      expect((await as(app, role).get(`/api/students/${f.aziza.id}/finance`)).statusCode).toBe(403);
  });
});

describe("Ota-ona faqat o'z farzandini ko'radi", () => {
  it("ro'yxat va farzandlarim — faqat o'zinikilar", async () => {
    const r = await asUser(app, f.userA.id).get("/api/students");
    expect(
      r
        .json()
        .items.map((s: { id: string }) => s.id)
        .sort(),
    ).toEqual([f.aziza.id, f.kamron.id].sort());
    const me = await asUser(app, f.userA.id).get("/api/me/children");
    expect(me.json().items.map((c: { fullName: string }) => c.fullName)).toEqual([
      "Aziza Karimova",
      "Kamron Karimov",
    ]);
    const meB = await asUser(app, f.userB.id).get("/api/me/children");
    expect(meB.json().items).toHaveLength(1);
  });

  it("boshqa farzand profili, moliya, testlar, yotoqxona → 404", async () => {
    for (const tab of ["", "/finance", "/tests", "/dorm"]) {
      const own = await asUser(app, f.userA.id).get(`/api/students/${f.aziza.id}${tab}`);
      expect(own.statusCode, `o'z farzandi ${tab}`).toBe(200);
      const other = await asUser(app, f.userA.id).get(`/api/students/${f.bobur.id}${tab}`);
      expect(other.statusCode, `begona farzand ${tab}`).toBe(404);
      expect(other.json().error.code).toBe("NOT_FOUND");
    }
  });

  it("ota-ona o'quvchini tahrirlay, fan yoki ota-ona qo'sha olmaydi → 403", async () => {
    const pa = asUser(app, f.userA.id);
    expect((await pa.patch(`/api/students/${f.aziza.id}`, { fullName: "X Y Z" })).statusCode).toBe(
      403,
    );
    expect(
      (await pa.put(`/api/students/${f.kamron.id}/subjects`, { subjectIds: [f.it_.id, f.chem.id] }))
        .statusCode,
    ).toBe(403);
    expect((await pa.get("/api/parents")).statusCode).toBe(403);
  });

  it("farzandlarim — faqat ota-ona roli; zavuch moliya tabini ko'rmaydi → 403", async () => {
    expect((await dir().get("/api/me/children")).statusCode).toBe(403);
    expect((await as(app, "zavuch").get(`/api/students/${f.aziza.id}/finance`)).statusCode).toBe(
      403,
    );
  });
});

describe("O'quvchi profili tablari", () => {
  it("Umumiy: ota-onalar va fanlar; Moliya: oylar, to'lovlar, qarz", async () => {
    const r = await dir().get(`/api/students/${f.aziza.id}`);
    expect(r.json()).toMatchObject({
      fullName: "Aziza Karimova",
      parents: [{ fullName: "Dilnoza Karimova", relation: "ona" }],
    });
    expect(r.json().subjects.map((s: { name: string }) => s.name)).toEqual(["English", "IT"]);
    const fin = await dir().get(`/api/students/${f.bobur.id}/finance`);
    // Bobur: joriy oy 850 000 (muddat o'tgan bo'lsa) + o'tgan oydan 100 000
    expect(fin.json()).toMatchObject({ monthlyFee: 1_650_000, debt: DUE ? 950_000 : 100_000 });
    expect(fin.json().months).toHaveLength(2);
  });

  it("yo'q o'quvchi → 404; noto'g'ri id → 400", async () => {
    const missing = await dir().get("/api/students/00000000-0000-4000-8000-000000000000");
    expect(missing.statusCode).toBe(404);
    expect((await dir().get("/api/students/abc")).statusCode).toBe(400);
  });
});

describe("O'quvchi: qo'shish (faqat zavuch), tahrirlash, arxivlash", () => {
  const body = (over: Record<string, unknown> = {}) => ({
    firstName: "Madina",
    lastName: "Yusupova",
    gender: "qiz",
    birthDate: "2013-03-12",
    classId: f.c9.id,
    subjectIds: [f.eng.id, f.chem.id],
    parent: {
      fullName: "Nodira Yusupova",
      phone: "+998 93 555 44 33",
      email: "nodira@example.com",
    },
    ...over,
  });

  it("zavuch qo'shadi → «Tasdiq kutilmoqda»; ota-ona va uning hisobi yaratiladi; audit", async () => {
    const r = await as(app, "zavuch").post("/api/students", body());
    expect(r.statusCode).toBe(201);
    expect(r.json().status).toBe("kutilmoqda");
    const s = await prisma.student.findUniqueOrThrow({
      where: { id: r.json().id },
      include: { parents: { include: { parent: { include: { user: true } } } } },
    });
    expect(s).toMatchObject({
      firstName: "Madina",
      lastName: "Yusupova",
      fullName: "Madina Yusupova",
    });
    expect(s.parents[0].parent).toMatchObject({
      phone: "+998935554433",
      email: "nodira@example.com",
    });
    expect(s.parents[0].parent.user).toMatchObject({ role: "otaona", phone: "+998935554433" });
    const logs = await prisma.auditLog.findMany({ where: { entityId: s.id } });
    expect(logs.map((l) => l.action)).toEqual(["student.create"]);
    // Tasdiqlanmagan — umumiy ro'yxatda yo'q
    expect((await dir().get("/api/students?q=Madina")).json().total).toBe(0);
  });

  it("direktor va admin o'quvchi yarata olmaydi → 403", async () => {
    expect((await dir().post("/api/students", body())).statusCode).toBe(403);
    expect((await as(app, "admin").post("/api/students", body())).statusCode).toBe(403);
  });

  it("noto'g'ri maydonlar → 400 o'zbekcha xatolar bilan", async () => {
    const bad = await as(app, "zavuch").post("/api/students", {
      firstName: "A",
      gender: "x",
      parent: { phone: "12" },
    });
    expect(bad.statusCode).toBe(400);
    expect(bad.json().error.details).toMatchObject({
      firstName: "Ism kamida 2 ta harf",
      lastName: "Familiya kiriting",
      gender: "Jinsini tanlang",
      birthDate: expect.any(String),
      classId: "Sinfni tanlang",
      "parent.phone": "Telefon +998 XX XXX XX XX formatida bo'lishi kerak",
    });
  });

  it("aniq 2 ta fan: 1 ta yoki 3 ta → 400 (Zod); nofaol fan → 409", async () => {
    for (const subjectIds of [[f.eng.id], [f.eng.id, f.it_.id, f.chem.id], []]) {
      const r = await as(app, "zavuch").post("/api/students", body({ subjectIds }));
      expect(r.statusCode).toBe(400);
      expect(r.json().error.details.subjectIds).toBe("Aniq 2 ta fan tanlang");
    }
    const off = await as(app, "zavuch").post(
      "/api/students",
      body({ subjectIds: [f.eng.id, f.off.id] }),
    );
    expect(off.statusCode).toBe(409);
  });

  it("boshlang'ich sinf (1–4) faqat boshlang'ich fanlardan; boshqa sinf — asosiy fanlardan", async () => {
    const c3 = await prisma.schoolClass.create({ data: { grade: 3, letter: "A" } });
    const [m, t] = await Promise.all([
      prisma.subject.create({
        data: { name: "Matematika (boshlang'ich)", price: 750_000, group: "boshlangich" },
      }),
      prisma.subject.create({
        data: { name: "Tanqidiy fikrlash", price: 750_000, group: "boshlangich" },
      }),
    ]);
    const z = as(app, "zavuch");
    const wrong = await z.post("/api/students", body({ classId: c3.id }));
    expect(wrong.statusCode).toBe(400);
    expect(wrong.json().error.details.subjectIds).toMatch(/boshlang'ich/);
    expect(
      (await z.post("/api/students", body({ classId: c3.id, subjectIds: [m.id, t.id] })))
        .statusCode,
    ).toBe(201);
    const primaryInSenior = await z.post("/api/students", body({ subjectIds: [m.id, t.id] }));
    expect(primaryInSenior.statusCode).toBe(400);
    expect(primaryInSenior.json().error.details.subjectIds).toMatch(/faqat boshlang'ich/);
  });

  it("ota-ona telefoni xodimga tegishli → 409", async () => {
    await prisma.user.create({
      data: { fullName: "Ustoz", role: "oqituvchi", phone: "+998935554433" },
    });
    const r = await as(app, "zavuch").post("/api/students", body());
    expect(r.statusCode).toBe(409);
  });

  it("tahrirlash: sinf va fanlar almashadi; 3 ta fan → 400; bo'sh tana → 400", async () => {
    const r = await dir().patch(`/api/students/${f.kamron.id}`, {
      classId: f.c9.id,
      subjectIds: [f.chem.id, f.it_.id],
    });
    expect(r.statusCode).toBe(200);
    const d = (await dir().get(`/api/students/${f.kamron.id}`)).json();
    expect(d.className).toBe("9-A");
    expect(d.subjects.map((s: { name: string }) => s.name)).toEqual(["Kimyo", "IT"]);
    const tooMany = await as(app, "zavuch").patch(`/api/students/${f.kamron.id}`, {
      subjectIds: [f.chem.id, f.it_.id, f.eng.id],
    });
    expect(tooMany.statusCode).toBe(400);
    expect((await dir().patch(`/api/students/${f.kamron.id}`, {})).statusCode).toBe(400);
  });

  it("arxivlash ro'yxatdan chiqaradi, arxiv filtrida ko'rinadi; qayta arxivlash → 409; qaytarish", async () => {
    expect((await dir().post(`/api/students/${f.bobur.id}/archive`, {})).statusCode).toBe(200);
    expect((await dir().get("/api/students")).json().total).toBe(2);
    const arch = await dir().get("/api/students?archived=true");
    expect(arch.json().items[0]).toMatchObject({ id: f.bobur.id, archived: true });
    expect((await dir().post(`/api/students/${f.bobur.id}/archive`, {})).statusCode).toBe(409);
    expect((await dir().post(`/api/students/${f.bobur.id}/restore`, {})).statusCode).toBe(200);
    expect((await dir().get("/api/students")).json().total).toBe(3);
  });

  it("yotoqxona: xona jinsi va sig'imi tekshiriladi → 409", async () => {
    const room = await prisma.dormRoom.create({
      data: { number: "201", group: "qiz", floor: 2, capacity: 1 },
    });
    const boy = await dir().patch(`/api/students/${f.kamron.id}`, { dormRoomId: room.id });
    expect(boy.statusCode).toBe(409);
    expect(boy.json().error.message).toBe("201-xona qizlar uchun");
    expect(
      (await dir().patch(`/api/students/${f.aziza.id}`, { dormRoomId: room.id })).statusCode,
    ).toBe(200);
    const full = await as(app, "zavuch").post("/api/students", body({ dormRoomId: room.id }));
    expect(full.statusCode).toBe(409);
  });
});

describe("Fanlar: aniq 2 ta (forma, API va DB)", () => {
  it("PUT fanlar: 2 ta → 200; 1 yoki 3 ta → 400; takror fan → 400", async () => {
    const ok = await dir().put(`/api/students/${f.kamron.id}/subjects`, {
      subjectIds: [f.it_.id, f.chem.id],
    });
    expect(ok.statusCode).toBe(200);
    for (const subjectIds of [[f.it_.id], [f.it_.id, f.chem.id, f.eng.id], [f.it_.id, f.it_.id]]) {
      const r = await dir().put(`/api/students/${f.kamron.id}/subjects`, { subjectIds });
      expect(r.statusCode).toBe(400);
    }
    expect(
      (
        await as(app, "otaona").put(`/api/students/${f.kamron.id}/subjects`, {
          subjectIds: [f.it_.id, f.chem.id],
        })
      ).statusCode,
    ).toBe(403);
  });

  it("DB cheklovi: o'quvchida 1 ta yoki 3 ta fan qolsa tranzaksiya rad etiladi", async () => {
    await expect(
      prisma.studentSubject.deleteMany({ where: { studentId: f.aziza.id, subjectId: f.it_.id } }),
    ).rejects.toThrow(/student_subjects_exactly2/);
    await expect(
      prisma.studentSubject.create({
        data: { studentId: f.aziza.id, subjectId: f.chem.id, slot: 3 },
      }),
    ).rejects.toThrow();
    await expect(
      prisma.student.create({
        data: {
          firstName: "Bir",
          lastName: "Fanli",
          fullName: "Bir Fanli",
          gender: "qiz",
          subjects: { create: [{ subjectId: f.eng.id, slot: 1 }] },
        },
      }),
    ).rejects.toThrow(/student_subjects_exactly2/);
    expect(
      (await prisma.studentSubject.findMany({ where: { studentId: f.aziza.id } })).length,
    ).toBe(2);
  });
});

describe("Ota-onalar", () => {
  it("ro'yxat va qidiruv; qo'shish; telefon formati → 400; takror telefon → 409", async () => {
    const list = await dir().get("/api/parents?q=dilnoza");
    expect(list.json().items[0]).toMatchObject({
      fullName: "Dilnoza Karimova",
      children: [{ fullName: "Aziza Karimova" }, { fullName: "Kamron Karimov" }],
    });
    expect(
      (await dir().post("/api/parents", { fullName: "Akmal Karimov", phone: "+998 90 555 44 33" }))
        .statusCode,
    ).toBe(201);
    const bad = await dir().post("/api/parents", { fullName: "Akmal", phone: "12345" });
    expect(bad.statusCode).toBe(400);
    expect(bad.json().error.details.phone).toMatch(/\+998/);
    const dup = await dir().post("/api/parents", {
      fullName: "Boshqa Odam",
      phone: "+998 90 123 45 67",
    });
    expect(dup.statusCode).toBe(409);
  });

  it("bog'lash: 2-ota-ona → 201; 3-ota-ona → 409; takror → 409; ajratish", async () => {
    const p3 = await prisma.parent.create({
      data: { fullName: "Uchinchi", phone: "+998930000000" },
    });
    const link = await dir().post(`/api/students/${f.aziza.id}/parents`, {
      parentId: f.pB.id,
      relation: "ota",
    });
    expect(link.statusCode).toBe(201);
    const third = await dir().post(`/api/students/${f.aziza.id}/parents`, { parentId: p3.id });
    expect(third.statusCode).toBe(409);
    expect(third.json().error.message).toBe("Bitta o'quvchiga ko'pi bilan 2 ta ota-ona bog'lanadi");
    const dup = await dir().post(`/api/students/${f.kamron.id}/parents`, { parentId: f.pA.id });
    expect(dup.statusCode).toBe(409);
    expect((await dir().del(`/api/students/${f.aziza.id}/parents/${f.pB.id}`)).statusCode).toBe(
      204,
    );
    expect((await dir().del(`/api/students/${f.aziza.id}/parents/${f.pB.id}`)).statusCode).toBe(
      404,
    );
  });

  it("DB triggeri: to'g'ridan-to'g'ri 3-ota-ona yozuvi rad etiladi", async () => {
    const [p3, p4] = await Promise.all([
      prisma.parent.create({ data: { fullName: "Uch", phone: "+998930000001" } }),
      prisma.parent.create({ data: { fullName: "To'rt", phone: "+998930000002" } }),
    ]);
    await prisma.studentParent.create({ data: { studentId: f.aziza.id, parentId: p3.id } });
    await expect(
      prisma.studentParent.create({ data: { studentId: f.aziza.id, parentId: p4.id } }),
    ).rejects.toThrow(/student_parent_max2/);
  });

  it("Telegram kodi: 8 belgi, 24 soat; ro'yxatda kutilmoqda; ulangan → 409; admin va zavuch mumkin, o'qituvchi → 403", async () => {
    const r = await dir().post(`/api/parents/${f.pA.id}/telegram-code`, {});
    expect(r.statusCode).toBe(201);
    expect(r.json().code).toMatch(/^[A-HJ-NP-Z2-9]{8}$/);
    const hours = (Date.parse(r.json().expiresAt) - Date.now()) / 3_600_000;
    expect(hours).toBeGreaterThan(23.9);
    const list = await dir().get("/api/parents?q=dilnoza");
    expect(list.json().items[0].codePending).toBe(true);
    expect(JSON.stringify(list.json())).not.toContain(r.json().code);

    await prisma.parent.update({ where: { id: f.pB.id }, data: { telegramLinked: true } });
    expect((await dir().post(`/api/parents/${f.pB.id}/telegram-code`, {})).statusCode).toBe(409);
    expect(
      (await as(app, "admin").post(`/api/parents/${f.pA.id}/telegram-code`, {})).statusCode,
    ).toBe(201);
    expect(
      (await as(app, "zavuch").post(`/api/parents/${f.pA.id}/telegram-code`, {})).statusCode,
    ).toBe(201);
    expect(
      (await as(app, "oqituvchi").post(`/api/parents/${f.pA.id}/telegram-code`, {})).statusCode,
    ).toBe(403);
  });
});

describe("Direktor dashboard", () => {
  it("o'quvchilar, xodimlar, oylik tushum, qarzdorlik haqiqiy hisoblanadi", async () => {
    await prisma.teacher.create({ data: { fullName: "Ustoz", salary: 1 } });
    await prisma.staff.create({
      data: { fullName: "Xodim", position: "Oshpaz", department: "Oshxona", salary: 1 },
    });
    await dir().post(`/api/students/${f.aziza.id}/archive`, {});
    const r = await dir().get("/api/dashboard/summary");
    expect(r.statusCode).toBe(200);
    expect(r.json()).toEqual({
      month: MONTH,
      students: 2,
      staff: { teachers: 1, staff: 1, total: 2 },
      revenueMonth: 2_200_000,
      // Muddat o'tgan: Kamron 500 000 + Bobur 850 000 + 100 000 (arxivlangan Aziza hisoblanmaydi);
      // muddatgacha (1–5 sana) faqat o'tgan oy qarzi: Bobur 100 000
      debt: DUE ? { amount: 1_450_000, students: 2 } : { amount: 100_000, students: 1 },
      attendanceToday: expect.objectContaining({ percent: null, records: 0 }),
    });
  });

  it("zavuch va ota-ona → 403", async () => {
    expect((await as(app, "zavuch").get("/api/dashboard/summary")).statusCode).toBe(403);
    expect((await asUser(app, f.userA.id).get("/api/dashboard/summary")).statusCode).toBe(403);
  });
});
