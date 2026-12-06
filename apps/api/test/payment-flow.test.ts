import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import {
  dueDateOf,
  isDue,
  luhnValid,
  monthStatus,
  reminderKindFor,
  tashkentToday,
} from "@toshbekov/shared";
import { buildApp } from "../src/app";
import { prisma } from "../src/db";
import { decodeReceipt, runPaymentReminders } from "../src/modules/payment-flow/routes";
import { as, asUser, mkStudent, resetDb, type TestApp } from "./helpers";

let app: TestApp;
beforeAll(async () => {
  app = await buildApp({ logger: false });
});
afterAll(async () => {
  await app.close();
  await prisma.$disconnect();
});

const CARD = "4111 1111 1111 1111"; // Luhn bo'yicha to'g'ri sinov raqami
const DETAILS = { cardNumber: CARD, cardHolder: "TOSHBEKOV SCHOOL MCHJ", bank: "Kapitalbank" };
const PNG = Buffer.concat([
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
  Buffer.alloc(64, 1),
]).toString("base64");
const TODAY = tashkentToday();
const MONTH = TODAY.slice(0, 7);
const admin = () => as(app, "admin");

/** Ikki oila: Ali (ota — ulangan, ona — ulanmagan) va boshqa oila (Vali) */
async function families() {
  const ali = await mkStudent({ fullName: "Ali Valiyev", gender: "ogil" });
  const other = await mkStudent({ fullName: "Boshqa Bola", gender: "ogil" });
  const mk = async (name: string, phone: string, chat: string | null, studentId: string) => {
    const user = await prisma.user.create({ data: { fullName: name, role: "otaona", phone } });
    const parent = await prisma.parent.create({
      data: {
        fullName: name,
        phone,
        userId: user.id,
        telegramChatId: chat,
        telegramLinked: !!chat,
      },
    });
    await prisma.studentParent.create({ data: { studentId, parentId: parent.id } });
    return { user, parent };
  };
  const ota = await mk("Ota Valiyev", "+998901110001", "7001", ali.id);
  const ona = await mk("Ona Valiyeva", "+998901110002", null, ali.id);
  const begona = await mk("Begona Ota", "+998901110003", "7003", other.id);
  return { ali, other, ota, ona, begona };
}
type F = Awaited<ReturnType<typeof families>>;
const claim = (f: F, extra: Record<string, unknown> = {}) =>
  asUser(app, f.ota.user.id).post("/api/payment-claims", {
    studentId: f.ali.id,
    month: MONTH,
    amount: 1_200_000,
    paidOn: TODAY,
    ...extra,
  });

describe("Sof funksiyalar: muddat va eslatma oynalari", () => {
  it("Luhn, to'lov kuni bo'yicha holat va qarz", () => {
    expect(luhnValid("4111111111111111")).toBe(true);
    expect(luhnValid("4111111111111112")).toBe(false);
    expect(dueDateOf("2026-12", 10)).toBe("2026-12-10");
    expect(dueDateOf("2026-12", null)).toBe("2026-12-05");
    expect(monthStatus(100, 0, "2026-12", "2026-12-08", 10)).toBe("kutilmoqda");
    expect(monthStatus(100, 0, "2026-12", "2026-12-11", 10)).toBe("qarz");
    expect(monthStatus(100, 0, "2026-12", "2026-12-06")).toBe("qarz");
    expect(isDue("2026-12", "2026-12-10", 10)).toBe(false);
    expect(isDue("2026-12", "2026-12-11", 10)).toBe(true);
  });

  it("eslatma turlari: 3 kun oldin, muddat kuni, 1 va 7 kun kechikish, keyin hech biri", () => {
    const k = (d: string) => reminderKindFor(d, "2026-12", 10);
    expect(k("2026-12-06")).toBeNull();
    expect(k("2026-12-07")).toBe("oldin3");
    expect(k("2026-12-09")).toBe("oldin3");
    expect(k("2026-12-10")).toBe("kuni");
    expect(k("2026-12-11")).toBe("kechikdi");
    expect(k("2026-12-16")).toBe("kechikdi");
    expect(k("2026-12-17")).toBe("kechikdi7");
    expect(k("2027-01-08")).toBe("kechikdi7");
    expect(k("2027-01-09")).toBeNull();
    // To'lov kuni 2 — "3 kun oldin" o'tgan oyga to'g'ri keladi
    expect(reminderKindFor("2026-11-29", "2026-12", 2)).toBe("oldin3");
  });

  it("chek: haqiqiy turi baytlardan tekshiriladi, hajm chegarasi", () => {
    expect(decodeReceipt({ mime: "image/png", data: PNG }).length).toBe(72);
    const fake = Buffer.from("<html>salom</html>").toString("base64");
    expect(() => decodeReceipt({ mime: "image/png", data: fake })).toThrow();
    expect(() => decodeReceipt({ mime: "image/jpeg", data: PNG })).toThrow();
    const big = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff]), Buffer.alloc(2 * 1024 * 1024)]);
    expect(() => decodeReceipt({ mime: "image/jpeg", data: big.toString("base64") })).toThrow();
    expect(() => decodeReceipt({ mime: "image/png", data: "@@@" })).toThrow();
  });
});

