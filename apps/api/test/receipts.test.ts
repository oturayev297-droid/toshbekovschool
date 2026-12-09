import { inflateSync } from "node:zlib";
import ExcelJS from "exceljs";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { ROLES, tashkentToday } from "@toshbekov/shared";
import { buildApp } from "../src/app";
import { prisma } from "../src/db";
import { resetRateLimit } from "../src/lib/rate-limit";
import { PUBLIC_RECEIPT_LIMIT } from "../src/modules/receipts/routes";
import { as, asUser, mkStudent, resetDb, type TestApp } from "./helpers";

let app: TestApp;
beforeAll(async () => {
  app = await buildApp({ logger: false });
});
afterAll(async () => {
  await app.close();
  await prisma.$disconnect();
});

const TODAY = tashkentToday();
const MONTH = TODAY.slice(0, 7);
const admin = () => as(app, "admin");

/** Ikki oila: G'ayrat (o'zbekcha harflar bilan) va boshqa oila */
async function fixture() {
  const cls = await prisma.schoolClass.create({ data: { grade: 7, letter: "A" } });
  const ali = await mkStudent({ fullName: "Gʻayrat Oʻrinboyev", gender: "ogil", classId: cls.id });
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
  const ota = await mk("Ota Oʻrinboyev", "+998901110001", "7001", ali.id);
  const begona = await mk("Begona Ota", "+998901110003", "7003", other.id);
  await prisma.user.create({ data: { fullName: "Buxgalter Karimova", role: "admin" } });
  return { cls, ali, other, ota, begona };
}
type F = Awaited<ReturnType<typeof fixture>>;
let f: F;
beforeEach(async () => {
  await resetDb();
  resetRateLimit();
  f = await fixture();
});

const pay = async (studentId: string, amount = 1_500_000, method = "naqd") => {
  const r = await admin().post("/api/finance/payments", {
    studentId,
    month: MONTH,
    amount,
    method,
    paidAt: TODAY,
  });
  expect(r.statusCode).toBe(201);
  return r.json().id as string;
};
const receiptOf = async (paymentId: string) =>
  prisma.issuedReceipt.findUniqueOrThrow({ where: { paymentId } });

describe("Kvitansiya: yaratish, raqam, ko'rinish", () => {
  it("qo'lda to'lov → ketma-ket takrorlanmas raqam, snapshot, ro'yxatda receiptId", async () => {
    const p1 = await pay(f.ali.id);
    const p2 = await pay(f.other.id, 900_000, "karta");
    const [r1, r2] = [await receiptOf(p1), await receiptOf(p2)];
    expect(r2.number).toBe(r1.number + 1);
    const v = (await admin().get(`/api/receipts/${r1.id}`)).json();
    expect(v).toMatchObject({
      number: `KV-${String(r1.number).padStart(6, "0")}`,
      schoolName: "ToshbekovSchool",
      status: "haqiqiy",
      studentName: "Gʻayrat Oʻrinboyev",
      className: "7-A",
      month: MONTH,
      amount: 1_500_000,
      method: "naqd",
      receivedBy: "Buxgalter Karimova",
    });
    expect(v.verifyUrl).toBe(`http://localhost:3000/k/${r1.token}`);
    const list = (await admin().get(`/api/finance/payments?month=${MONTH}`)).json();
    expect(list.items.map((i: { receiptId: string }) => i.receiptId).sort()).toEqual(
      [r1.id, r2.id].sort(),
    );
  });

  it("QR manzili WEB_URL dan olinadi (domen o'zgarsa token o'sha — havola yangilanadi)", async () => {
    const r = await receiptOf(await pay(f.ali.id));
    process.env.WEB_URL = "https://maktab.uz/";
    try {
      expect((await admin().get(`/api/receipts/${r.id}`)).json().verifyUrl).toBe(
        `https://maktab.uz/k/${r.token}`,
      );
    } finally {
      delete process.env.WEB_URL;
    }
  });

  it("eski to'lov (kvitansiyasiz) — ro'yxat ochilganda kvitansiya yaratiladi", async () => {
    const p = await prisma.payment.create({
      data: { studentId: f.ali.id, month: MONTH, amount: 500, method: "naqd", paidAt: new Date() },
    });
    const fin = (await asUser(app, f.ota.user.id).get(`/api/students/${f.ali.id}/finance`)).json();
    const r = await receiptOf(p.id);
    expect(fin.payments.find((x: { id: string }) => x.id === p.id).receiptId).toBe(r.id);
  });

  it("to'lov o'chirilsa — kvitansiya qoladi, «bekor qilingan» (ommaviy sahifada ham)", async () => {
    const p = await pay(f.ali.id);
    const r = await receiptOf(p);
    expect((await admin().del(`/api/finance/payments/${p}`)).statusCode).toBe(204);
    const v = (await admin().get(`/api/receipts/${r.id}`)).json();
    expect(v.status).toBe("bekor_qilingan");
    expect(v.cancelReason).toBe("to'lov yozuvi moliya bo'limida o'chirildi");
    expect((await as(app, null).get(`/api/public/receipts/${r.token}`)).json().status).toBe(
      "bekor_qilingan",
    );
    const pdf = await admin().get(`/api/receipts/${r.id}/pdf`);
    expect(pdf.statusCode).toBe(200);
  });

  it("ota-ona arizasi tasdiqlansa — kvitansiya va Telegram xabarida kirish sahifasi havolasi", async () => {
    const c = await asUser(app, f.ota.user.id).post("/api/payment-claims", {
      studentId: f.ali.id,
      month: MONTH,
      amount: 1_200_000,
      paidOn: TODAY,
    });
    expect(c.statusCode).toBe(201);
    const a = await admin().post(`/api/payment-claims/${c.json().id}/approve`, {});
    expect(a.statusCode).toBe(200);
    const pay = await prisma.payment.findFirstOrThrow({ where: { studentId: f.ali.id } });
    const r = await receiptOf(pay.id);
    expect(r.receivedBy).toBe("Buxgalter Karimova");
    const msg = await prisma.notificationLog.findFirstOrThrow({
      where: { kind: "payment", recipient: "7001" },
      orderBy: { createdAt: "desc" },
    });
    const text = (msg.payload as { text: string }).text;
    expect(text).toContain(`http://localhost:3000/ota-ona/kvitansiya/${r.id}`);
    // Xabarda ommaviy QR tokeni yo'q
    expect(text).not.toContain(r.token);
  });
});

