import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { backupStaleText, formatBytes, tashkentStamp } from "@toshbekov/shared";
import { buildApp } from "../src/app";
import { prisma } from "../src/db";
import { checkBackupFreshness } from "../src/modules/backup/routes";
import { resetDb, type TestApp } from "./helpers";

const SECRET = "test-backup-secret-0123456789";
let app: TestApp;
beforeAll(async () => {
  process.env.BACKUP_API_SECRET = SECRET;
  app = await buildApp({ logger: false });
});
afterAll(async () => {
  await app.close();
  await prisma.$disconnect();
});

const send = (payload: unknown, secret: string | null = SECRET) =>
  app.inject({
    method: "POST",
    url: "/api/internal/backup/report",
    headers: secret === null ? {} : { "x-backup-secret": secret },
    payload: payload as object,
  });

const ok = (over: Record<string, unknown> = {}) => ({
  status: "ok",
  startedAt: "2026-12-08T22:00:00.000Z",
  finishedAt: "2026-12-08T22:01:30.000Z",
  sizeBytes: 140155,
  tableCount: 36,
  rowCount: 1475,
  restoreVerified: true,
  objectKey: "zaxira/2026/12/toshbekov-2026-12-08T220000Z.dump.age",
  deletedOld: 1,
  ...over,
});

const backupMsgs = () =>
  prisma.notificationLog.findMany({ where: { kind: "backup" }, orderBy: { createdAt: "asc" } });

let chatId: string;
beforeEach(async () => {
  await resetDb();
  await prisma.$executeRawUnsafe(`TRUNCATE TABLE "backup_runs"`);
  await prisma.appMeta.deleteMany({ where: { key: { startsWith: "backup." } } });
  await prisma.notificationLog.deleteMany({ where: { kind: "backup" } });
  const d = await prisma.user.create({ data: { fullName: "Direktor", role: "direktor" } });
  chatId = "7001";
  await prisma.telegramLink.create({ data: { userId: d.id, chatId } });
  // Ulanmagan/faol bo'lmagan direktor va boshqa rol xabar olmaydi
  const off = await prisma.user.create({
    data: { fullName: "Eski", role: "direktor", active: false },
  });
  await prisma.telegramLink.create({ data: { userId: off.id, chatId: "7002" } });
  const acc = await prisma.user.create({ data: { fullName: "Buxgalter", role: "admin" } });
  await prisma.telegramLink.create({ data: { userId: acc.id, chatId: "7003" } });
});

describe("zaxira natijasi: ruxsat", () => {
  it("kalitsiz 401, noto'g'ri kalit 401; sozlanmagan bo'lsa 403", async () => {
    expect((await send(ok(), null)).statusCode).toBe(401);
    expect((await send(ok(), "x".repeat(SECRET.length))).statusCode).toBe(401);
    process.env.BACKUP_API_SECRET = "";
    try {
      expect((await send(ok())).statusCode).toBe(403);
    } finally {
      process.env.BACKUP_API_SECRET = SECRET;
    }
    expect(await prisma.backupRun.count()).toBe(0);
  });

  it("bot kaliti zaxira API'sini ochmaydi", async () => {
    const r = await app.inject({
      method: "POST",
      url: "/api/internal/backup/report",
      headers: { "x-bot-secret": SECRET },
      payload: ok(),
    });
    expect(r.statusCode).toBe(401);
  });

  it("tiklash sinovidan o'tmagan yoki yuklanmagan 'ok' qabul qilinmaydi (400)", async () => {
    expect((await send(ok({ restoreVerified: false }))).statusCode).toBe(400);
    expect((await send(ok({ objectKey: undefined }))).statusCode).toBe(400);
    expect((await send({ status: "ok" })).statusCode).toBe(400);
    expect(await prisma.backupRun.count()).toBe(0);
  });
});

