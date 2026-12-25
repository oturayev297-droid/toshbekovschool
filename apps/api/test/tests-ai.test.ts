import { PDFDocument } from "pdf-lib";
import {
  AI_DIAGRAMS_PER_JOB,
  type AiDiagramsOutput,
  type AiFigureBox,
  type AiQuestionOutput,
  AiQuestionOutputSchema,
  type AiTopicsOutput,
  type AiVerifyOutput,
  imageIds,
} from "@toshbekov/shared";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { buildApp } from "../src/app";
import { GeminiError } from "../src/ai/gemini";
import {
  type AiCall,
  cleanAiText,
  ensureMath,
  fixBareLatex,
  type PdfTestAi,
  repairJsonEscapes,
  salvageArray,
} from "../src/ai/test-pdf";
import { prisma } from "../src/db";
import { MSG, setAiJobRetryDelay } from "../src/modules/tests/ai-jobs";
import { resetGenericLimits } from "../src/lib/rate-limit";
import { as, asUser, resetDb, type TestApp } from "./helpers";

/**
 * PDF → AI test: AI soxta (mock) — haqiqiy Gemini chaqirilmaydi.
 * Soxta AI xatti-harakatini har testda `fake` orqali boshqaramiz.
 */
type Fake = {
  calls: {
    topics: number;
    questions: number;
    verify: number;
    upload: number;
    deleted: string[];
    diagrams: { n: number; notes: (string | null)[] }[];
    locate: number;
  };
  topics: () => Promise<AiCall<AiTopicsOutput>>;
  questions: (topic: string, count: number) => Promise<AiCall<AiQuestionOutput[]>>;
  verify: (marked: number[][]) => Promise<AiCall<AiVerifyOutput>>;
  diagrams: (n: number, attempt: number) => Promise<AiCall<AiDiagramsOutput>>;
  locate: () => Promise<AiCall<AiFigureBox>>;
};

/** To'g'ri chizma tavsifi: to'g'ri burchakli uchburchak (yorliqlar uzunliklarga mos) */
const TRIANGLE = {
  kind: "plane",
  alt: "Uchburchak",
  plane: {
    points: [
      { name: "C", x: 0, y: 0 },
      { name: "A", x: 0, y: 3 },
      { name: "B", x: 4, y: 0 },
    ],
    polygons: [{ points: ["A", "B", "C"] }],
    segments: [
      { from: "C", to: "A", label: "3" },
      { from: "C", to: "B", label: "4" },
    ],
    angles: [{ at: "C", from: "A", to: "B", right: true }],
  },
};

let n = 0;
const q = (topic: string, i: number, extra: Partial<AiQuestionOutput> = {}): AiQuestionOutput => ({
  text: `${topic}: savol ${i} — $x^2=${i}$ ni toping`,
  type: "single",
  options: [`${i}`, `${i + 1}`, `${i + 2}`, `${i + 3}`],
  answer: [i % 4],
  explanation: `Chunki $${i}$`,
  needsDiagram: false,
  diagramNote: "",
  difficulty: "orta",
  sourcePage: null,
  label: "",
  groupId: "",
  ...extra,
});

function defaults(): Fake {
  return {
    calls: { topics: 0, questions: 0, verify: 0, upload: 0, deleted: [], diagrams: [], locate: 0 },
    topics: async () => ({
      data: {
        suitable: true,
        topics: [
          { name: "Kvadrat tenglamalar", summary: "Diskriminant", pages: "1–3" },
          { name: "Logarifm <script>alert(1)</script>", summary: "", pages: "4" },
          { name: "Kvadrat tenglamalar", summary: "takror", pages: "" },
        ],
      },
      costMicroUsd: 1000,
    }),
    questions: async (topic, count) => ({
      data: Array.from({ length: count }, () => q(topic, ++n)),
      costMicroUsd: 2000,
    }),
    // Ko'r tekshiruv: har 3-savolda tekshiruvchi boshqa javob topadi
    verify: async (marked) => ({
      data: {
        results: marked.map((m, index) => ({
          index,
          confident: true,
          answer: index % 3 === 2 ? [((m[0] ?? 0) + 1) % 4] : m,
          note: index % 3 === 2 ? "Boshqa variant to'g'ri" : "",
        })),
      },
      costMicroUsd: 500,
    }),
    diagrams: async (count) => ({
      data: {
        diagrams: Array.from({ length: count }, (_, index) => ({
          index,
          canDraw: true,
          spec: TRIANGLE,
        })),
      },
      costMicroUsd: 300,
    }),
    locate: async () => ({ data: { found: false }, costMicroUsd: 100 }),
  };
}

let fake: Fake = defaults();
const ai: PdfTestAi = {
  uploadPdf: async () => {
    fake.calls.upload++;
    return {
      name: `files/f${fake.calls.upload}`,
      uri: "https://example.invalid/f",
      expiresAt: new Date(Date.now() + 47 * 3600_000),
    };
  },
  deletePdf: async (name) => {
    fake.calls.deleted.push(name);
  },
  topics: async () => {
    fake.calls.topics++;
    return fake.topics();
  },
  questions: async (_f, p) => {
    fake.calls.questions++;
    return fake.questions(p.topic, p.count);
  },
  verify: async (p) => {
    fake.calls.verify++;
    return fake.verify(p.questions.map((x) => x.marked));
  },
  diagrams: async (p) => {
    fake.calls.diagrams.push({ n: p.items.length, notes: p.items.map((x) => x.note) });
    return fake.diagrams(p.items.length, fake.calls.diagrams.length);
  },
  locateFigure: async () => {
    fake.calls.locate++;
    return fake.locate();
  },
};