describe("Maktab rekvizitlari", () => {
  beforeEach(resetDb);

  it("buxgalter saqlaydi (audit — faqat oxirgi 4 raqam); ota-ona ko'radi; noto'g'ri karta → 400", async () => {
    expect((await as(app, "otaona").get("/api/finance/payment-details")).json()).toEqual({
      details: null,
      updatedAt: null,
    });
    const r = await admin().put("/api/finance/payment-details", { ...DETAILS, accountNumber: "" });
    expect(r.statusCode).toBe(200);
    expect(r.json().details).toEqual({
      cardNumber: "4111111111111111",
      cardHolder: "TOSHBEKOV SCHOOL MCHJ",
      bank: "Kapitalbank",
    });
    const log = await prisma.auditLog.findFirstOrThrow({
      where: { action: "payment_details.update" },
    });
    expect(log.details).toMatchObject({ card: "•••• 1111" });
    expect(JSON.stringify(log)).not.toContain("4111111111111111");
    expect((await as(app, "otaona").get("/api/finance/payment-details")).json().details.bank).toBe(
      "Kapitalbank",
    );
    const bad = await admin().put("/api/finance/payment-details", {
      ...DETAILS,
      cardNumber: "4111 1111 1111 1112",
    });
    expect(bad.statusCode).toBe(400);
    expect(bad.json().error.details.cardNumber).toContain("noto'g'ri");
  });

  it("bo'sh forma: har maydon uchun «kiriting» xabari", async () => {
    const r = await admin().put("/api/finance/payment-details", {
      cardNumber: "",
      cardHolder: " ",
      bank: "",
    });
    expect(r.statusCode).toBe(400);
    expect(r.json().error.details).toMatchObject({
      cardNumber: "Karta raqamini kiriting",
      cardHolder: "Karta egasini kiriting",
      bank: "Bank nomini kiriting",
    });
  });

  it("ruxsat: tahrirlash faqat direktor va buxgalter; ko'rish — ular va ota-ona", async () => {
    for (const role of ["otaona", "zavuch", "oqituvchi", "oquvchi", "tarbiyachi"] as const)
      expect((await as(app, role).put("/api/finance/payment-details", DETAILS)).statusCode).toBe(
        403,
      );
    expect(
      (await as(app, "direktor").put("/api/finance/payment-details", DETAILS)).statusCode,
    ).toBe(200);
    for (const role of [
      "oquvchi",
      "oqituvchi",
      "tarbiyachi",
      "psixolog",
      "oshpaz",
      "zavuch",
    ] as const)
      expect((await as(app, role).get("/api/finance/payment-details")).statusCode).toBe(403);
  });
});

