import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { buildApp } from "../src/app";
import { prisma } from "../src/db";
import { mentorSlug, mentorSystemPrompt, type ChatTurn } from "../src/ai/llm";
import { maskPersonal } from "../src/modules/mentors/routes";
import { as, asUser, mkStudent, resetDb, type TestApp } from "./helpers";

let app: TestApp;
const calls: { system: string; messages: ChatTurn[] }[] = [];
let refuse = false;
beforeAll(async () => {
  app = await buildApp({
    logger: false,
    mentorLlm: async (system, messages) => {
      calls.push({ system, messages });
      return refuse
        ? { text: "", refused: true }
        : { text: `Javob ${calls.length}`, refused: false };
    },
  });
});
afterAll(async () => {
  await app.close();
  await prisma.$disconnect();
});

async function fixture() {
  await resetDb();
  calls.length = 0;
  refuse = false;
  const c = await prisma.schoolClass.create({ data: { grade: 7, letter: "A" } });
  const [math, eng, chem] = await Promise.all([
    prisma.subject.create({ data: { name: "Matematika", price: 1 } }),
    prisma.subject.create({ data: { name: "English", price: 1 } }),
    prisma.subject.create({ data: { name: "Kimyo", price: 1 } }),
  ]);
  const uS = await prisma.user.create({ data: { fullName: "Ali Valiyev", role: "oquvchi" } });
  const ali = await mkStudent(
    { fullName: "Ali Valiyev", gender: "ogil", userId: uS.id, classId: c.id },
    [math.id, eng.id],
  );
  const uT = await prisma.user.create({ data: { fullName: "Kimyo Ustoz", role: "oqituvchi" } });
  await prisma.teacher.create({
    data: { fullName: "Kimyo Ustoz", subjectId: chem.id, salary: 1, userId: uT.id },
  });
  return { math, eng, chem, uS, ali, uT };
}
let f: Awaited<ReturnType<typeof fixture>>;
beforeEach(async () => {
  f = await fixture();
});

describe("Mentor prompt", () => {
  it("umumiy qoidalar + fan fayli + o'quvchi konteksti", () => {
    expect(mentorSlug("Tanqidiy fikrlash")).toBe("tanqidiy-fikrlash");
    const p = mentorSystemPrompt({
      subject: "Matematika",
      grade: "7-sinf",
      firstName: "Ali",
      weakTopics: ["Kasrlar"],
    });
    expect(p).toContain('"Matematika" fani bo\'yicha AI mentori');
    expect(p).toContain("bosqichma-bosqich");
    expect(p).toContain("Zaif mavzular (test natijalaridan): Kasrlar");
    expect(p).toContain("o'qituvchi va direktor tomonidan ko'rilishi mumkin");
  });
  it("shaxsiy ma'lumot yashiriladi", () => {
    expect(maskPersonal("raqamim +998 90 123 45 67, a@b.uz")).toBe(
      "raqamim [raqam yashirildi], [email yashirildi]",
    );
  });
});