describe("Kvitansiya: ruxsatlar (9 rol), boshqa farzand — 404", () => {
  it("direktor/buxgalter — 200; o'z farzandi ota-onasi — 200; boshqa ota-ona — 404; qolganlar — 403", async () => {
    const r = await receiptOf(await pay(f.ali.id));
    for (const role of ROLES) {
      const res = await as(app, role).get(`/api/receipts/${r.id}`);
      const expected = role === "direktor" || role === "admin" ? 200 : role === "otaona" ? -1 : 403;
      if (expected !== -1) expect({ role, s: res.statusCode }).toEqual({ role, s: expected });
    }
    expect((await asUser(app, f.ota.user.id).get(`/api/receipts/${r.id}`)).statusCode).toBe(200);
    expect((await asUser(app, f.ota.user.id).get(`/api/receipts/${r.id}/pdf`)).statusCode).toBe(
      200,
    );
    const foreign = await asUser(app, f.begona.user.id).get(`/api/receipts/${r.id}`);
    expect(foreign.statusCode).toBe(404);
    expect((await asUser(app, f.begona.user.id).get(`/api/receipts/${r.id}/pdf`)).statusCode).toBe(
      404,
    );
    // Mavjud bo'lmagan id ham xuddi shunday 404 — mavjudligi bilinmaydi
    const none = await asUser(app, f.begona.user.id).get(
      "/api/receipts/00000000-0000-4000-8000-000000000000",
    );
    expect(none.statusCode).toBe(404);
    expect(foreign.json().error.message).toBe(none.json().error.message);
    expect((await as(app, null).get(`/api/receipts/${r.id}`)).statusCode).toBe(401);
  });
});