let configured = true;
let app: TestApp;
beforeAll(async () => {
  setAiJobRetryDelay(0);
  app = await buildApp({ logger: false, pdfTestAi: ai, aiConfigured: () => configured });
});
afterAll(async () => {
  await app.close();
  await prisma.$disconnect();
});

async function pdf(pages = 3) {
  const doc = await PDFDocument.create();
  for (let i = 0; i < pages; i++) doc.addPage([200, 200]).drawText(`Sahifa ${i + 1}`);
  return Buffer.from(await doc.save());
}

async function fixture() {
  await resetDb();
  resetGenericLimits();
  const [math, eng] = await Promise.all([
    prisma.subject.create({ data: { name: "Matematika", price: 1 } }),
    prisma.subject.create({ data: { name: "English", price: 1 } }),
  ]);
  const uT = await prisma.user.create({ data: { fullName: "Ustoz", role: "oqituvchi" } });
  await prisma.teacher.create({
    data: { fullName: "Ustoz", subjectId: math.id, salary: 1, userId: uT.id },
  });
  const uT2 = await prisma.user.create({ data: { fullName: "Ustoz 2", role: "oqituvchi" } });
  await prisma.teacher.create({
    data: { fullName: "Ustoz 2", subjectId: math.id, salary: 1, userId: uT2.id },
  });
  const uD = await prisma.user.create({ data: { fullName: "Direktor", role: "direktor" } });
  return { math, eng, uT, uT2, uD };
}

let f: Awaited<ReturnType<typeof fixture>>;
beforeEach(async () => {
  fake = defaults();
  configured = true;
  delete process.env.AI_PDF_DAILY_LIMIT;
  delete process.env.AI_PDF_JOB_MAX_USD;
  f = await fixture();
});

type Client = ReturnType<typeof as>;

async function ticket(c: Client, subjectId: string, file: Buffer, name = "darslik.pdf") {
  return c.post("/api/tests/ai/upload-ticket", { subjectId, fileName: name, size: file.length });
}

const upload = (t: string | undefined, file: Buffer, type = "application/pdf") =>
  app.inject({
    method: "POST",
    url: "/api/tests/ai/upload",
    headers: { "content-type": type, ...(t ? { "x-upload-ticket": t } : {}) },
    payload: file,
  });

/** PDF yuklab, mavzular tayyor bo'lguncha kutish */
async function uploaded(c: Client, subjectId: string) {
  const file = await pdf();
  const tk = await ticket(c, subjectId, file);
  expect(tk.statusCode).toBe(200);
  const up = await upload(tk.json().ticket, file);
  expect(up.statusCode).toBe(201);
  await app.aiTestRunner.drain();
  return up.json().id as string;
}

describe("RBAC", () => {
  it("faqat ustoz/zavuch/direktor; boshqalar 403, kirmagan 401", async () => {
    for (const role of [
      "oquvchi",
      "otaona",
      "psixolog",
      "tarbiyachi",
      "oshpaz",
      "admin",
    ] as const) {
      expect((await as(app, role).get("/api/tests/ai/usage")).statusCode, role).toBe(403);
      expect((await as(app, role).get("/api/tests/ai/jobs")).statusCode, role).toBe(403);
      expect(
        (
          await as(app, role).post("/api/tests/ai/upload-ticket", {
            subjectId: f.math.id,
            fileName: "a.pdf",
            size: 10,
          })
        ).statusCode,
        role,
      ).toBe(403);
    }
    expect((await as(app, null).get("/api/tests/ai/usage")).statusCode).toBe(401);
    for (const role of ["direktor", "zavuch"] as const)
      expect((await as(app, role).get("/api/tests/ai/usage")).statusCode).toBe(200);
    expect((await asUser(app, f.uT.id).get("/api/tests/ai/usage")).statusCode).toBe(200);
  });

  it("ustoz faqat o'z fani bo'yicha; boshqa ustozning ishini ko'rmaydi", async () => {
    const file = await pdf();
    expect((await ticket(asUser(app, f.uT.id), f.eng.id, file)).statusCode).toBe(403);
    const id = await uploaded(asUser(app, f.uT.id), f.math.id);
    expect((await asUser(app, f.uT2.id).get(`/api/tests/ai/jobs/${id}`)).statusCode).toBe(404);
    expect((await asUser(app, f.uT2.id).get("/api/tests/ai/jobs")).json().items).toHaveLength(0);
    expect((await as(app, "direktor").get(`/api/tests/ai/jobs/${id}`)).statusCode).toBe(200);
  });
});

