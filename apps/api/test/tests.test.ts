import { randomUUID } from "node:crypto";
import { deflateSync } from "node:zlib";
import { isCorrect } from "@toshbekov/shared";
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

async function fixture() {
  await resetDb();
  await prisma.notificationLog.deleteMany();
  const [math, eng, chem] = await Promise.all([
    prisma.subject.create({ data: { name: "Matematika", price: 1 } }),
    prisma.subject.create({ data: { name: "English", price: 1 } }),
    prisma.subject.create({ data: { name: "Kimyo", price: 1 } }),
  ]);
  const uT = await prisma.user.create({ data: { fullName: "Ustoz", role: "oqituvchi" } });
  await prisma.teacher.create({
    data: { fullName: "Ustoz", subjectId: math.id, salary: 1, userId: uT.id },
  });
  const uS = await prisma.user.create({ data: { fullName: "Ali Valiyev", role: "oquvchi" } });
  const ali = await mkStudent({ fullName: "Ali Valiyev", gender: "ogil", userId: uS.id }, [
    math.id,
    eng.id,
  ]);
  const uS2 = await prisma.user.create({ data: { fullName: "Kimyochi", role: "oquvchi" } });
  await mkStudent({ fullName: "Kimyo Bola", gender: "ogil", userId: uS2.id }, [chem.id, eng.id]);
  const uP = await prisma.user.create({ data: { fullName: "Ota", role: "otaona" } });
  const parent = await prisma.parent.create({
    data: { fullName: "Ota", phone: "+998901112233", userId: uP.id, telegramChatId: "1001" },
  });
  await prisma.studentParent.create({ data: { studentId: ali.id, parentId: parent.id } });
  return { math, eng, chem, uT, uS, uS2, uP, ali };
}

const body = (subjectId: string) => ({
  subjectId,
  topic: "Kasrlar",
  title: "Kasrlar 1-test",
  minutes: 10,
  questions: [
    { text: "1/2 + 1/2 = ?", type: "single", options: ["1", "2", "1/4"], answer: ["0"] },
    { text: "Juft sonlar?", type: "multi", options: ["2", "3", "4"], answer: ["0", "2"] },
    { text: "Yarim — kasr ko'rinishida?", type: "short", answer: ["1/2", "0.5"] },
  ],
});

let f: Awaited<ReturnType<typeof fixture>>;
beforeEach(async () => {
  f = await fixture();
});

describe("Baholash", () => {
  it("single/multi — to'plam teng; short — harf/bo'shliq farqsiz", () => {
    expect(isCorrect("single", ["0"], ["0"])).toBe(true);
    expect(isCorrect("multi", ["0", "2"], ["2", "0"])).toBe(true);
    expect(isCorrect("multi", ["0", "2"], ["0"])).toBe(false);
    expect(isCorrect("short", ["Toshkent"], ["  toshkent "])).toBe(true);
    expect(isCorrect("short", ["1/2"], [])).toBe(false);
  });
});