describe("Mentor suhbati", () => {
  it("faqat tanlangan 2 fan mentori ochiq; boshqasi → 403", async () => {
    const s = asUser(app, f.uS.id);
    const list = await s.get("/api/mentors");
    expect(list.json().items.map((x: { subject: string }) => x.subject)).toEqual([
      "Matematika",
      "English",
    ]);
    expect((await s.post(`/api/mentors/${f.chem.id}/messages`, { text: "Salom" })).statusCode).toBe(
      403,
    );
    expect((await as(app, "direktor").get("/api/mentors")).statusCode).toBe(403);
  });

  it("suhbat tarixi saqlanadi va keyingi so'rovga yuboriladi", async () => {
    const s = asUser(app, f.uS.id);
    const r1 = await s.post(`/api/mentors/${f.math.id}/messages`, { text: "Kasr nima?" });
    expect(r1.statusCode).toBe(200);
    expect(r1.json().items.map((m: { sender: string }) => m.sender)).toEqual(["student", "mentor"]);
    await s.post(`/api/mentors/${f.math.id}/messages`, { text: "Misol ber, telefonim 901234567" });
    expect(calls[1].messages.map((m) => m.role)).toEqual(["user", "assistant", "user"]);
    expect(calls[1].messages[2].content).toContain("[raqam yashirildi]");
    expect(calls[1].system).toContain("7-sinf");
    const h = await s.get(`/api/mentors/${f.math.id}/messages`);
    expect(h.json().items).toHaveLength(4);
  });

  it("rad etilsa — muloyim javob, mavzuga qaytaradi", async () => {
    refuse = true;
    const r = await asUser(app, f.uS.id).post(`/api/mentors/${f.math.id}/messages`, { text: "x" });
    expect(r.json().refused).toBe(true);
    expect(r.json().items[1].text).toContain("fanimizga qaytamiz");
  });

  it("kunlik limit → 429; bo'sh yoki juda uzun xabar → 400", async () => {
    await as(app, "direktor").put("/api/mentors/settings", { dailyLimit: 1 });
    const s = asUser(app, f.uS.id);
    expect((await s.post(`/api/mentors/${f.math.id}/messages`, { text: "1" })).statusCode).toBe(
      200,
    );
    expect((await s.post(`/api/mentors/${f.eng.id}/messages`, { text: "2" })).statusCode).toBe(429);
    expect((await s.post(`/api/mentors/${f.eng.id}/messages`, { text: " " })).statusCode).toBe(400);
    expect(
      (await s.post(`/api/mentors/${f.eng.id}/messages`, { text: "a".repeat(1501) })).statusCode,
    ).toBe(400);
  });

  it("shaffoflik: direktor ko'rishi jurnalga yoziladi; o'qituvchi faqat o'z fani; ota-ona → 403", async () => {
    await asUser(app, f.uS.id).post(`/api/mentors/${f.math.id}/messages`, { text: "Salom" });
    const d = await as(app, "direktor").get(`/api/mentors/conversations?studentId=${f.ali.id}`);
    expect(d.json().items).toEqual([
      expect.objectContaining({ subject: "Matematika", messages: 2 }),
    ]);
    expect(await prisma.auditLog.count({ where: { action: "ai.view" } })).toBe(1);
    const t = await asUser(app, f.uT.id).get("/api/mentors/conversations");
    expect(t.json().items).toEqual([]);
    expect((await as(app, "otaona").get("/api/mentors/conversations")).statusCode).toBe(403);
    const st = await as(app, "direktor").get("/api/mentors/stats");
    expect(st.json().items).toEqual([{ subject: "Matematika", today: 1, week: 1, students: 1 }]);
  });
});

describe("AI sozlamalari (env)", () => {
  it("model har vazifa uchun env'dan; berilmasa AI_MODEL_DEFAULT", async () => {
    const { aiModel } = await import("../src/ai/config");
    const keep = { ...process.env };
    process.env.AI_MODEL_DEFAULT = "model-default";
    process.env.AI_MODEL_MENTOR = "model-mentor";
    delete process.env.AI_MODEL_REPORT;
    expect(aiModel("mentor")).toBe("model-mentor");
    expect(aiModel("report")).toBe("model-default");
    process.env = keep;
  });

  it("oylik xarajat chegarasi tugasa — mentor 409 qaytaradi", async () => {
    await prisma.aiUsage.deleteMany();
    process.env.AI_MONTHLY_BUDGET_USD = "1";
    const { currentMonth } = await import("../src/lib/scope");
    await prisma.aiUsage.create({
      data: {
        month: currentMonth(),
        feature: "mentor",
        model: "x",
        inputTokens: 1,
        outputTokens: 1,
        costMicroUsd: 1_500_000,
      },
    });
    const r = await asUser(app, f.uS.id).post(`/api/mentors/${f.math.id}/messages`, {
      text: "Salom",
    });
    expect(r.statusCode).toBe(409);
    expect(r.json().error.message).toContain("chegarasi");
    const st = await as(app, "direktor").get("/api/mentors/stats");
    expect(st.json().spend).toEqual({ month: 1.5, budget: 1 });
    delete process.env.AI_MONTHLY_BUDGET_USD;
    await prisma.aiUsage.deleteMany();
  });
});