describe("Ommaviy QR sahifasi", () => {
  it("faqat raqam, sana, summa, maktab, holat — shaxsiy ma'lumot yo'q; login talab qilinmaydi", async () => {
    const r = await receiptOf(await pay(f.ali.id));
    const res = await as(app, null).get(`/api/public/receipts/${r.token}`);
    expect(res.statusCode).toBe(200);
    expect(res.headers["cache-control"]).toBe("no-store");
    expect(res.headers["x-robots-tag"]).toMatch(/noindex/);
    const body = res.json();
    expect(Object.keys(body).sort()).toEqual(["amount", "date", "number", "schoolName", "status"]);
    expect(body).toEqual({
      number: `KV-${String(r.number).padStart(6, "0")}`,
      date: TODAY,
      amount: 1_500_000,
      schoolName: "ToshbekovSchool",
      status: "haqiqiy",
    });
    const raw = res.body;
    for (const secret of ["Gʻayrat", "Oʻrinboyev", "7-A", "+99890", "Buxgalter", r.id, f.ali.id])
      expect(raw).not.toContain(secret);
  });

  it("token taxmin qilinmaydi: 256 bit tasodifiy, raqamdan hosil qilinmaydi; noto'g'ri token — 404", async () => {
    const ids = await Promise.all([1, 2, 3, 4].map(() => pay(f.ali.id, 1000)));
    const rs = await Promise.all(ids.map(receiptOf));
    for (const r of rs) {
      expect(r.token).toMatch(/^[A-Za-z0-9_-]{43}$/);
      expect(Buffer.from(r.token, "base64url")).toHaveLength(32);
    }
    expect(new Set(rs.map((r) => r.token)).size).toBe(4);
    // Ketma-ket kvitansiyalar tokenlari o'xshamaydi (umumiy prefiks yo'q)
    const prefix = (a: string, b: string) => {
      let i = 0;
      while (i < a.length && a[i] === b[i]) i++;
      return i;
    };
    expect(Math.max(...rs.slice(1).map((r, i) => prefix(r.token, rs[i]!.token)))).toBeLessThan(6);
    const guess = `${rs[0]!.token.slice(0, 42)}${rs[0]!.token.endsWith("A") ? "B" : "A"}`;
    for (const t of [guess, "1", String(rs[0]!.number), rs[0]!.id, "x".repeat(43)])
      expect((await as(app, null).get(`/api/public/receipts/${t}`)).statusCode).toBe(404);
  });

  it(`tezlik cheklovi: bir IP'dan ${PUBLIC_RECEIPT_LIMIT} ta so'rovdan keyin 429`, async () => {
    for (let i = 0; i < PUBLIC_RECEIPT_LIMIT; i++)
      expect((await as(app, null).get(`/api/public/receipts/${"a".repeat(43)}`)).statusCode).toBe(
        404,
      );
    const blocked = await as(app, null).get(`/api/public/receipts/${"a".repeat(43)}`);
    expect(blocked.statusCode).toBe(429);
    // Boshqa IP cheklanmaydi
    const other = await app.inject({
      method: "GET",
      url: `/api/public/receipts/${"a".repeat(43)}`,
      remoteAddress: "203.0.113.9",
    });
    expect(other.statusCode).toBe(404);
  });
});

/** PDF ichidagi siqilgan oqimlarni ochib, matn sifatida qaytaradi (shrift va ToUnicode tekshiruvi) */
function pdfText(buf: Buffer): string {
  const s = buf.toString("latin1");
  const parts: string[] = [s];
  const re = /stream\r?\n/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(s))) {
    const start = m.index + m[0].length;
    const end = s.indexOf("endstream", start);
    if (end < 0) break;
    try {
      parts.push(inflateSync(buf.subarray(start, end)).toString("latin1"));
    } catch {
      /* siqilmagan yoki rasm */
    }
  }
  return parts.join("\n");
}

describe("PDF: o'zbekcha harflar", () => {
  it("Unicode shrift joylashtirilgan; oʻ/gʻ (U+02BB) va ʼ (U+02BC) ToUnicode'da bor", async () => {
    const r = await receiptOf(await pay(f.ali.id));
    const res = await admin().get(`/api/receipts/${r.id}/pdf`);
    expect(res.statusCode).toBe(200);
    expect(res.headers["content-type"]).toBe("application/pdf");
    expect(res.headers["cache-control"]).toBe("private, no-store");
    const buf = res.rawPayload;
    expect(buf.subarray(0, 5).toString()).toBe("%PDF-");
    const text = pdfText(buf);
    expect(text).toMatch(/\/BaseFont \/[A-Z]{6}\+DejaVuSans/);
    expect(text).toMatch(/FontFile2/); // TrueType shrift faylga joylashtirilgan
    expect(text.toLowerCase()).toContain("02bb"); // ʻ (Gʻayrat, Oʻrinboyev, Toʻlov)
    expect(text.toLowerCase()).toContain("02bc"); // ʼ — tutuq (agar matnda bo'lsa)
  });
});

