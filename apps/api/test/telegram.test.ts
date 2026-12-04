import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { BOT_TEXT, botLinkedText } from "@toshbekov/shared";
import { buildApp } from "../src/app";
import { prisma } from "../src/db";
import { asUser, mkStudent, resetDb, type TestApp } from "./helpers";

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

describe("Telegram uzish", () => {
  const pending = (chatId: string) =>
    prisma.notificationLog.create({
      data: {
        kind: "report",
        recipient: chatId,
        payload: { text: "x" },
        status: "navbatda",
        sendAfter: new Date(Date.now() + 60_000),
      },
    });

  it("o'zini uzish (direktor): ulanish o'chadi, navbatdagi xabar bekor, audit; qayta — 409", async () => {
    const { code } = (await asUser(app, director.id).post("/api/reports/telegram-code", {})).json();
    await link(code, "7001");
    const m = await pending("7001");
    const other = await pending("7999");

    const r = await asUser(app, director.id).post("/api/auth/telegram/unlink", {});
    expect(r.statusCode).toBe(200);
    expect(r.json()).toEqual({ unlinked: true, cancelled: 1 });
    expect(await prisma.telegramLink.count({ where: { userId: director.id } })).toBe(0);
    expect((await asUser(app, director.id).get("/api/reports/telegram-status")).json()).toEqual({
      linked: false,
    });
    expect(await prisma.notificationLog.findUniqueOrThrow({ where: { id: m.id } })).toMatchObject({
      status: "bekor",
      error: "Telegram uzildi",
    });
    // Boshqa chatdagi xabarga tegilmaydi
    expect(
      (await prisma.notificationLog.findUniqueOrThrow({ where: { id: other.id } })).status,
    ).toBe("navbatda");
    expect(await prisma.auditLog.count({ where: { action: "telegram.unlink" } })).toBe(1);

    expect((await asUser(app, director.id).post("/api/auth/telegram/unlink", {})).statusCode).toBe(
      409,
    );
    // Kirmagan → 401
    expect(
      (await app.inject({ method: "POST", url: "/api/auth/telegram/unlink", payload: {} }))
        .statusCode,
    ).toBe(401);
  });

  it("uzilgandan keyin yangi kod bilan qayta ulanadi", async () => {
    const a = (await asUser(app, director.id).post("/api/reports/telegram-code", {})).json();
    await link(a.code, "7001");
    await asUser(app, director.id).post("/api/auth/telegram/unlink", {});
    const b = (await asUser(app, director.id).post("/api/reports/telegram-code", {})).json();
    expect((await link(b.code, "7001")).json().kind).toBe("director");
  });

  it("ota-ona Profilimdan o'zi kod oladi va ulanadi; boshqa rol — 403, ulangan — 409, kirmagan — 401", async () => {
    const u = await prisma.user.create({ data: { fullName: "Ona Karimova", role: "otaona" } });
    const child = await mkStudent({ fullName: "Ali Karimov", gender: "ogil" });
    await prisma.studentParent.create({ data: { studentId: child.id, parentId, relation: "ona" } });
    await prisma.parent.update({ where: { id: parentId }, data: { userId: u.id } });

    const r = await asUser(app, u.id).post("/api/auth/telegram/code", {});
    expect(r.statusCode).toBe(201);
    const { code, link: deepLink } = r.json();
    expect(code).toMatch(/^[A-Z2-9]{8}$/);
    expect(deepLink).toBe(`https://t.me/ToshbekovEDUbot?start=${code}`);
    expect(await prisma.auditLog.count({ where: { action: "telegram.code" } })).toBe(1);
    // Kod logga/auditga yozilmaydi
    expect(
      JSON.stringify(await prisma.auditLog.findMany({ where: { action: "telegram.code" } })),
    ).not.toContain(code);

    expect((await link(code, "8101")).json().kind).toBe("parent");
    expect(await prisma.parent.findUniqueOrThrow({ where: { id: parentId } })).toMatchObject({
      telegramChatId: "8101",
      telegramLinked: true,
    });
    expect((await asUser(app, u.id).post("/api/auth/telegram/code", {})).statusCode).toBe(409);

    // Boshqa rollar bu yo'l bilan ota-ona kodini ololmaydi
    const teacher = await prisma.user.create({ data: { fullName: "Ustoz", role: "oqituvchi" } });
    expect((await asUser(app, teacher.id).post("/api/auth/telegram/code", {})).statusCode).toBe(
      403,
    );
    expect((await asUser(app, director.id).post("/api/auth/telegram/code", {})).statusCode).toBe(
      403,
    );
    expect(
      (await app.inject({ method: "POST", url: "/api/auth/telegram/code", payload: {} }))
        .statusCode,
    ).toBe(401);
  });

  it("ota-ona o'zini uzadi (o'z hisobidan)", async () => {
    const u = await prisma.user.create({ data: { fullName: "Ona Karimova", role: "otaona" } });
    // Ota-ona faqat faol farzandi bo'lsa kira oladi
    const child = await mkStudent({ fullName: "Ali Karimov", gender: "ogil" });
    await prisma.studentParent.create({
      data: { studentId: child.id, parentId, relation: "ona" },
    });
    await prisma.parent.update({
      where: { id: parentId },
      data: { userId: u.id, telegramChatId: "8001", telegramLinked: true },
    });
    await pending("8001");
    const r = await asUser(app, u.id).post("/api/auth/telegram/unlink", {});
    expect(r.json()).toEqual({ unlinked: true, cancelled: 1 });
    expect(await prisma.parent.findUniqueOrThrow({ where: { id: parentId } })).toMatchObject({
      telegramChatId: null,
      telegramLinked: false,
    });
  });

  it("xodim ota-onani uzadi: direktor — 200; ustoz — 403; ulanmagan — 409", async () => {
    await prisma.parent.update({
      where: { id: parentId },
      data: { telegramChatId: "8001", telegramLinked: true },
    });
    const m = await pending("8001");
    const teacher = await prisma.user.create({ data: { fullName: "Ustoz", role: "oqituvchi" } });
    expect(
      (await asUser(app, teacher.id).post(`/api/parents/${parentId}/telegram-unlink`, {}))
        .statusCode,
    ).toBe(403);

    const r = await asUser(app, director.id).post(`/api/parents/${parentId}/telegram-unlink`, {});
    expect(r.statusCode).toBe(200);
    expect(r.json()).toEqual({ id: parentId, cancelled: 1 });
    expect(
      (await prisma.parent.findUniqueOrThrow({ where: { id: parentId } })).telegramChatId,
    ).toBe(null);
    expect((await prisma.notificationLog.findUniqueOrThrow({ where: { id: m.id } })).status).toBe(
      "bekor",
    );
    expect(
      await prisma.auditLog.count({ where: { action: "telegram.unlink", entityId: parentId } }),
    ).toBe(1);
    expect(
      (await asUser(app, director.id).post(`/api/parents/${parentId}/telegram-unlink`, {}))
        .statusCode,
    ).toBe(409);
  });
});

describe("Bot polling oralig'i (BOT_POLL_MS)", () => {
  it("standart 5 soniya; noto'g'ri qiymat — standart; 1–60 soniya oralig'ida cheklanadi", async () => {
    const { botPollMs } = await import("@toshbekov/shared");
    expect(botPollMs(undefined)).toBe(5000);
    expect(botPollMs("")).toBe(5000);
    expect(botPollMs("abc")).toBe(5000);
    expect(botPollMs("3000")).toBe(3000);
    expect(botPollMs("10")).toBe(1000);
    expect(botPollMs("999999")).toBe(60000);
  });
});