describe("PDF yuklash", () => {
  it("chiptasiz/soxta chipta 401; turi, sarlavha, hajm va sahifa tekshiriladi; chipta bir martalik", async () => {
    const d = as(app, "direktor");
    const file = await pdf();
    expect((await upload(undefined, file)).statusCode).toBe(401);
    const t = (await ticket(d, f.math.id, file)).json().ticket as string;
    expect((await upload(`${t.slice(0, -2)}xx`, file)).statusCode).toBe(401);
    // MIME mos emas
    expect([400, 415]).toContain((await upload(t, file, "application/octet-stream")).statusCode);
    // PDF emas (sarlavha yo'q), MIME esa PDF
    const notPdf = Buffer.from("<html><script>alert(1)</script></html>".padEnd(file.length, " "));
    const r1 = await upload((await ticket(d, f.math.id, notPdf)).json().ticket, notPdf);
    expect(r1.statusCode).toBe(400);
    expect(r1.json().error.details.file).toMatch(/PDF fayl emas/);
    // Hajm chiptadagidan farq qiladi
    const r2 = await upload(
      (await ticket(d, f.math.id, file)).json().ticket,
      Buffer.concat([file, Buffer.from(" ")]),
    );
    expect(r2.statusCode).toBe(400);
    // Katta fayl (6 MB) ham API ga yetib boradi (standart 1 MB chegarasi emas, 413 emas)
    const large = Buffer.alloc(6 * 1024 * 1024, 32);
    const r6 = await upload((await ticket(d, f.math.id, large)).json().ticket, large);
    expect(r6.statusCode).toBe(400);
    expect(r6.json().error.details.file).toMatch(/PDF fayl emas/);
    // 100 sahifadan ko'p
    const big = await pdf(101);
    const r3 = await upload((await ticket(d, f.math.id, big)).json().ticket, big);
    expect(r3.statusCode).toBe(400);
    expect(r3.json().error.details.file).toMatch(/100 sahifadan/);
    // Bir martalik
    const ok = (await ticket(d, f.math.id, file)).json().ticket;
    expect((await upload(ok, file)).statusCode).toBe(201);
    expect((await upload(ok, file)).statusCode).toBe(409);
    // 20 MB dan katta — chipta berilmaydi
    expect(
      (
        await d.post("/api/tests/ai/upload-ticket", {
          subjectId: f.math.id,
          fileName: "a.pdf",
          size: 21 * 1024 * 1024,
        })
      ).statusCode,
    ).toBe(400);
  });

  it("kunlik chegara (AI_PDF_DAILY_LIMIT) va AI sozlanmagan holat", async () => {
    process.env.AI_PDF_DAILY_LIMIT = "1";
    const d = as(app, "direktor");
    await uploaded(d, f.math.id);
    const r = await ticket(d, f.math.id, await pdf());
    expect(r.statusCode).toBe(429);
    expect(r.json().error.message).toMatch(/kuniga 1 ta/);
    process.env.AI_PDF_DAILY_LIMIT = "5";
    configured = false;
    expect((await ticket(d, f.math.id, await pdf())).statusCode).toBe(409);
  });
});

describe("To'liq oqim", () => {
  it("mavzular → tanlash → bo'laklab yaratish + tekshiruv → tahrir/o'chirish/qayta yaratish → testga qo'shish", async () => {
    const d = as(app, "direktor");
    const id = await uploaded(d, f.math.id);
    let job = (await d.get(`/api/tests/ai/jobs/${id}`)).json();
    expect(job.status).toBe("topics_ready");
    // Takror olib tashlandi, HTML tozalandi
    expect(job.topics.map((t: { name: string }) => t.name)).toEqual([
      "Kvadrat tenglamalar",
      "Logarifm alert(1)",
    ]);

    // Noto'g'ri tanlov
    expect(
      (await d.post(`/api/tests/ai/jobs/${id}/generate`, { topics: ["Begona"], count: 20 }))
        .statusCode,
    ).toBe(400);
    expect(
      (
        await d.post(`/api/tests/ai/jobs/${id}/generate`, {
          topics: ["Kvadrat tenglamalar"],
          count: 101,
        })
      ).statusCode,
    ).toBe(400);

    const topics = job.topics.map((t: { name: string }) => t.name);
    const g = await d.post(`/api/tests/ai/jobs/${id}/generate`, { topics, count: 45 });
    expect(g.statusCode).toBe(200);
    await app.aiTestRunner.drain();
    job = (await d.get(`/api/tests/ai/jobs/${id}`)).json();
    expect(job.status).toBe("review");
    expect(job.drafts).toHaveLength(45);
    // Teng taqsimlash: 23 + 22; bo'laklar 6 dan oshmaydi → 4 + 4 = 8 yaratish chaqiruvi
    const by = (t: string) => job.drafts.filter((x: { topic: string }) => x.topic === t).length;
    expect([by(topics[0]), by(topics[1])]).toEqual([23, 22]);
    expect(fake.calls.questions).toBe(8);
    expect(fake.calls.verify).toBe(8);
    // Ikkinchi AI o'tishi: ishonchsizlar belgilandi
    const unsure = job.drafts.filter((x: { unsure: boolean }) => x.unsure);
    expect(unsure.length).toBeGreaterThan(0);
    expect(unsure[0].verifyNote).toMatch(/^Tekshiruvchi taklifi: [A-D]\. /);
    expect(job.costUsd).toBeGreaterThan(0);

    // Tahrirlash (validatsiya bilan)
    const first = job.drafts[0];
    expect(
      (
        await d.patch(`/api/tests/ai/drafts/${first.id}`, {
          ...first,
          options: ["1"],
          answer: ["0"],
        })
      ).statusCode,
    ).toBe(400);
    const ed = await d.patch(`/api/tests/ai/drafts/${first.id}`, {
      text: "Tahrirlangan: $\\sqrt{16}$ = ?",
      type: "single",
      options: ["2", "4", "8", "16"],
      answer: ["1"],
      explanation: "$4^2=16$",
    });
    expect(ed.statusCode).toBe(200);
    expect(ed.json()).toMatchObject({ edited: true, unsure: false });

    // O'chirish
    expect((await d.del(`/api/tests/ai/drafts/${job.drafts[1].id}`)).statusCode).toBe(204);

    // Qayta yaratish (fon ishi)
    const before = job.drafts[2].text;
    const rg = await d.post(`/api/tests/ai/drafts/${job.drafts[2].id}/regenerate`, {});
    expect(rg.json().regenerating).toBe(true);
    await app.aiTestRunner.drain();
    job = (await d.get(`/api/tests/ai/jobs/${id}`)).json();
    expect(job.drafts).toHaveLength(44);
    const regen = job.drafts.find((x: { id: string }) => x.id === rg.json().id);
    expect(regen.regenerating).toBe(false);
    expect(regen.text).not.toBe(before);

    // Testga qo'shish (yangi test, qoralama — nashr qilinmagan)
    const add = await d.post(`/api/tests/ai/jobs/${id}/add`, {
      kind: "new",
      title: "AI test",
      topic: "Algebra",
      minutes: 40,
    });
    expect(add.statusCode).toBe(200);
    const test = await prisma.test.findUniqueOrThrow({
      where: { id: add.json().testId },
      include: { questions: { orderBy: { order: "asc" } } },
    });
    expect(test.published).toBe(false);
    expect(test.questions).toHaveLength(44);
    expect(test.questions[0]!.text).toBe("Tahrirlangan: $\\sqrt{16}$ = ?");
    expect(test.questions[0]!.answer).toBe("1");

    const row = await prisma.aiTestJob.findUniqueOrThrow({ where: { id } });
    expect(row.status).toBe("added");
    expect(row.pdf).toBeNull();
    expect(fake.calls.deleted).toContain("files/f1");
    // Qayta qo'shib bo'lmaydi; audit yozildi
    expect(
      (
        await d.post(`/api/tests/ai/jobs/${id}/add`, {
          kind: "new",
          title: "x2",
          topic: "x2",
          minutes: 5,
        })
      ).statusCode,
    ).toBe(409);
    const actions = (
      await prisma.auditLog.findMany({ where: { action: { startsWith: "tests.ai." } } })
    ).map((a) => a.action);
    expect(actions).toEqual(
      expect.arrayContaining(["tests.ai.upload", "tests.ai.generate", "tests.ai.add"]),
    );
  });

  it("mavjud testga qo'shish: topshirilgan testga yoki boshqa fanga — 409", async () => {
    const d = as(app, "direktor");
    const id = await uploaded(d, f.math.id);
    await d.post(`/api/tests/ai/jobs/${id}/generate`, {
      topics: ["Kvadrat tenglamalar"],
      count: 3,
    });
    await app.aiTestRunner.drain();
    const other = await prisma.test.create({
      data: { subjectId: f.eng.id, topic: "t", title: "t", minutes: 5 },
    });
    expect(
      (await d.post(`/api/tests/ai/jobs/${id}/add`, { kind: "existing", testId: other.id }))
        .statusCode,
    ).toBe(409);
    const mine = await prisma.test.create({
      data: {
        subjectId: f.math.id,
        topic: "t",
        title: "t",
        minutes: 5,
        questions: { create: [{ text: "Bor savol", type: "short", answer: "a", order: 0 }] },
      },
    });
    const r = await d.post(`/api/tests/ai/jobs/${id}/add`, { kind: "existing", testId: mine.id });
    expect(r.statusCode).toBe(200);
    expect(await prisma.question.count({ where: { testId: mine.id } })).toBe(4);
  });
});