describe("O'quvchining to'lov kuni", () => {
  beforeEach(resetDb);

  it("buxgalter kiritadi; profil moliyasida ko'rinadi; 29 → 400; zavuch → 403; audit", async () => {
    const s = await mkStudent({ fullName: "Ali Valiyev", gender: "ogil" });
    expect(
      (await admin().put(`/api/students/${s.id}/payment-due-day`, { day: 15 })).statusCode,
    ).toBe(200);
    const fin = (await admin().get(`/api/students/${s.id}/finance`)).json();
    expect(fin).toMatchObject({ dueDay: 15, effectiveDueDay: 15 });
    expect(
      (await admin().put(`/api/students/${s.id}/payment-due-day`, { day: 29 })).statusCode,
    ).toBe(400);
    expect(
      (await as(app, "zavuch").put(`/api/students/${s.id}/payment-due-day`, { day: 3 })).statusCode,
    ).toBe(403);
    await admin().put(`/api/students/${s.id}/payment-due-day`, { day: null });
    expect((await admin().get(`/api/students/${s.id}/finance`)).json()).toMatchObject({
      dueDay: null,
      effectiveDueDay: 5,
    });
    expect(await prisma.auditLog.count({ where: { action: "student.payment_due_day" } })).toBe(2);
  });
});

describe("Ota-ona: «To'lov qildim» arizasi", () => {
  let f: F;
  beforeEach(async () => {
    await resetDb();
    f = await families();
  });

  it("chek bilan ariza; bitta oy uchun ikkinchisi → 409; audit karta ma'lumotisiz", async () => {
    const r = await claim(f, { receipt: { mime: "image/png", data: PNG }, note: "Click orqali" });
    expect(r.statusCode).toBe(201);
    expect(r.json()).toMatchObject({ status: "kutilmoqda", hasReceipt: true, amount: 1_200_000 });
    expect((await claim(f)).statusCode).toBe(409);
    // Ikkinchi ota-ona ham shu oy uchun yubora olmaydi (bitta kutilayotgan ariza)
    const ona = await asUser(app, f.ona.user.id).post("/api/payment-claims", {
      studentId: f.ali.id,
      month: MONTH,
      amount: 1000,
      paidOn: TODAY,
    });
    expect(ona.statusCode).toBe(409);
    const log = await prisma.auditLog.findFirstOrThrow({
      where: { action: "payment.claim.create" },
    });
    expect(log.details).toEqual({ month: MONTH, amount: 1_200_000, receipt: true });
  });

  it("validatsiya: kelajak sana, 60 kundan eski, soxta chek, summa chegarasi, oy oralig'i", async () => {
    const d = (n: number) => {
      const x = new Date(`${TODAY}T00:00:00Z`);
      x.setUTCDate(x.getUTCDate() + n);
      return x.toISOString().slice(0, 10);
    };
    expect((await claim(f, { paidOn: d(1) })).json().error.details.paidOn).toContain("kelajak");
    expect((await claim(f, { paidOn: d(-61) })).json().error.details.paidOn).toContain("60");
    const fake = Buffer.from("not an image at all").toString("base64");
    expect(
      (await claim(f, { receipt: { mime: "image/png", data: fake } })).json().error.details.receipt,
    ).toContain("JPG, PNG yoki WEBP");
    expect((await claim(f, { receipt: { mime: "application/pdf", data: PNG } })).statusCode).toBe(
      400,
    );
    expect((await claim(f, { amount: 500 })).statusCode).toBe(400);
    expect((await claim(f, { amount: 60_000_000 })).statusCode).toBe(400);
    expect((await claim(f, { month: "2020-01" })).json().error.details.month).toBeTruthy();
    expect(await prisma.paymentClaim.count()).toBe(0);
  });

  it("faqat o'z farzandi: boshqa oilaning bolasi → 404; ota-ona bo'lmagan rollar → 403", async () => {
    const r = await asUser(app, f.begona.user.id).post("/api/payment-claims", {
      studentId: f.ali.id,
      month: MONTH,
      amount: 1000,
      paidOn: TODAY,
    });
    expect(r.statusCode).toBe(404);
    for (const role of ["oquvchi", "oqituvchi", "tarbiyachi", "admin", "direktor"] as const)
      expect(
        (
          await as(app, role).post("/api/payment-claims", {
            studentId: f.ali.id,
            month: MONTH,
            amount: 1000,
            paidOn: TODAY,
          })
        ).statusCode,
      ).toBe(403);
  });

  it("ro'yxat va chek: o'z oilasi ko'radi, begona → 404, ustoz/o'quvchi/tarbiyachi → 403", async () => {
    const c = (await claim(f, { receipt: { mime: "image/png", data: PNG } })).json();
    const own = await asUser(app, f.ona.user.id).get(`/api/payment-claims?studentId=${f.ali.id}`);
    expect(own.json().items.map((x: { id: string }) => x.id)).toEqual([c.id]);
    expect(
      (await asUser(app, f.begona.user.id).get(`/api/payment-claims?studentId=${f.ali.id}`))
        .statusCode,
    ).toBe(404);
    // Ota-ona studentId'siz (hammasini) so'ray olmaydi
    expect((await asUser(app, f.ota.user.id).get("/api/payment-claims")).statusCode).toBe(403);

    const rec = await asUser(app, f.ota.user.id).get(`/api/payment-claims/${c.id}/receipt`);
    expect(rec.statusCode).toBe(200);
    expect(rec.headers["content-type"]).toBe("image/png");
    expect(rec.headers["x-content-type-options"]).toBe("nosniff");
    expect(rec.headers["cache-control"]).toContain("no-store");
    expect(rec.rawPayload.length).toBe(72);
    expect(
      (await asUser(app, f.begona.user.id).get(`/api/payment-claims/${c.id}/receipt`)).statusCode,
    ).toBe(404);
    expect((await admin().get(`/api/payment-claims/${c.id}/receipt`)).statusCode).toBe(200);
    for (const role of ["oqituvchi", "oquvchi", "tarbiyachi", "psixolog", "zavuch"] as const) {
      expect((await as(app, role).get(`/api/payment-claims/${c.id}/receipt`)).statusCode).toBe(403);
      expect((await as(app, role).get("/api/payment-claims")).statusCode).toBe(403);
    }
    expect((await admin().get("/api/payment-claims")).json().items).toHaveLength(1);
  });
});

