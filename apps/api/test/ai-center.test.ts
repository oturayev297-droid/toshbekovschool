import type { StudentAnalysis } from "@toshbekov/shared";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { buildApp } from "../src/app";
import { prisma } from "../src/db";
import type { AnalysisInput } from "../src/ai/analysis";
import { as, asUser, mkStudent, resetDb, type TestApp } from "./helpers";

const SAMPLE: StudentAnalysis = {
  level: "orta",
  summary: "Matematikada barqaror, kasrlarda qiynaladi.",
  strengths: ["Tenglamalar"],
  weaknesses: ["Kasrlar"],
  behavior: "Davomat yaxshi.",
  iqEstimate: { value: 105, note: "Taxminiy ko'rsatkich" },
  goal: "3 oyda keyingi daraja (taxminiy)",
  mistakes: ["Maxrajni qo'shib yuboradi"],
  practice: [{ topic: "Kasrlar", task: "10 ta misol" }],
  weeklyPlan: [{ day: "Dushanba", task: "Kasrlar takrori" }],
  parentMessage: "Farzandingiz yaxshi harakat qilmoqda.",
};

let app: TestApp;
const inputs: AnalysisInput[] = [];
beforeAll(async () => {
  app = await buildApp({
    logger: false,
    analyzer: async (input) => {
      inputs.push(input);
      return SAMPLE;
    },
  });
});
afterAll(async () => {
  await app.close();
  await prisma.$disconnect();
});

async function fixture() {
  await resetDb();
  await prisma.aiReport.deleteMany();
  inputs.length = 0;
  const math = await prisma.subject.create({ data: { name: "Matematika", price: 1 } });
  const eng = await prisma.subject.create({ data: { name: "English", price: 1 } });
  const uS = await prisma.user.create({ data: { fullName: "Ali Valiyev", role: "oquvchi" } });
  const ali = await mkStudent({ fullName: "Ali Valiyev", gender: "ogil", userId: uS.id }, [
    math.id,
    eng.id,
  ]);
  const uP = await prisma.user.create({ data: { fullName: "Ota", role: "otaona" } });
  const p = await prisma.parent.create({
    data: { fullName: "Ota", phone: "+998901112233", userId: uP.id },
  });
  await prisma.studentParent.create({ data: { studentId: ali.id, parentId: p.id } });
  const test = await prisma.test.create({
    data: { subjectId: math.id, topic: "Kasrlar", title: "T", minutes: 5, published: true },
  });
  await prisma.testAttempt.create({
    data: {
      testId: test.id,
      studentId: ali.id,
      score: 40,
      correct: 2,
      total: 5,
      minutes: 3,
      submittedAt: new Date(),
    },
  });
  return { ali, uS, uP };
}
let f: Awaited<ReturnType<typeof fixture>>;
beforeEach(async () => {
  f = await fixture();
});

describe("AI Markaz", () => {
  it("direktor tahlil yaratadi: ma'lumot to'planadi (ismsiz familiya, aloqasiz), natija saqlanadi", async () => {
    const r = await as(app, "direktor").post(`/api/ai-center/students/${f.ali.id}/analyze`, {});
    expect(r.statusCode).toBe(200);
    expect(inputs[0]).toMatchObject({
      firstName: "Ali",
      subjects: ["Matematika", "English"],
      tests: [{ topic: "Kasrlar", score: 40 }],
    });
    expect(JSON.stringify(inputs[0])).not.toContain("+998");
    const o = await as(app, "zavuch").get("/api/ai-center/overview");
    expect(o.json().items[0]).toMatchObject({ fullName: "Ali Valiyev", level: "orta" });
    // 10 daqiqa ichida qayta → 409
    expect(
      (await as(app, "direktor").post(`/api/ai-center/students/${f.ali.id}/analyze`, {}))
        .statusCode,
    ).toBe(409);
  });

  it("ota-ona va o'quvchi: muloyim qism, xulq-atvor va IQ ko'rinmaydi; boshqa farzand → 404", async () => {
    await as(app, "direktor").post(`/api/ai-center/students/${f.ali.id}/analyze`, {});
    const p = await asUser(app, f.uP.id).get(`/api/ai-center/students/${f.ali.id}`);
    expect(p.json().audience).toBe("family");
    expect(p.json().analysis.parentMessage).toContain("yaxshi harakat");
    expect(p.json().analysis.behavior).toBeUndefined();
    expect(p.json().analysis.iqEstimate).toBeUndefined();
    const s = await asUser(app, f.uS.id).get(`/api/ai-center/students/${f.ali.id}`);
    expect(s.json().analysis.weeklyPlan).toHaveLength(1);
    const d = await as(app, "direktor").get(`/api/ai-center/students/${f.ali.id}`);
    expect(d.json().analysis.iqEstimate.value).toBe(105);
    const other = await mkStudent({ fullName: "Boshqa Bola", gender: "ogil" });
    expect((await asUser(app, f.uP.id).get(`/api/ai-center/students/${other.id}`)).statusCode).toBe(
      404,
    );
  });

  it("ruxsat: ota-ona va o'qituvchi tahlil yarata olmaydi; oshpaz ko'ra olmaydi", async () => {
    expect(
      (await asUser(app, f.uP.id).post(`/api/ai-center/students/${f.ali.id}/analyze`, {}))
        .statusCode,
    ).toBe(403);
    expect(
      (await as(app, "oqituvchi").post(`/api/ai-center/students/${f.ali.id}/analyze`, {}))
        .statusCode,
    ).toBe(403);
    expect((await as(app, "oshpaz").get("/api/ai-center/overview")).statusCode).toBe(403);
    expect(
      (await as(app, "direktor").get(`/api/ai-center/students/${f.ali.id}`)).json(),
    ).toBeNull();
  });

  it("IQ va xulq-atvor faqat direktor va psixologga; zavuch — IQ'siz (yaratganda ham); oshpaz 403", async () => {
    // Zavuch tahlil yaratadi — javobda ham IQ/xulq-atvor yo'q
    const z = await as(app, "zavuch").post(`/api/ai-center/students/${f.ali.id}/analyze`, {});
    expect(z.statusCode).toBe(200);
    expect(z.json().analysis.iqEstimate).toBeUndefined();
    expect(z.json().analysis.behavior).toBeUndefined();
    expect(z.json().analysis.summary).toBeTruthy();

    for (const role of ["direktor", "psixolog"] as const) {
      const r = await as(app, role).get(`/api/ai-center/students/${f.ali.id}`);
      expect(r.statusCode).toBe(200);
      expect(r.json().analysis.iqEstimate.value).toBe(105);
      expect(r.json().analysis.behavior).toBeTruthy();
    }
    const zr = await as(app, "zavuch").get(`/api/ai-center/students/${f.ali.id}`);
    expect(zr.statusCode).toBe(200);
    expect(zr.json().analysis.iqEstimate).toBeUndefined();
    expect(zr.json().analysis.behavior).toBeUndefined();
    expect(zr.json().analysis.weeklyPlan).toHaveLength(1);
    expect(JSON.stringify(zr.json())).not.toContain("iqEstimate");

    expect((await as(app, "oshpaz").get(`/api/ai-center/students/${f.ali.id}`)).statusCode).toBe(
      403,
    );
    expect((await as(app, "admin").get(`/api/ai-center/students/${f.ali.id}`)).statusCode).toBe(
      403,
    );
  });
});