describe("zaxira natijasi: yozuv va Telegram", () => {
  it("muvaffaqiyatli: BackupRun yoziladi, faqat faol direktorga qisqa xabar (fayl emas)", async () => {
    const r = await send(ok());
    expect(r.statusCode).toBe(200);
    expect(r.json().notified).toBe(1);
    const run = await prisma.backupRun.findFirstOrThrow();
    expect(run).toMatchObject({
      status: "ok",
      restoreVerified: true,
      tableCount: 36,
      rowCount: 1475,
    });
    expect(run.sizeBytes).toBe(140155n);
    const msgs = await backupMsgs();
    expect(msgs).toHaveLength(1);
    expect(msgs[0].recipient).toBe(chatId);
    const text = (msgs[0].payload as { text: string }).text;
    expect(text).toContain("Zaxira tayyor — 09.12.2026 03:01");
    expect(text).toContain(formatBytes(140155));
    expect(text).toContain("qatorlar: 1 475");
    expect(text).toContain("Tiklash sinovi: o'tdi");
    expect(text).not.toContain("zaxira/2026"); // fayl nomi/joyi xabarda yo'q
  });

  it("takror yuborilsa — takror yozuv va xabar yo'q", async () => {
    await send(ok());
    const r = await send(ok());
    expect(r.json().duplicate).toBe(true);
    expect(await prisma.backupRun.count()).toBe(1);
    expect(await backupMsgs()).toHaveLength(1);
  });

  it("muvaffaqiyatsiz: darhol ogohlantirish, bosqich va tozalangan xato bilan", async () => {
    const r = await send({
      status: "xato",
      startedAt: "2026-12-08T22:00:00.000Z",
      finishedAt: "2026-12-08T22:00:20.000Z",
      restoreVerified: false,
      stage: "tiklash",
      error: "Tiklangan baza mos emas: users: 2 ≠ 1",
    });
    expect(r.statusCode).toBe(200);
    const text = ((await backupMsgs())[0].payload as { text: string }).text;
    expect(text).toContain("Zaxira OLINMADI");
    expect(text).toContain("tiklash sinovi");
    expect(text).toContain("users: 2 ≠ 1");
  });

  it("muvaffaqiyatsiz natija tiklash sinovidan o'tgan deb belgilanmaydi (DB cheklovi)", async () => {
    await expect(
      prisma.backupRun.create({
        data: {
          status: "ok",
          startedAt: new Date(),
          finishedAt: new Date(),
          restoreVerified: false,
        },
      }),
    ).rejects.toThrow();
  });
});

describe("sinov rejimi (TELEGRAM_DELIVERY=all emas)", () => {
  it("zaxira xabari faqat sinov raqamiga ulangan chatga ketadi", async () => {
    const keep = {
      d: process.env.TELEGRAM_DELIVERY,
      p: process.env.TELEGRAM_TEST_PHONES,
      b: process.env.BOT_API_SECRET,
    };
    process.env.BOT_API_SECRET = "test-bot-secret-0123456789";
    delete process.env.TELEGRAM_DELIVERY;
    process.env.TELEGRAM_TEST_PHONES = "+998900000099"; // direktorning raqami emas
    try {
      await send(ok());
      const claim = await app.inject({
        method: "POST",
        url: "/api/internal/outbox/claim",
        headers: { "x-bot-secret": "test-bot-secret-0123456789" },
      });
      expect(claim.json().items).toEqual([]);
      expect((await backupMsgs())[0]).toMatchObject({
        status: "xato",
        error: expect.stringContaining("Sinov rejimi"),
      });
    } finally {
      for (const [k, v] of [
        ["TELEGRAM_DELIVERY", keep.d],
        ["TELEGRAM_TEST_PHONES", keep.p],
        ["BOT_API_SECRET", keep.b],
      ] as const)
        if (v === undefined) delete process.env[k];
        else process.env[k] = v;
    }
  });
});

describe("36 soat kuzatuvchisi", () => {
  const t0 = new Date("2026-12-10T00:00:00Z");
  const h = (n: number) => new Date(t0.getTime() + n * 3_600_000);

  it("hali zaxira yo'q: kuzatuv boshidan 36 soatgacha jim, keyin ogohlantiradi", async () => {
    expect(await checkBackupFreshness(t0)).toBe(false);
    expect(await checkBackupFreshness(h(35))).toBe(false);
    expect(await checkBackupFreshness(h(36))).toBe(true);
    const text = ((await backupMsgs())[0].payload as { text: string }).text;
    expect(text).toBe(backupStaleText(36, null));
  });

  it("ogohlantirish 12 soatda ko'pi bilan bir marta takrorlanadi", async () => {
    await checkBackupFreshness(t0);
    expect(await checkBackupFreshness(h(40))).toBe(true);
    expect(await checkBackupFreshness(h(41))).toBe(false);
    expect(await checkBackupFreshness(h(51))).toBe(false);
    expect(await checkBackupFreshness(h(52))).toBe(true);
    expect(await backupMsgs()).toHaveLength(2);
  });

  it("oxirgi muvaffaqiyatli zaxiradan hisoblanadi; muvaffaqiyatsizlari hisobga olinmaydi", async () => {
    await send(ok({ startedAt: h(-1).toISOString(), finishedAt: t0.toISOString() }));
    await send({
      status: "xato",
      startedAt: h(24).toISOString(),
      finishedAt: h(24).toISOString(),
      restoreVerified: false,
      stage: "dump",
    });
    await prisma.notificationLog.deleteMany({ where: { kind: "backup" } });
    expect(await checkBackupFreshness(h(30))).toBe(false);
    expect(await checkBackupFreshness(h(37))).toBe(true);
    const text = ((await backupMsgs())[0].payload as { text: string }).text;
    expect(text).toContain(`Oxirgi zaxira: ${tashkentStamp(t0.toISOString())}`);
  });

  it("yangi zaxira kelgach ogohlantirish to'xtaydi", async () => {
    await checkBackupFreshness(t0);
    expect(await checkBackupFreshness(h(40))).toBe(true);
    await send(ok({ startedAt: h(41).toISOString(), finishedAt: h(41).toISOString() }));
    expect(await checkBackupFreshness(h(60))).toBe(false);
  });
});