describe("Buxgalter: tasdiqlash va rad etish", () => {
  let f: F;
  beforeEach(async () => {
    await resetDb();
    await prisma.notificationLog.deleteMany();
    f = await families();
    await prisma.tuitionPlan.create({
      data: { studentId: f.ali.id, month: MONTH, amount: 2_400_000 },
    });
  });

  it("tasdiqlansa: to'lov yoziladi, qarz kamayadi, audit, ulangan ota-onaga Telegram; qayta → 409", async () => {
    const c = (await claim(f)).json();
    const r = await admin().post(`/api/payment-claims/${c.id}/approve`, {});
    expect(r.statusCode).toBe(200);
    expect(r.json().status).toBe("tasdiqlandi");
    const pay = await prisma.payment.findFirstOrThrow({ where: { studentId: f.ali.id } });
    expect(pay).toMatchObject({ amount: 1_200_000, month: MONTH, method: "otkazma" });
    const fin = (await asUser(app, f.ota.user.id).get(`/api/students/${f.ali.id}/finance`)).json();
    expect(fin.months[0]).toMatchObject({ planned: 2_400_000, paid: 1_200_000 });
    const msg = await prisma.notificationLog.findFirstOrThrow({ where: { kind: "payment" } });
    expect(msg.recipient).toBe("7001");
    expect((msg.payload as { text: string }).text).toContain("tasdiqlandi");
    expect(await prisma.auditLog.count({ where: { action: "payment.claim.approve" } })).toBe(1);
    expect((await admin().post(`/api/payment-claims/${c.id}/approve`, {})).statusCode).toBe(409);
    expect(
      (await admin().post(`/api/payment-claims/${c.id}/reject`, { reason: "kech" })).statusCode,
    ).toBe(409);
    expect(await prisma.payment.count()).toBe(1);
  });

  it("tasdiqlangan arizadan yozilgan to'lov o'chirilsa — ariza «bekor qilindi», audit, qarz qaytadi", async () => {
    const c = (await claim(f)).json();
    await admin().post(`/api/payment-claims/${c.id}/approve`, {});
    const pay = await prisma.payment.findFirstOrThrow({ where: { studentId: f.ali.id } });
    expect((await admin().del(`/api/finance/payments/${pay.id}`)).statusCode).toBe(204);
    const after = await prisma.paymentClaim.findUniqueOrThrow({ where: { id: c.id } });
    expect(after).toMatchObject({
      status: "bekor_qilindi",
      paymentId: null,
      rejectReason: "To'lov buxgalteriyada o'chirildi",
    });
    const log = await prisma.auditLog.findFirstOrThrow({
      where: { action: "payment.claim.cancel" },
    });
    expect(log.details).toMatchObject({ paymentId: pay.id, month: MONTH, amount: 1_200_000 });
    expect(await prisma.auditLog.count({ where: { action: "payment.delete" } })).toBe(1);
    const fin = (await asUser(app, f.ota.user.id).get(`/api/students/${f.ali.id}/finance`)).json();
    expect(fin.months[0]).toMatchObject({ planned: 2_400_000, paid: 0 });
    // Ota-ona ro'yxatida «Bekor qilindi»; shu oy uchun yangi ariza yuborsa bo'ladi
    const mine = (
      await asUser(app, f.ota.user.id).get(`/api/payment-claims?studentId=${f.ali.id}`)
    ).json();
    expect(mine.items[0].status).toBe("bekor_qilindi");
    expect((await claim(f)).statusCode).toBe(201);
    expect(
      (await admin().get("/api/payment-claims?status=bekor_qilindi")).json().items,
    ).toHaveLength(1);
  });

  it("bir vaqtda ikki marta bosilsa ham — bitta to'lov", async () => {
    const c = (await claim(f)).json();
    const res = await Promise.all([
      admin().post(`/api/payment-claims/${c.id}/approve`, {}),
      as(app, "direktor").post(`/api/payment-claims/${c.id}/approve`, {}),
    ]);
    expect(res.map((x) => x.statusCode).sort()).toEqual([200, 409]);
    expect(await prisma.payment.count()).toBe(1);
  });

  it("rad etish: sabab majburiy; sababi bilan xabar; keyin yangi ariza yuborsa bo'ladi", async () => {
    const c = (await claim(f)).json();
    expect((await admin().post(`/api/payment-claims/${c.id}/reject`, {})).statusCode).toBe(400);
    const r = await admin().post(`/api/payment-claims/${c.id}/reject`, {
      reason: "Chekdagi summa mos emas",
    });
    expect(r.json()).toMatchObject({
      status: "rad_etildi",
      rejectReason: "Chekdagi summa mos emas",
    });
    const msg = await prisma.notificationLog.findFirstOrThrow({ where: { kind: "payment" } });
    expect((msg.payload as { text: string }).text).toContain("Chekdagi summa mos emas");
    expect(await prisma.payment.count()).toBe(0);
    expect((await claim(f)).statusCode).toBe(201);
  });

  it("ruxsat: zavuch, ota-ona, ustoz tasdiqlay olmaydi; yo'q ariza → 404", async () => {
    const c = (await claim(f)).json();
    for (const role of ["zavuch", "otaona", "oqituvchi"] as const)
      expect((await as(app, role).post(`/api/payment-claims/${c.id}/approve`, {})).statusCode).toBe(
        403,
      );
    expect(
      (await admin().post("/api/payment-claims/00000000-0000-4000-8000-000000000000/approve", {}))
        .statusCode,
    ).toBe(404);
  });
});