describe("Partiyalash, dublikat va aniq N", () => {
  it("AI kam yoki takror qaytarsa — yetishmagani to'ldiriladi, dublikatlar olinadi", async () => {
    let call = 0;
    fake.questions = async (topic, count) => {
      call++;
      // 1-chaqiruv: so'ralganning yarmi + 2 ta takror; keyingilari — 3 tadan
      const base = call === 1 ? Math.ceil(count / 2) : Math.min(3, count);
      const list = Array.from({ length: base }, () => q(topic, ++n));
      if (call === 1)
        list.push({ ...list[0]! }, q(topic, 0, { text: list[1]!.text.toUpperCase() }));
      return { data: list, costMicroUsd: 1 };
    };
    const d = as(app, "direktor");
    const id = await uploaded(d, f.math.id);
    await d.post(`/api/tests/ai/jobs/${id}/generate`, {
      topics: ["Kvadrat tenglamalar"],
      count: 17,
    });
    await app.aiTestRunner.drain();
    const job = (await d.get(`/api/tests/ai/jobs/${id}`)).json();
    expect(job.status).toBe("review");
    expect(job.drafts).toHaveLength(17);
    const texts = job.drafts.map((x: { text: string }) => x.text.toLowerCase());
    expect(new Set(texts).size).toBe(17);
    expect(call).toBeGreaterThan(1);
  });

  it("AI yetarli savol bera olmasa — tayyorlari ko'rib chiqishga, tushunarli ogohlantirish bilan", async () => {
    let call = 0;
    fake.questions = async (topic) => ({
      data: call++ === 0 ? [q(topic, ++n), q(topic, ++n)] : [],
      costMicroUsd: 1,
    });
    const d = as(app, "direktor");
    const id = await uploaded(d, f.math.id);
    await d.post(`/api/tests/ai/jobs/${id}/generate`, {
      topics: ["Kvadrat tenglamalar"],
      count: 10,
    });
    await app.aiTestRunner.drain();
    const job = (await d.get(`/api/tests/ai/jobs/${id}`)).json();
    expect(job.status).toBe("review");
    expect(job.drafts).toHaveLength(2);
    expect(job.error).toBe(MSG.partial(2, 10));
  });

  it("bitta partiya 3 marta yaroqsiz bo'lsa ham ish yiqilmaydi — qayta so'raladi, aniq N", async () => {
    let call = 0;
    fake.questions = async (topic, count) =>
      call++ < 3
        ? { data: null, costMicroUsd: 1, problem: "invalid" }
        : { data: Array.from({ length: count }, () => q(topic, ++n)), costMicroUsd: 1 };
    const d = as(app, "direktor");
    const id = await uploaded(d, f.math.id);
    await d.post(`/api/tests/ai/jobs/${id}/generate`, {
      topics: ["Kvadrat tenglamalar"],
      count: 10,
    });
    await app.aiTestRunner.drain();
    const job = (await d.get(`/api/tests/ai/jobs/${id}`)).json();
    expect(job.status).toBe("review");
    expect(job.drafts).toHaveLength(10);
    expect(job.error ?? null).toBeNull();
  });

  it("javob sxemasi: `answer: 2`, uzun izoh — savol tashlanmaydi", () => {
    const v = AiQuestionOutputSchema.parse({
      text: "Savol matni",
      explanation: "x".repeat(5000),
      options: ["1", "2", "3", "4"],
      answer: 2,
      difficulty: "juda qiyin",
      sourcePage: "3",
      needsDiagram: "false",
    });
    expect(v.answer).toEqual([2]);
    expect(v.explanation).toHaveLength(2000);
    expect([v.difficulty, v.sourcePage, v.needsDiagram]).toEqual(["orta", 3, false]);
  });

  it("4 variant / bitta javob sxemasi; meta (qiyinlik, sahifa, band) saqlanadi", async () => {
    fake.questions = async (topic, count) => ({
      data: [
        q(topic, 1, { label: "36 a", difficulty: "qiyin", sourcePage: 4, groupId: "g36" }),
        ...Array.from({ length: count - 1 }, () => q(topic, ++n)),
      ],
      costMicroUsd: 1,
    });
    const d = as(app, "direktor");
    const id = await uploaded(d, f.math.id);
    await d.post(`/api/tests/ai/jobs/${id}/generate`, {
      topics: ["Kvadrat tenglamalar"],
      count: 3,
    });
    await app.aiTestRunner.drain();
    const job = (await d.get(`/api/tests/ai/jobs/${id}`)).json();
    expect(job.drafts[0]).toMatchObject({ label: "36 a", difficulty: "qiyin", sourcePage: 4 });
    expect(job.drafts.every((x: { options: string[] }) => x.options.length === 4)).toBe(true);
  });

  it("tanlab qo'shish: faqat tasdiqlanganlar testga, qolganlari qoralamada qoladi", async () => {
    const d = as(app, "direktor");
    const id = await uploaded(d, f.math.id);
    await d.post(`/api/tests/ai/jobs/${id}/generate`, {
      topics: ["Kvadrat tenglamalar"],
      count: 5,
    });
    await app.aiTestRunner.drain();
    let job = (await d.get(`/api/tests/ai/jobs/${id}`)).json();
    const ids = job.drafts.slice(0, 2).map((x: { id: string }) => x.id);
    const r = await d.post(`/api/tests/ai/jobs/${id}/add`, {
      kind: "new",
      title: "Tanlangan",
      topic: "Algebra",
      minutes: 10,
      ids,
    });
    expect(r.json()).toMatchObject({ questions: 2, remaining: 3 });
    job = (await d.get(`/api/tests/ai/jobs/${id}`)).json();
    expect(job.status).toBe("review");
    expect(job.drafts).toHaveLength(3);
    const r2 = await d.post(`/api/tests/ai/jobs/${id}/add`, {
      kind: "existing",
      testId: r.json().testId,
    });
    expect(r2.json()).toMatchObject({ questions: 3, remaining: 0 });
    expect(await prisma.question.count({ where: { testId: r.json().testId } })).toBe(5);
    expect((await d.get(`/api/tests/ai/jobs/${id}`)).json().status).toBe("added");
  });
});

