import { addDays, tashkentToday } from "@toshbekov/shared";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { buildApp } from "../src/app";
import { prisma } from "../src/db";
import { currentShiftDate } from "../src/modules/dorm/routes";
import { TEST_MODE_ERROR } from "../src/modules/internal/routes";
import { as, asUser, mkStudent, resetDb, type TestApp } from "./helpers";

const SECRET = "test-bot-secret-0123456789";
let app: TestApp;
beforeAll(async () => {
  process.env.BOT_API_SECRET = SECRET;
  app = await buildApp({ logger: false });
});
afterAll(async () => {
  await app.close();
  await prisma.$disconnect();
});

const tutor = () => as(app, "tarbiyachi");
const bot = (url: string, payload: unknown = {}, secret = SECRET) =>
  app.inject({
    method: "POST",
    url,
    headers: { "x-bot-secret": secret },
    payload: payload as object,
  });

async function fixture(undoSeconds = 0) {
  await resetDb();
  await prisma.notificationLog.deleteMany();
  await prisma.schoolSetting.create({
    data: { key: "dorm", value: { shiftStart: "22:00", shiftEnd: "07:00", undoSeconds } },
  });
  const room = await prisma.dormRoom.create({ data: { number: "201", group: "ogil", floor: 2 } });
  const ali = await mkStudent({ fullName: "Ali Valiyev", gender: "ogil", dormRoomId: room.id });
  const home = await mkStudent({ fullName: "Uyda Yashaydi", gender: "ogil" });
  const linked = await prisma.parent.create({
    data: {
      fullName: "Ota Valiyev",
      phone: "+998901112233",
      telegramChatId: "1001",
      telegramLinked: true,
    },
  });
  const notLinked = await prisma.parent.create({
    data: {
      fullName: "Ona Valiyeva",
      phone: "+998901112244",
      telegramCode: "ABCD2345",
      telegramCodeExpiresAt: new Date(Date.now() + 3600_000),
    },
  });
  await prisma.studentParent.createMany({
    data: [
      { studentId: ali.id, parentId: linked.id, relation: "ota" },
      { studentId: ali.id, parentId: notLinked.id, relation: "ona" },
    ],
  });
  return { room, ali, home, linked, notLinked };
}

describe("Smena sanasi", () => {
  it("ertalab smena tugashidan oldin — kechagi smena", () => {
    // 2026-11-30 03:00 Toshkent = 2026-11-29 22:00 UTC
    expect(currentShiftDate("07:00", new Date("2026-11-29T22:00:00Z"))).toBe("2026-11-29");
    expect(currentShiftDate("07:00", new Date("2026-11-30T05:00:00Z"))).toBe("2026-11-30");
  });
});