describe("Test tuzish", () => {
  it("o'qituvchi faqat o'z fani bo'yicha tuzadi; validatsiya xatolari → 400", async () => {
    const t = asUser(app, f.uT.id);
    expect((await t.post("/api/tests", body(f.math.id))).statusCode).toBe(201);
    expect((await t.post("/api/tests", body(f.eng.id))).statusCode).toBe(403);
    const bad = body(f.math.id);
    bad.questions[0] = { text: "?", type: "single", options: ["1"], answer: ["3"] };
    expect((await t.post("/api/tests", bad)).statusCode).toBe(400);
    expect((await t.post("/api/tests", { ...body(f.math.id), questions: [] })).statusCode).toBe(
      400,
    );
    expect((await as(app, "otaona").post("/api/tests", body(f.math.id))).statusCode).toBe(403);
  });

  it("nashr qilinmagan test o'quvchiga ko'rinmaydi; nashrdan keyin — faqat o'z fanlari", async () => {
    const id = (await as(app, "zavuch").post("/api/tests", body(f.math.id))).json().id;
    const s = asUser(app, f.uS.id);
    expect((await s.get("/api/tests")).json().items).toEqual([]);
    await as(app, "zavuch").post(`/api/tests/${id}/publish`, {});
    expect((await s.get("/api/tests")).json().items).toHaveLength(1);
    // Kimyo o'quvchisi matematikani ko'rmaydi
    expect((await asUser(app, f.uS2.id).get("/api/tests")).json().items).toEqual([]);
    expect((await asUser(app, f.uS2.id).get(`/api/tests/${id}`)).statusCode).toBe(404);
    // O'quvchi to'g'ri javoblarni ko'rmaydi
    const d = await s.get(`/api/tests/${id}`);
    expect(d.json().questions[0].answer).toBeUndefined();
  });

  it("savolsiz (bo'sh) nashr qilingan test o'quvchiga ko'rinmaydi va boshlanmaydi", async () => {
    const empty = await prisma.test.create({
      data: {
        subjectId: f.math.id,
        topic: "Bo'sh",
        title: "Savolsiz",
        minutes: 5,
        published: true,
      },
    });
    const s = asUser(app, f.uS.id);
    expect((await s.get("/api/tests")).json().items).toEqual([]);
    expect((await s.post(`/api/tests/${empty.id}/start`, {})).statusCode).toBe(404);
    // Xodim ro'yxatida qoladi (tahrirlab savol qo'shish uchun)
    expect((await as(app, "zavuch").get("/api/tests")).json().items).toHaveLength(1);
  });
});

describe("Topshirish va natijalar", () => {
  async function published() {
    const id = (await as(app, "direktor").post("/api/tests", body(f.math.id))).json().id;
    await as(app, "direktor").post(`/api/tests/${id}/publish`, {});
    return id as string;
  }

  it("boshlash → topshirish → avtomatik ball, ota-onaga xabar, qayta topshirish → 409", async () => {
    const id = await published();
    const s = asUser(app, f.uS.id);
    const start = await s.post(`/api/tests/${id}/start`, {});
    expect(start.statusCode).toBe(200);
    const qs = start.json().test.questions as { id: string }[];
    const r = await s.post(`/api/tests/${id}/submit`, {
      answers: { [qs[0].id]: ["0"], [qs[1].id]: ["0"], [qs[2].id]: [" 0.5 "] },
    });
    expect(r.statusCode).toBe(200);
    expect(r.json()).toMatchObject({ correct: 2, total: 3, score: 67 });
    expect(r.json().review[1]).toMatchObject({ correct: false, answer: ["0", "2"] });
    const msg = await prisma.notificationLog.findFirstOrThrow({ where: { kind: "test" } });
    expect((msg.payload as { text: string }).text).toContain("67% (2/3)");
    expect((await s.post(`/api/tests/${id}/submit`, { answers: {} })).statusCode).toBe(409);
    expect((await s.post(`/api/tests/${id}/start`, {})).statusCode).toBe(409);
    // Topshirilgan test o'zgartirilmaydi va o'chirilmaydi
    expect((await as(app, "direktor").put(`/api/tests/${id}`, body(f.math.id))).statusCode).toBe(
      409,
    );
    expect((await as(app, "direktor").del(`/api/tests/${id}`)).statusCode).toBe(409);
  });

  it("natija: xodim ro'yxati, o'quvchi profili, ota-ona (faqat o'z farzandi), mavzu statistikasi", async () => {
    const id = await published();
    const s = asUser(app, f.uS.id);
    const qs = (await s.post(`/api/tests/${id}/start`, {})).json().test.questions as {
      id: string;
    }[];
    await s.post(`/api/tests/${id}/submit`, { answers: { [qs[0].id]: ["0"] } });
    const res = await asUser(app, f.uT.id).get(`/api/tests/${id}/results`);
    expect(res.json().items).toEqual([
      expect.objectContaining({ studentName: "Ali Valiyev", score: 33 }),
    ]);
    const parent = await asUser(app, f.uP.id).get(`/api/students/${f.ali.id}/tests`);
    expect(parent.json()).toMatchObject({ average: 33, attempts: [{ title: "Kasrlar 1-test" }] });
    const stats = await as(app, "direktor").get("/api/tests/stats");
    expect(stats.json().items).toEqual([
      { subject: "Matematika", topic: "Kasrlar", tests: 1, attempts: 1, average: 33 },
    ]);
    expect((await s.get("/api/tests/stats")).statusCode).toBe(403);
  });

  it("boshlanmagan testni topshirib bo'lmaydi; xodim test topshira olmaydi", async () => {
    const id = await published();
    expect(
      (await asUser(app, f.uS.id).post(`/api/tests/${id}/submit`, { answers: {} })).statusCode,
    ).toBe(400);
    expect((await as(app, "direktor").post(`/api/tests/${id}/start`, {})).statusCode).toBe(403);
  });
});