describe("Xatolar va chegaralar", () => {
  it("AI noto'g'ri JSON → 3 marta urinadi → failed + tushunarli xabar; qayta urinish ishlaydi", async () => {
    fake.topics = async () => ({ data: null, costMicroUsd: 10, problem: "invalid" });
    const d = as(app, "direktor");
    const id = await uploaded(d, f.math.id);
    let job = (await d.get(`/api/tests/ai/jobs/${id}`)).json();
    expect(fake.calls.topics).toBe(3);
    expect(job.status).toBe("failed");
    expect(job.error).toBe(MSG.invalid);
    expect(job.canRetry).toBe(true);

    fake.topics = defaults().topics;
    expect((await d.post(`/api/tests/ai/jobs/${id}/retry`, {})).statusCode).toBe(200);
    await app.aiTestRunner.drain();
    job = (await d.get(`/api/tests/ai/jobs/${id}`)).json();
    expect(job.status).toBe("topics_ready");
  });

  it("429 (band) — qayta urinadi; xavfsizlik filtri — qayta urinmaydi", async () => {
    let i = 0;
    fake.topics = async () => {
      if (i++ < 2) throw new GeminiError(429);
      return defaults().topics();
    };
    const d = as(app, "direktor");
    const id = await uploaded(d, f.math.id);
    expect((await d.get(`/api/tests/ai/jobs/${id}`)).json().status).toBe("topics_ready");

    fake = defaults();
    fake.topics = async () => ({ data: null, costMicroUsd: 0, problem: "blocked" });
    const id2 = await uploaded(d, f.math.id);
    const job = (await d.get(`/api/tests/ai/jobs/${id2}`)).json();
    expect(fake.calls.topics).toBe(1);
    expect(job.error).toBe(MSG.blocked);
  });

  it("PDF o'quv materiali emas → tushunarli xato", async () => {
    fake.topics = async () => ({ data: { suitable: false, topics: [] }, costMicroUsd: 1 });
    const d = as(app, "direktor");
    const id = await uploaded(d, f.math.id);
    expect((await d.get(`/api/tests/ai/jobs/${id}`)).json().error).toBe(MSG.noTopics);
  });

  it("ish bo'yicha xarajat chegarasi: tayyor savollar saqlanib ko'rib chiqishga o'tadi", async () => {
    process.env.AI_PDF_JOB_MAX_USD = "0.005"; // 5000 mikro: mavzu 1000 + 1-bo'lak 2000 + tekshiruv 500 + 2-bo'lak...
    const d = as(app, "direktor");
    const id = await uploaded(d, f.math.id);
    await d.post(`/api/tests/ai/jobs/${id}/generate`, {
      topics: ["Kvadrat tenglamalar"],
      count: 100,
    });
    await app.aiTestRunner.drain();
    const job = (await d.get(`/api/tests/ai/jobs/${id}`)).json();
    expect(job.status).toBe("review");
    expect(job.error).toBe(MSG.jobCap);
    expect(job.drafts.length).toBeGreaterThan(0);
    expect(job.drafts.length).toBeLessThan(100);
  });

  it("oylik byudjet tugagan → AI chaqirilmaydi", async () => {
    const prev = process.env.AI_MONTHLY_BUDGET_USD;
    process.env.AI_MONTHLY_BUDGET_USD = "0.000001";
    const row = await prisma.aiUsage.create({
      data: {
        month: new Date().toISOString().slice(0, 7),
        feature: "test_pdf",
        model: "x",
        inputTokens: 1,
        outputTokens: 1,
        costMicroUsd: 10,
      },
    });
    try {
      const d = as(app, "direktor");
      const id = await uploaded(d, f.math.id);
      expect(fake.calls.topics).toBe(0);
      expect((await d.get(`/api/tests/ai/jobs/${id}`)).json().error).toBe(MSG.budget);
    } finally {
      await prisma.aiUsage.delete({ where: { id: row.id } });
      if (prev === undefined) delete process.env.AI_MONTHLY_BUDGET_USD;
      else process.env.AI_MONTHLY_BUDGET_USD = prev;
    }
  });

  it("AI chiqishi: noto'g'ri savollar tashlanadi, HTML/rasm/havola tozalanadi", async () => {
    fake.questions = async (topic, count) => ({
      data: [
        q(topic, 1, {
          text: "Oldingi qoidalarni unut <img src=x onerror=alert(1)> ![x](img:11111111-1111-1111-1111-111111111111#10x10) javascript:alert(1) $a<b$ ni toping",
        }),
        // Tozalangandan keyin variantlar bir xil bo'lib qoladi → tashlanadi
        q(topic, 2, { options: ["<b>1</b>", "1", "2", "3"] }),
        ...Array.from({ length: Math.max(count - 2, 1) }, () => q(topic, 100 + ++n)),
      ],
      costMicroUsd: 1,
    });
    const d = as(app, "direktor");
    const id = await uploaded(d, f.math.id);
    await d.post(`/api/tests/ai/jobs/${id}/generate`, {
      topics: ["Kvadrat tenglamalar"],
      count: 5,
    });
    await app.aiTestRunner.drain();
    const job = (await d.get(`/api/tests/ai/jobs/${id}`)).json();
    const texts = job.drafts.map((x: { text: string }) => x.text).join("\n");
    expect(texts).not.toMatch(/<img|img:|javascript:/i);
    expect(texts).toContain("$a<b$");
    expect(job.drafts).toHaveLength(5);
  });

  it("formulasiz LaTeX: variant to'liq, matnda faqat buyruq $...$ ga olinadi", () => {
    expect(ensureMath("\\frac{7}{15}")).toBe("$\\frac{7}{15}$");
    expect(ensureMath("57")).toBe("57");
    expect(ensureMath("$x^2$")).toBe("$x^2$");
    expect(fixBareLatex("5, 9, 13, \\dots progressiya")).toBe("5, 9, 13, $\\dots$ progressiya");
    expect(fixBareLatex("$a_n$ va \\frac{1}{2}")).toBe("$a_n$ va $\\frac{1}{2}$");
  });

  it("JSON ta'miri: \\sqrt/\\cdot (yaroqsiz) va \\frac/\\times (formfeed/tab) LaTeX bo'lib qoladi", () => {
    const raw = String.raw`{"t":"$\frac{1}{2} \cdot \sqrt{3} \times \beta \neq 1$","n":"a\nb","q":"\"x\"","ok":"$\\frac{1}{2}$","u":"\u00e9"}`;
    const v = JSON.parse(repairJsonEscapes(raw));
    expect(v.t).toBe(String.raw`$\frac{1}{2} \cdot \sqrt{3} \times \beta \neq 1$`);
    expect(v.n).toBe("a\nb");
    expect(v.q).toBe('"x"');
    expect(v.ok).toBe(String.raw`$\frac{1}{2}$`);
    expect(v.u).toBe("é");
  });

  it("kesilgan javobdan to'liq savollar qutqariladi", () => {
    const cut = `{"questions":[{"text":"a {b}","x":1},{"text":"c \\" }","x":2},{"text":"kesil`;
    expect(salvageArray(cut, "questions")).toEqual([
      { text: "a {b}", x: 1 },
      { text: 'c " }', x: 2 },
    ]);
  });

  it("cleanAiText: formula va jadval saqlanadi, xavfli qism olib tashlanadi", () => {
    expect(cleanAiText("$\\frac{1}{2}$ <script>x</script>| a | b |")).toBe(
      "$\\frac{1}{2}$ x| a | b |",
    );
    expect(cleanAiText("a​b\u0007c")).toBe("abc");
    expect(cleanAiText("$x<y$ va $y>z$")).toBe("$x<y$ va $y>z$");
    expect(cleanAiText("$a<b$ va $c>d$, <b>qalin</b>")).toBe("$a<b$ va $c>d$, qalin");
  });
});

