import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { BOT_TEXT, botLinkedText } from "@toshbekov/shared";
import { buildApp } from "../src/app";
import { prisma } from "../src/db";
import { asUser, resetDb, type TestApp } from "./helpers";

const SECRET = "test-bot-secret-0123456789";
let app: TestApp;
const keepUsername = process.env.BOT_USERNAME;
beforeAll(async () => {
  process.env.BOT_API_SECRET = SECRET;
  app = await buildApp({ logger: false });
});
afterAll(async () => {
  if (keepUsername === undefined) delete process.env.BOT_USERNAME;
  else process.env.BOT_USERNAME = keepUsername;
  await app.close();
  await prisma.$disconnect();
});

const link = (code: string, chatId: string) =>
  app.inject({
    method: "POST",
    url: "/api/internal/telegram/link",
    headers: { "x-bot-secret": SECRET },
    payload: { code, chatId },
  });

let director: { id: string };
let parentId: string;
beforeEach(async () => {
  await resetDb();
  process.env.BOT_USERNAME = "@ToshbekovEDUbot";
  director = await prisma.user.create({ data: { fullName: "Direktor", role: "direktor" } });
  parentId = (
    await prisma.parent.create({ data: { fullName: "Ona Karimova", phone: "+998907770011" } })
  ).id;
});

describe("Telegram deep link: kod, havola, rolga mos ulanish", () => {
  it("direktor kodi: deep link (BOT_USERNAME env'dan), 10 daqiqa; ulanadi — 'director'", async () => {
    const r = await asUser(app, director.id).post("/api/reports/telegram-code", {});
    expect(r.statusCode).toBe(200);
    const { code, expiresAt, link: href } = r.json();
    expect(code).toMatch(/^[A-HJ-NP-Z2-9]{8}$/);
    expect(href).toBe(`https://t.me/ToshbekovEDUbot?start=${code}`);
    const ttl = Date.parse(expiresAt) - Date.now();
    expect(ttl).toBeGreaterThan(9 * 60_000);
    expect(ttl).toBeLessThanOrEqual(10 * 60_000);

    // Deep link payload kichik harf bilan kelsa ham qabul qilinadi
    expect((await link(code.toLowerCase(), "7001")).json()).toEqual({
      ok: true,
      fullName: "Direktor",
      kind: "director",
    });
    // Direktor ota-ona sifatida bog'lanmaydi
    expect(await prisma.parent.count({ where: { telegramChatId: "7001" } })).toBe(0);
    expect(
      await prisma.telegramLink.count({ where: { userId: director.id, chatId: "7001" } }),
    ).toBe(1);
  });

  it("kod bir marta ishlaydi; eskirgan (10 daqiqadan oshgan) va noto'g'ri kod — ok:false", async () => {
    const { code } = (await asUser(app, director.id).post("/api/reports/telegram-code", {})).json();
    expect((await link(code, "7001")).json().ok).toBe(true);
    expect((await link(code, "7002")).json()).toEqual({ ok: false });

    const old = (await asUser(app, director.id).post("/api/reports/telegram-code", {})).json();
    await prisma.telegramLink.updateMany({
      where: { code: old.code },
      data: { createdAt: new Date(Date.now() - 11 * 60_000) },
    });
    expect((await link(old.code, "7003")).json()).toEqual({ ok: false });
    expect((await link("ZZZZ2222", "7004")).json()).toEqual({ ok: false });
  });

  it("yangi kod eskisini bekor qiladi", async () => {
    const first = (await asUser(app, director.id).post("/api/reports/telegram-code", {})).json();
    await asUser(app, director.id).post("/api/reports/telegram-code", {});
    expect((await link(first.code, "7001")).json()).toEqual({ ok: false });
  });

  it("ota-ona kodi: ham deep link; ulanadi — 'parent'", async () => {
    const r = await asUser(app, director.id).post(`/api/parents/${parentId}/telegram-code`, {});
    expect(r.statusCode).toBe(201);
    const { code, link: href } = r.json();
    expect(href).toBe(`https://t.me/ToshbekovEDUbot?start=${code}`);
    expect((await link(code, "8001")).json()).toEqual({
      ok: true,
      fullName: "Ona Karimova",
      kind: "parent",
    });
    expect((await link(code, "8002")).json()).toEqual({ ok: false });
  });

  it("BOT_USERNAME berilmagan yoki noto'g'ri — havola null (kodni qo'lda yuborish qoladi)", async () => {
    delete process.env.BOT_USERNAME;
    const a = (await asUser(app, director.id).post("/api/reports/telegram-code", {})).json();
    expect(a.link).toBeNull();
    expect(a.code).toMatch(/^[A-HJ-NP-Z2-9]{8}$/);
    process.env.BOT_USERNAME = "bad name!";
    expect(
      (await asUser(app, director.id).post("/api/reports/telegram-code", {})).json().link,
    ).toBeNull();
  });

  it("bot javoblari rolga mos: direktor 'ota-ona' deb chiqmaydi", () => {
    const d = botLinkedText("director", "Direktor");
    expect(d).toContain("Direktor sifatida ulandingiz");
    expect(d).not.toMatch(/ota-ona|farzand/i);
    expect(botLinkedText("staff")).toContain("Xodim sifatida");
    expect(botLinkedText("parent", "Ona")).toContain("Ota-ona sifatida");
    expect(BOT_TEXT.badCode).toContain("allaqachon ishlatilgan");
  });
});