// --- Formula va chizmalar (test-1-formula-chizma) ---

/** Kichik haqiqiy PNG (w×h, oq) — zlib bilan */
function png(w: number, h: number): Buffer {
  const crcTable = Array.from({ length: 256 }, (_, n) => {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    return c >>> 0;
  });
  const crc = (b: Buffer) => {
    let c = 0xffffffff;
    for (const x of b) c = crcTable[(c ^ x) & 0xff]! ^ (c >>> 8);
    return (c ^ 0xffffffff) >>> 0;
  };
  const chunk = (type: string, data: Buffer) => {
    const len = Buffer.alloc(4);
    len.writeUInt32BE(data.length);
    const td = Buffer.concat([Buffer.from(type, "ascii"), data]);
    const c = Buffer.alloc(4);
    c.writeUInt32BE(crc(td));
    return Buffer.concat([len, td, c]);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0);
  ihdr.writeUInt32BE(h, 4);
  ihdr[8] = 8;
  ihdr[9] = 0; // kulrang
  const raw = Buffer.alloc((w + 1) * h, 0xff);
  for (let y = 0; y < h; y++) raw[y * (w + 1)] = 0;
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk("IHDR", ihdr),
    chunk("IDAT", deflateSync(raw)),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}

describe("Savol chizmalari va tushuntirish", () => {
  it("yuklash: faqat xodim; tur baytlardan tekshiriladi; o'lcham va token qaytadi; dublikat bitta", async () => {
    const data = png(40, 30).toString("base64");
    const up = await asUser(app, f.uT.id).post("/api/tests/images", { mime: "image/png", data });
    expect(up.statusCode).toBe(201);
    const info = up.json();
    expect(info).toMatchObject({ width: 40, height: 30 });
    expect(info.token).toBe(`![Chizma](img:${info.id}#40x30)`);
    const again = await as(app, "zavuch").post("/api/tests/images", { mime: "image/png", data });
    expect(again.json().id).toBe(info.id);
    expect(await prisma.testImage.count()).toBe(1);

    expect(
      (await asUser(app, f.uS.id).post("/api/tests/images", { mime: "image/png", data }))
        .statusCode,
    ).toBe(403);
    expect(
      (await as(app, "otaona").post("/api/tests/images", { mime: "image/png", data })).statusCode,
    ).toBe(403);
    // Soxta tur: PNG deb e'lon qilingan HTML/SVG
    const fake = Buffer.from("<svg onload=alert(1)></svg>").toString("base64");
    const bad = await as(app, "direktor").post("/api/tests/images", {
      mime: "image/png",
      data: fake,
    });
    expect(bad.statusCode).toBe(400);
    expect(bad.json().error.details.image).toBeTruthy();
    // E'lon qilingan tur baytlarga mos emas
    expect(
      (await as(app, "direktor").post("/api/tests/images", { mime: "image/jpeg", data }))
        .statusCode,
    ).toBe(400);
    // SVG turi umuman qabul qilinmaydi
    expect(
      (await as(app, "direktor").post("/api/tests/images", { mime: "image/svg+xml", data: fake }))
        .statusCode,
    ).toBe(400);
    // 2 MB dan katta
    const big = Buffer.concat([png(10, 10), Buffer.alloc(2 * 1024 * 1024)]).toString("base64");
    expect(
      (await as(app, "direktor").post("/api/tests/images", { mime: "image/png", data: big }))
        .statusCode,
    ).toBe(400);
  });

  it("berish: to'g'ri tur, nosniff, CSP; productionda kirmaganga 401", async () => {
    const up = await as(app, "direktor").post("/api/tests/images", {
      mime: "image/png",
      data: png(8, 8).toString("base64"),
    });
    const id = up.json().id as string;
    const r = await asUser(app, f.uS.id).get(`/api/tests/images/${id}`);
    expect(r.statusCode).toBe(200);
    expect(r.headers["content-type"]).toBe("image/png");
    expect(r.headers["x-content-type-options"]).toBe("nosniff");
    expect(r.headers["content-security-policy"]).toBe("default-src 'none'");
    expect(r.rawPayload.subarray(1, 4).toString()).toBe("PNG");
    expect((await as(app, "direktor").get(`/api/tests/images/${randomUUID()}`)).statusCode).toBe(
      404,
    );

    const prod = await buildApp({ logger: false, devRoleSwitch: false });
    try {
      const anon = await prod.inject({ method: "GET", url: `/api/tests/images/${id}` });
      expect(anon.statusCode).toBe(401);
    } finally {
      await prod.close();
    }
  });

  it("formula va chizmali savol: saqlanadi; tushuntirish topshirishdan keyin ko'rinadi; begona chizma — 400", async () => {
    const up = await as(app, "direktor").post("/api/tests/images", {
      mime: "image/png",
      data: png(20, 20).toString("base64"),
    });
    const token = up.json().token as string;
    const b = {
      ...body(f.math.id),
      questions: [
        {
          text: `Hisoblang: $\\int_0^1 x^2\\,dx$\n${token}`,
          type: "single",
          options: ["$\\frac{1}{3}$", "$\\frac{1}{2}$", "$1$", "$\\sqrt{2}$"],
          answer: ["0"],
          explanation: "$\\frac{x^3}{3}\\Big|_0^1 = \\frac{1}{3}$",
        },
      ],
    };
    const t = asUser(app, f.uT.id);
    const created = await t.post("/api/tests", b);
    expect(created.statusCode).toBe(201);
    const id = created.json().id as string;
    const staff = (await t.get(`/api/tests/${id}`)).json();
    expect(staff.questions[0].explanation).toContain("frac");
    expect(staff.questions[0].text).toContain(token);

    await t.post(`/api/tests/${id}/publish`, {});
    const s = asUser(app, f.uS.id);
    const session = (await s.post(`/api/tests/${id}/start`, {})).json();
    expect(session.test.questions[0].explanation).toBeUndefined();
    expect(session.test.questions[0].answer).toBeUndefined();
    const qid = session.test.questions[0].id as string;
    const res = (await s.post(`/api/tests/${id}/submit`, { answers: { [qid]: ["0"] } })).json();
    expect(res.score).toBe(100);
    expect(res.review[0].explanation).toContain("frac");

    const foreign = {
      ...b,
      questions: [{ ...b.questions[0]!, text: `Rasm: ![x](img:${randomUUID()}#10x10)` }],
    };
    const r = await t.post("/api/tests", foreign);
    expect(r.statusCode).toBe(400);
    expect(r.json().error.details.questions).toContain("Chizma");
  });
});

describe("Boshlash poygasi", () => {
  it("bir vaqtda 5 ta «boshlash» — bitta urinish", async () => {
    const t = asUser(app, f.uT.id);
    const id = (await t.post("/api/tests", body(f.math.id))).json().id as string;
    await t.post(`/api/tests/${id}/publish`, {});
    const s = asUser(app, f.uS.id);
    const rs = await Promise.all(
      Array.from({ length: 5 }, () => s.post(`/api/tests/${id}/start`, {})),
    );
    expect(rs.every((r) => r.statusCode === 200)).toBe(true);
    expect(new Set(rs.map((r) => r.json().attemptId)).size).toBe(1);
    expect(await prisma.testAttempt.count({ where: { testId: id } })).toBe(1);
  });
});