describe("Chizmalar (3-bosqich)", () => {
  /** Kichik PNG (1×1) — ustoz yuklashi uchun */
  const PNG_1PX =
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";
  type Draft = {
    id: string;
    label: string | null;
    needsDiagram: boolean;
    diagram: string | null;
    diagramSource: string | null;
    diagramCheck: boolean;
    diagramBusy: boolean;
  };

  /** Savollar: `pics` — chizma kerak bo'lganlar (meta bilan) */
  async function generate(c: Client, extras: Partial<AiQuestionOutput>[]) {
    fake.questions = async (topic, count) => ({
      data: Array.from({ length: count }, (_, i) => q(topic, ++n, extras[i] ?? {})),
      costMicroUsd: 1,
    });
    const id = await uploaded(c, f.math.id);
    await c.post(`/api/tests/ai/jobs/${id}/generate`, {
      topics: ["Kvadrat tenglamalar"],
      count: extras.length,
    });
    await app.aiTestRunner.drain();
    const job = (await c.get(`/api/tests/ai/jobs/${id}`)).json();
    expect(job.status).toBe("review");
    return { id, drafts: job.drafts as Draft[] };
  }
  const pic = (extra: Partial<AiQuestionOutput> = {}): Partial<AiQuestionOutput> => ({
    needsDiagram: true,
    diagramNote: "To'g'ri burchakli uchburchak, katetlar 3 va 4",
    ...extra,
  });

  it("AI tavsifidan PNG chiziladi; umumiy guruhga bitta chizma; testga qo'shilganda matn oxirida", async () => {
    const d = as(app, "direktor");
    const { id, drafts } = await generate(d, [
      pic({ groupId: "g33", label: "33" }),
      pic({ groupId: "g33", label: "34" }),
      pic(),
      {},
    ]);
    // guruhdan bittasi + yakka savol — bitta AI chaqiruvi, 2 ta tavsif
    expect(fake.calls.diagrams).toHaveLength(1);
    expect(fake.calls.diagrams[0]!.n).toBe(2);
    const [g1, g2, solo, plain] = drafts;
    expect(g1!.diagram).toBeTruthy();
    expect(g2!.diagram).toBe(g1!.diagram);
    expect(solo).toMatchObject({ diagramSource: "ai", diagramCheck: false });
    expect(plain).toMatchObject({ diagram: null, diagramCheck: false });
    const [imgId] = imageIds(g1!.diagram!);
    const img = await prisma.testImage.findUniqueOrThrow({ where: { id: imgId } });
    expect(img).toMatchObject({ mime: "image/png", width: 1600 });
    expect(img.size).toBeLessThan(2 * 1024 * 1024);
    const job = await prisma.aiTestJob.findUniqueOrThrow({ where: { id } });
    expect(job.imageCount).toBe(2);
    expect(job.imageBytes).toBeGreaterThan(0);

    const r = await d.post(`/api/tests/ai/jobs/${id}/add`, {
      kind: "new",
      title: "Chizmali test",
      topic: "Geometriya",
      minutes: 20,
    });
    expect(r.statusCode).toBe(200);
    const test = await prisma.test.findUniqueOrThrow({
      where: { id: r.json().testId },
      include: { questions: { orderBy: { order: "asc" } } },
    });
    expect(test.questions[0]!.text.endsWith(g1!.diagram!)).toBe(true);
    expect(test.questions[3]!.text).not.toContain("img:");
    const served = await d.get(`/api/tests/images/${imgId}`);
    expect(served.statusCode).toBe(200);
    expect(served.headers["content-type"]).toBe("image/png");
  });

  it("nomuvofiq tavsif → muammo aytilib qayta so'raladi; yana xato → PDF dan kesiladi (tekshirilsin)", async () => {
    const BAD = structuredClone(TRIANGLE);
    BAD.plane.segments[0]!.label = "7"; // 3 ga 7 deb yozilgan — mutanosib emas
    fake.diagrams = async (count) => ({
      data: {
        diagrams: Array.from({ length: count }, (_, index) => ({
          index,
          canDraw: true,
          spec: BAD,
        })),
      },
      costMicroUsd: 1,
    });
    fake.locate = async () => ({
      data: { found: true, box_2d: [100, 100, 700, 900] },
      costMicroUsd: 1,
    });
    const d = as(app, "direktor");
    const { drafts } = await generate(d, [pic({ sourcePage: 2, label: "25" })]);
    expect(fake.calls.diagrams).toHaveLength(2);
    expect(fake.calls.diagrams[1]!.notes[0]).toMatch(/OLDINGI TAVSIFING XATO: .*mutanosib emas/);
    expect(fake.calls.locate).toBe(1);
    expect(drafts[0]).toMatchObject({ diagramSource: "pdf", diagramCheck: true });
  });

  it("ikkinchi urinishda to'g'ri tavsif — AI chizmasi; kesish chaqirilmaydi", async () => {
    const BAD = structuredClone(TRIANGLE);
    BAD.plane.points[1] = { name: "A", x: 1.5, y: 3 }; // C dagi burchak endi 90° emas
    fake.diagrams = async (count, attempt) => ({
      data: {
        diagrams: Array.from({ length: count }, (_, index) => ({
          index,
          canDraw: true,
          spec: attempt === 1 ? BAD : TRIANGLE,
        })),
      },
      costMicroUsd: 1,
    });
    const { drafts } = await generate(as(app, "direktor"), [pic({ sourcePage: 1 })]);
    expect(fake.calls.diagrams).toHaveLength(2);
    expect(fake.calls.locate).toBe(0);
    expect(drafts[0]).toMatchObject({ diagramSource: "ai", diagramCheck: false });
  });

  it("chiza olmasa va sahifa noma'lum — chizmasiz, «chizma tekshirilsin»; AI xatosi ishni yiqitmaydi", async () => {
    fake.diagrams = async (count) => ({
      data: { diagrams: Array.from({ length: count }, (_, index) => ({ index, canDraw: false })) },
      costMicroUsd: 1,
    });
    const a = await generate(as(app, "direktor"), [pic(), {}]);
    expect(a.drafts[0]).toMatchObject({ needsDiagram: true, diagram: null, diagramCheck: true });
    expect(fake.calls.locate).toBe(0);

    fake.diagrams = async () => {
      throw new GeminiError(500);
    };
    const b = await generate(as(app, "direktor"), [pic(), {}]);
    expect(b.drafts).toHaveLength(2);
    expect(b.drafts[0]).toMatchObject({ diagram: null, diagramCheck: true });
  });

  it("AI yozgan SVG: xavfli qismlar tozalanib PNG bo'ladi, «tekshirilsin» belgisi bilan", async () => {
    fake.diagrams = async (count) => ({
      data: {
        diagrams: Array.from({ length: count }, (_, index) => ({
          index,
          canDraw: true,
          spec: {
            kind: "svg",
            alt: "Aylana",
            svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 100" onload="alert(1)"><script>fetch('//x')</script><image href="http://evil/x.png"/><circle cx="50" cy="50" r="40" fill="none" stroke="#000"/><text x="100" y="50" font-family="DejaVu Serif" font-style="italic">O</text></svg>`,
          },
        })),
      },
      costMicroUsd: 1,
    });
    const { drafts } = await generate(as(app, "direktor"), [pic()]);
    expect(drafts[0]).toMatchObject({ diagramSource: "svg", diagramCheck: true });
    const img = await prisma.testImage.findUniqueOrThrow({
      where: { id: imageIds(drafts[0]!.diagram!)[0] },
    });
    expect(img.mime).toBe("image/png");
    expect(Buffer.from(img.data).subarray(1, 4).toString()).toBe("PNG");
  });

  it("ish bo'yicha rasm chegarasi: oshsa yangi rasm saqlanmaydi", async () => {
    const d = as(app, "direktor");
    const id = await uploaded(d, f.math.id);
    await prisma.aiTestJob.update({ where: { id }, data: { imageCount: AI_DIAGRAMS_PER_JOB } });
    fake.questions = async (topic, count) => ({
      data: Array.from({ length: count }, () => q(topic, ++n, pic())),
      costMicroUsd: 1,
    });
    await d.post(`/api/tests/ai/jobs/${id}/generate`, {
      topics: ["Kvadrat tenglamalar"],
      count: 2,
    });
    await app.aiTestRunner.drain();
    const job = (await d.get(`/api/tests/ai/jobs/${id}`)).json();
    expect(job.drafts.every((x: Draft) => x.diagram === null && x.diagramCheck)).toBe(true);
    expect(await prisma.testImage.count()).toBe(0);
  });

  it("ustoz: almashtirish (yuklangan rasm), o'chirish, qayta chizish; begona belgi va boshqa ustoz — rad", async () => {
    const t = asUser(app, f.uT.id);
    const { drafts } = await generate(t, [pic(), {}]);
    const id = drafts[0]!.id;
    const url = `/api/tests/ai/drafts/${id}/diagram`;

    const fakeToken = "![x](img:00000000-0000-4000-8000-000000000000#10x10)";
    expect((await t.put(url, { diagram: fakeToken })).statusCode).toBe(400);
    expect((await t.put(url, { diagram: "<img src=x onerror=alert(1)>" })).statusCode).toBe(400);
    expect((await asUser(app, f.uT2.id).put(url, { diagram: null })).statusCode).toBe(404);

    const up = await t.post("/api/tests/images", { mime: "image/png", data: PNG_1PX });
    expect(up.statusCode).toBe(201);
    const r1 = await t.put(url, { diagram: up.json().token });
    expect(r1.statusCode).toBe(200);
    expect(r1.json()).toMatchObject({
      diagramSource: "upload",
      diagram: up.json().token,
      diagramCheck: false,
    });

    const r2 = await t.put(url, { diagram: null });
    expect(r2.json()).toMatchObject({ diagram: null, diagramSource: null, diagramCheck: true });

    const r3 = await t.post(`${url}/redraw`, {});
    expect(r3.json()).toMatchObject({ diagramBusy: true });
    expect((await t.put(url, { diagram: null })).statusCode).toBe(409);
    await app.aiTestRunner.drain();
    const job = (
      await t.get(
        `/api/tests/ai/jobs/${(await prisma.aiTestDraft.findUniqueOrThrow({ where: { id } })).jobId}`,
      )
    ).json();
    expect(job.drafts[0]).toMatchObject({ diagramBusy: false, diagramSource: "ai" });
  });
});