describe("Tarbiyachi belgilari va ertalabgi xabar", () => {
  let f: Awaited<ReturnType<typeof fixture>>;
  beforeEach(async () => {
    f = await fixture();
  });

  it("board: faqat yotoqxonadagi o'quvchilar; uxladi/uxlamadi belgisi", async () => {
    const b = await tutor().get("/api/dorm/board");
    expect(b.statusCode).toBe(200);
    expect(b.json().students.map((s: { fullName: string }) => s.fullName)).toEqual(["Ali Valiyev"]);
    expect(b.json().students[0]).toMatchObject({ room: "201", parentsLinked: 1 });
    expect(
      (
        await tutor().post("/api/dorm/mark", {
          studentId: f.ali.id,
          action: "uxladi",
          time: "22:15",
        })
      ).statusCode,
    ).toBe(200);
    const b2 = await tutor().get("/api/dorm/board");
    expect(b2.json().students[0]).toMatchObject({ status: "uxladi", sleep: "22:15" });
    expect(b2.json().totals).toMatchObject({ total: 1, slept: 1 });
  });

  it("uxlamadi — sabab majburiy; yotoqxonada bo'lmagan o'quvchi → 404", async () => {
    expect(
      (await tutor().post("/api/dorm/mark", { studentId: f.ali.id, action: "uxlamadi" }))
        .statusCode,
    ).toBe(400);
    expect(
      (await tutor().post("/api/dorm/mark", { studentId: f.home.id, action: "uxladi" })).statusCode,
    ).toBe(404);
  });

  it("turdi + darsga → har ota-onaga BITTA birlashgan xabar; ulanmagan ota-ona — jurnalda xato", async () => {
    const r1 = await tutor().post("/api/dorm/mark", {
      studentId: f.ali.id,
      action: "turdi",
      time: "06:30",
    });
    expect(r1.json().queued).toBe(0);
    const r2 = await tutor().post("/api/dorm/mark", {
      studentId: f.ali.id,
      action: "darsga",
      time: "08:00",
    });
    // 2 ota-ona: biri ulangan (ketadi), biri ulanmagan (ketmaydi — UI shuni aytadi)
    expect(r2.json()).toMatchObject({ queued: 1, notLinked: 1 });
    expect(r2.json().undoUntil).toBeTruthy();
    const logs = await prisma.notificationLog.findMany({ orderBy: { status: "asc" } });
    expect(logs).toHaveLength(2);
    expect(logs.map((l) => [l.status, l.error])).toEqual([
      ["kutilmoqda", null],
      ["xato", "Telegram ulanmagan"],
    ]);
    expect((logs[0].payload as { text: string }).text).toContain(
      "06:30 da turdi va 08:00 da darsga tushdi",
    );
    // Qayta belgilash ikkinchi xabar yaratmaydi
    await tutor().post("/api/dorm/mark", { studentId: f.ali.id, action: "darsga", time: "08:05" });
    expect(await prisma.notificationLog.count()).toBe(2);
  });

  it("ota-onalarning hech biri Telegramga ulanmagan — queued 0, bekor qilish oynasi yo'q", async () => {
    await prisma.studentParent.deleteMany({ where: { parentId: f.linked.id } });
    await tutor().post("/api/dorm/mark", { studentId: f.ali.id, action: "turdi", time: "06:30" });
    const r = await tutor().post("/api/dorm/mark", {
      studentId: f.ali.id,
      action: "darsga",
      time: "08:00",
    });
    expect(r.json()).toMatchObject({ queued: 0, notLinked: 1, undoUntil: null });
    const logs = await prisma.notificationLog.findMany();
    expect(logs.map((l) => [l.status, l.error])).toEqual([["xato", "Telegram ulanmagan"]]);
  });

  it("bekor qilish oynasida bekor qilinsa — xabar ketmaydi, jurnalda 'bekor'", async () => {
    await fixture(30).then((x) => (f = x));
    await tutor().post("/api/dorm/mark", { studentId: f.ali.id, action: "turdi", time: "06:30" });
    await tutor().post("/api/dorm/mark", { studentId: f.ali.id, action: "darsga", time: "08:00" });
    const u = await tutor().post("/api/dorm/undo", { studentId: f.ali.id, action: "darsga" });
    expect(u.statusCode).toBe(200);
    const statuses = (await prisma.notificationLog.findMany()).map((l) => l.status).sort();
    expect(statuses).toEqual(["bekor", "bekor"]);
    const claim = await bot("/api/internal/outbox/claim");
    expect(claim.json().items).toEqual([]);
  });

  it("1-dars davomati darsga tushishni yozadi va xabarni navbatga qo'yadi", async () => {
    // Davomat bugungi 1-dars → smena sanasi kecha. Turdi belgisini to'g'ridan-to'g'ri yozamiz
    const date = new Date(`${addDays(tashkentToday(), -1)}T00:00:00Z`);
    await prisma.dormLog.create({ data: { studentId: f.ali.id, date, wake: "06:40" } });
    const { applyFirstLesson } = await import("../src/lib/dorm-lesson");
    await prisma.$transaction((tx) =>
      applyFirstLesson(tx, tashkentToday(), [{ studentId: f.ali.id, status: "keldi" }]),
    );
    expect(await prisma.notificationLog.count({ where: { kind: "dorm" } })).toBe(2);
  });

  it("ruxsat: o'qituvchi, zavuch, ota-ona belgilay olmaydi", async () => {
    for (const role of ["oqituvchi", "zavuch", "oshpaz"] as const) {
      expect((await as(app, role).get("/api/dorm/board")).statusCode).toBe(403);
      expect(
        (await as(app, role).post("/api/dorm/mark", { studentId: f.ali.id, action: "uxladi" }))
          .statusCode,
      ).toBe(403);
    }
    const u = await prisma.user.create({ data: { fullName: "Ota", role: "otaona" } });
    await prisma.parent.update({ where: { id: f.linked.id }, data: { userId: u.id } });
    expect((await asUser(app, u.id).get("/api/dorm/board")).statusCode).toBe(403);
  });
});