describe("Moliya eksporti", () => {
  it("ruxsat: faqat direktor va buxgalter (qolgan 7 rol — 403)", async () => {
    await pay(f.ali.id);
    for (const role of ROLES) {
      const r = await as(app, role).get(
        `/api/finance/export?month=${MONTH}&kind=tushum&format=csv`,
      );
      expect({ role, s: r.statusCode }).toEqual({
        role,
        s: role === "direktor" || role === "admin" ? 200 : 403,
      });
    }
  });

  it("CSV: UTF-8 BOM, o'zbekcha harflar, formula injection himoyasi, jami", async () => {
    const evil = await mkStudent({ fullName: "=HYPERLINK(evil) Bola", gender: "ogil" });
    await pay(f.ali.id, 1_500_000);
    await pay(evil.id, 700_000);
    const r = await admin().get(`/api/finance/export?month=${MONTH}&kind=tushum&format=csv`);
    expect(r.headers["content-type"]).toBe("text/csv; charset=utf-8");
    expect(r.headers["content-disposition"]).toBe(`attachment; filename="tushum-${MONTH}.csv"`);
    const buf = r.rawPayload;
    expect([...buf.subarray(0, 3)]).toEqual([0xef, 0xbb, 0xbf]);
    const csv = buf.subarray(3).toString("utf8");
    expect(csv).toContain("Gʻayrat Oʻrinboyev");
    expect(csv).toContain("'=HYPERLINK(evil) Bola");
    expect(csv).not.toMatch(/(^|,)=HYPERLINK/m);
    expect(csv).toMatch(/,Jami,,,2200000/);
  });

  it("qarzdorlar CSV: telefon (+998...) ham ' bilan; faqat oy qoldig'i bor o'quvchilar", async () => {
    await prisma.tuitionPlan.createMany({
      data: [
        { studentId: f.ali.id, month: MONTH, amount: 2 },
        { studentId: f.other.id, month: MONTH, amount: 2 },
      ],
      skipDuplicates: true,
    });
    await prisma.tuitionPlan.updateMany({ where: { month: MONTH }, data: { amount: 2_000_000 } });
    await pay(f.ali.id, 2_000_000);
    const r = await admin().get(`/api/finance/export?month=${MONTH}&kind=qarzdorlar&format=csv`);
    const csv = r.rawPayload.subarray(3).toString("utf8");
    expect(csv).toContain("Boshqa Bola");
    expect(csv).not.toContain("Gʻayrat");
    expect(csv).toContain(",'+998901110003,");
  });

  it("Excel: o'zbekcha harflar, injection — matn (formula emas), ' bilan", async () => {
    const evil = await mkStudent({ fullName: "@SUM(1+1) Bola", gender: "ogil" });
    await pay(f.ali.id);
    await pay(evil.id, 1000);
    const r = await admin().get(`/api/finance/export?month=${MONTH}&kind=tushum&format=xlsx`);
    expect(r.statusCode).toBe(200);
    expect(r.headers["content-type"]).toMatch(/spreadsheetml/);
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(r.rawPayload as unknown as ArrayBuffer);
    const ws = wb.getWorksheet("Tushum")!;
    const names = [2, 3].map((i) => ws.getRow(i).getCell(3).value);
    expect(names).toContain("Gʻayrat Oʻrinboyev");
    expect(names).toContain("'@SUM(1+1) Bola");
    ws.eachRow((row) => row.eachCell((c) => expect(c.type).not.toBe(ExcelJS.ValueType.Formula)));
  });

  it("eksport audit jurnaliga yoziladi: kim, nima, qachon — qiymatlarsiz", async () => {
    await pay(f.ali.id);
    await as(app, "direktor").get(`/api/finance/export?month=${MONTH}&kind=tushum&format=xlsx`);
    const a = await prisma.auditLog.findFirstOrThrow({ where: { action: "finance.export" } });
    expect(a.entityId).toBe(`tushum:${MONTH}`);
    expect(a.details).toEqual({ kind: "tushum", format: "xlsx", month: MONTH, rows: 1 });
    expect(JSON.stringify(a)).not.toContain("Gʻayrat");
    expect(JSON.stringify(a)).not.toContain("1500000");
  });

  it("noto'g'ri parametr — 400; ruxsatsiz urinish audit'ga yozilmaydi", async () => {
    expect(
      (await admin().get(`/api/finance/export?month=2026-13&kind=tushum&format=csv`)).statusCode,
    ).toBe(400);
    expect(
      (await admin().get(`/api/finance/export?month=${MONTH}&kind=x&format=csv`)).statusCode,
    ).toBe(400);
    await as(app, "zavuch").get(`/api/finance/export?month=${MONTH}&kind=tushum&format=csv`);
    expect(await prisma.auditLog.count({ where: { action: "finance.export" } })).toBe(0);
  });
});