describe("To'lov eslatmalari", () => {
  let f: F;
  // Toshkent 10:00 = 05:00 UTC
  const at = (d: string, hhmm = "05:00") => new Date(`${d}T${hhmm}:00Z`);
  beforeEach(async () => {
    await resetDb();
    await prisma.notificationLog.deleteMany();
    f = await families();
    await prisma.student.update({ where: { id: f.ali.id }, data: { paymentDueDay: 10 } });
    // Faqat bitta oila: boshqa bolaning ota-onasi uzib qo'yiladi (unga ham to'g'ri eslatma ketardi)
    await prisma.studentParent.deleteMany({ where: { studentId: f.other.id } });
    await prisma.tuitionPlan.create({
      data: { studentId: f.ali.id, month: "2027-03", amount: 2_400_000 },
    });
  });
  const reminders = () => prisma.notificationLog.findMany({ where: { kind: "payment" } });

  it("3 kun oldin — faqat ulangan ota-onaga, bir marta; 09:00 dan oldin yuborilmaydi", async () => {
    expect(await runPaymentReminders(at("2027-03-07", "03:00"))).toBe(0); // 08:00 Toshkent
    expect(await runPaymentReminders(at("2027-03-07"))).toBe(1);
    expect(await runPaymentReminders(at("2027-03-07", "09:00"))).toBe(0);
    expect(await runPaymentReminders(at("2027-03-08"))).toBe(0); // shu oyna — takror yo'q
    const [m] = await reminders();
    expect(m.recipient).toBe("7001");
    expect((m.payload as { text: string }).text).toContain("To'lov muddati — 10.03.2027");
    expect((m.payload as { text: string }).text).toContain("2 400 000 so'm");
  });

  it("09:00 — Toshkent vaqti bo'yicha (server UTC'da bo'lsa ham): 08:59 da yo'q, 09:00 da bor", async () => {
    const tz = process.env.TZ;
    process.env.TZ = "UTC";
    try {
      expect(await runPaymentReminders(new Date("2027-03-07T03:59:00Z"))).toBe(0); // 08:59 Toshkent
      expect(await runPaymentReminders(new Date("2027-03-07T04:00:00Z"))).toBe(1); // 09:00 Toshkent
    } finally {
      process.env.TZ = tz;
    }
  });

  it("muddat kuni va kechikish — har biri bir marta; qarz qolgan summa bo'yicha", async () => {
    await prisma.payment.create({
      data: {
        studentId: f.ali.id,
        month: "2027-03",
        amount: 400_000,
        method: "naqd",
        paidAt: new Date(),
      },
    });
    expect(await runPaymentReminders(at("2027-03-10"))).toBe(1);
    expect(await runPaymentReminders(at("2027-03-11"))).toBe(1);
    expect(await runPaymentReminders(at("2027-03-12"))).toBe(0);
    expect(await runPaymentReminders(at("2027-03-17"))).toBe(1);
    await runPaymentReminders(at("2027-04-20")); // mart uchun oyna yopilgan (aprel — o'z rejasi bo'yicha)
    const texts = (await reminders())
      .map((m) => (m.payload as { text: string }).text)
      .filter((t) => t.includes("2027-03 oyi"));
    expect(texts).toHaveLength(3);
    expect(texts.every((t) => t.includes("2 000 000 so'm"))).toBe(true);
  });

  it("to'langan oy yoki tasdiq kutayotgan ariza bo'lsa — eslatma yo'q", async () => {
    await prisma.paymentClaim.create({
      data: {
        studentId: f.ali.id,
        parentId: f.ota.parent.id,
        month: "2027-03",
        amount: 2_400_000,
        paidOn: new Date("2027-03-06T00:00:00Z"),
      },
    });
    expect(await runPaymentReminders(at("2027-03-07"))).toBe(0);
    await prisma.paymentClaim.deleteMany();
    await prisma.payment.create({
      data: {
        studentId: f.ali.id,
        month: "2027-03",
        amount: 2_400_000,
        method: "naqd",
        paidAt: new Date(),
      },
    });
    expect(await runPaymentReminders(at("2027-03-10"))).toBe(0);
  });
});