describe("Bot ichki API: ulash va xabarlar navbati", () => {
  let f: Awaited<ReturnType<typeof fixture>>;
  beforeEach(async () => {
    f = await fixture();
  });

  it("kalitsiz yoki noto'g'ri kalit → 401", async () => {
    expect(
      (await bot("/api/internal/outbox/claim", {}, "wrong-secret-xxxxxxxxxxx")).statusCode,
    ).toBe(401);
    expect(
      (await app.inject({ method: "POST", url: "/api/internal/outbox/claim" })).statusCode,
    ).toBe(401);
  });

  it("bir martalik kod bilan ulash: kod bir marta ishlaydi", async () => {
    const r = await bot("/api/internal/telegram/link", { code: "abcd2345", chatId: "2002" });
    expect(r.json()).toEqual({ ok: true, fullName: "Ona Valiyeva", kind: "parent" });
    const p = await prisma.parent.findUnique({ where: { id: f.notLinked.id } });
    expect(p).toMatchObject({ telegramChatId: "2002", telegramLinked: true, telegramCode: null });
    expect(
      (await bot("/api/internal/telegram/link", { code: "ABCD2345", chatId: "3003" })).json(),
    ).toEqual({ ok: false });
  });

  it("claim → yuborildi; xato → qayta urinish; 5 urinishdan keyin 'xato'; jurnaldan qayta yuborish", async () => {
    await tutor().post("/api/dorm/mark", { studentId: f.ali.id, action: "turdi", time: "06:30" });
    await tutor().post("/api/dorm/mark", { studentId: f.ali.id, action: "darsga", time: "08:00" });
    const c = await bot("/api/internal/outbox/claim");
    expect(c.json().items).toEqual([expect.objectContaining({ chatId: "1001" })]);
    // Ikkinchi claim — lease tufayli bo'sh (ikki marta yuborilmaydi)
    expect((await bot("/api/internal/outbox/claim")).json().items).toEqual([]);
    const id = c.json().items[0].id;
    expect((await bot(`/api/internal/outbox/${id}/result`, { ok: true })).json()).toEqual({
      status: "yetkazildi",
    });

    // Ulanmagan ota-ona: ulangach jurnaldan qayta yuboriladi
    const failed = await prisma.notificationLog.findFirstOrThrow({ where: { status: "xato" } });
    expect((await tutor().post(`/api/dorm/messages/${failed.id}/retry`, {})).statusCode).toBe(409);
    await bot("/api/internal/telegram/link", { code: "ABCD2345", chatId: "2002" });
    expect((await tutor().post(`/api/dorm/messages/${failed.id}/retry`, {})).statusCode).toBe(200);
    const again = await bot("/api/internal/outbox/claim");
    expect(again.json().items).toEqual([expect.objectContaining({ chatId: "2002" })]);
    await prisma.notificationLog.update({ where: { id: failed.id }, data: { attempts: 5 } });
    expect(
      (
        await bot(`/api/internal/outbox/${failed.id}/result`, { ok: false, error: "blocked" })
      ).json(),
    ).toEqual({
      status: "xato",
    });
    const j = await tutor().get("/api/dorm/messages");
    expect(
      j
        .json()
        .items.map((x: { status: string }) => x.status)
        .sort(),
    ).toEqual(["xato", "yetkazildi"]);
  });
});

describe("Smenalar", () => {
  beforeEach(async () => {
    await fixture();
  });
  it("direktor smena tuzadi, tarbiyachi ko'radi, lekin o'zgartira olmaydi", async () => {
    const d = tashkentToday();
    const body = { date: d, group: "ogil", dutyName: "Sardor aka", assistantName: "Javlon" };
    expect((await as(app, "direktor").put("/api/dorm/shifts", body)).statusCode).toBe(200);
    expect((await tutor().put("/api/dorm/shifts", body)).statusCode).toBe(403);
    const r = await tutor().get(`/api/dorm/shifts?from=${d}`);
    expect(r.json().items).toEqual([
      expect.objectContaining({ dutyName: "Sardor aka", group: "ogil" }),
    ]);
  });
});

describe("Telegram sinov rejimi: faqat sinov raqamlariga", () => {
  const keep = { ...process.env };
  beforeEach(async () => {
    await fixture(); // ulangan ota-ona: +998901112233 → chat 1001
    delete process.env.TELEGRAM_DELIVERY; // standart — sinov rejimi
  });
  afterAll(() => {
    process.env.TELEGRAM_DELIVERY = keep.TELEGRAM_DELIVERY;
    if (keep.TELEGRAM_TEST_PHONES === undefined) delete process.env.TELEGRAM_TEST_PHONES;
  });

  const queue = (chatId: string) =>
    prisma.notificationLog.create({
      data: {
        kind: "menu",
        recipient: chatId,
        payload: { text: "Sinov" },
        status: "navbatda",
        sendAfter: new Date(Date.now() - 1000),
      },
    });

  it("raqam berilmasa — hech kimga yuborilmaydi, xabar 'xato: sinov rejimi' bo'lib qoladi", async () => {
    delete process.env.TELEGRAM_TEST_PHONES;
    const m = await queue("1001");
    expect((await bot("/api/internal/outbox/claim")).json().items).toEqual([]);
    const after = await prisma.notificationLog.findUniqueOrThrow({ where: { id: m.id } });
    expect(after).toMatchObject({ status: "xato", error: TEST_MODE_ERROR, attempts: 0 });
    // Keyingi aylanishda ham olinmaydi
    expect((await bot("/api/internal/outbox/claim")).json().items).toEqual([]);
  });

  it("faqat sinov raqamli ota-ona chatiga; boshqalar ushlab qolinadi; 'all' — hammaga", async () => {
    process.env.TELEGRAM_TEST_PHONES = "+998 90 111 22 33"; // f.linked (chat 1001)
    const ok = await queue("1001");
    const other = await queue("9999");
    const c = await bot("/api/internal/outbox/claim");
    expect(c.json().items).toEqual([expect.objectContaining({ id: ok.id, chatId: "1001" })]);
    expect(
      (await prisma.notificationLog.findUniqueOrThrow({ where: { id: other.id } })).error,
    ).toBe(TEST_MODE_ERROR);

    process.env.TELEGRAM_DELIVERY = "all";
    const later = await queue("9999");
    expect((await bot("/api/internal/outbox/claim")).json().items).toEqual([
      expect.objectContaining({ id: later.id }),
    ]);
  });
});
