import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { buildApp } from "../src/app";
import { prisma } from "../src/db";
import { resetRateLimit } from "../src/lib/rate-limit";
import { as, mkStudent, resetDb, type TestApp } from "./helpers";

let app: TestApp;
beforeAll(async () => {
  app = await buildApp({ logger: false });
});
afterAll(async () => {
  await app.close();
  await prisma.$disconnect();
});
beforeEach(async () => {
  await resetDb();
  resetRateLimit();
});

const dir = () => as(app, "direktor");
const PHONE = "+998901234567";
const login = (login: string, password: string) =>
  app.inject({ method: "POST", url: "/api/auth/login", payload: { login, password } });

describe("Direktor ota-ona hisobini ochadi (Sozlamalar → Foydalanuvchilar)", () => {
  it("hisob + ota-ona + farzandlar bitta amalda; bir martalik parol bilan kiradi; audit parolsiz", async () => {
    const a = await mkStudent({ fullName: "Ali Valiyev", gender: "ogil" });
    const b = await mkStudent({ fullName: "Zuhra Valiyeva", gender: "qiz", status: "kutilmoqda" });
    const r = await dir().post("/api/users/parent", {
      fullName: "Vali Valiyev",
      phone: "+998 90 123 45 67",
      relation: "ota",
      studentIds: [b.id, a.id],
    });
    expect(r.statusCode).toBe(201);
    const body = r.json();
    expect(body).toMatchObject({
      fullName: "Vali Valiyev",
      canLogin: true,
      children: [
        { id: a.id, fullName: "Ali Valiyev", active: true },
        { id: b.id, fullName: "Zuhra Valiyeva", active: false },
      ],
      credentials: { login: PHONE },
    });
    expect(body.credentials.password).toMatch(/^[a-z2-9]{10}$/);

    const user = await prisma.user.findUniqueOrThrow({ where: { id: body.userId } });
    expect(user).toMatchObject({ role: "otaona", phone: PHONE, mustChangePassword: true });
    const links = await prisma.studentParent.findMany({ where: { parentId: body.parentId } });
    expect(links.map((l) => l.relation)).toEqual(["ota", "ota"]);

    const log = await prisma.auditLog.findFirstOrThrow({
      where: { action: "parent.account.create" },
    });
    expect(log.details).toEqual({ role: "otaona", children: 2 });
    expect(JSON.stringify(log)).not.toContain(body.credentials.password);
    expect(JSON.stringify(log)).not.toContain(PHONE);

    const res = await login(PHONE, body.credentials.password);
    expect(res.statusCode).toBe(200);
    expect(res.json().user).toMatchObject({ role: "otaona", mustChangePassword: true });
  });

  it("farzandi hali tasdiqlanmagan — hisob ochiladi, lekin kira olmaydi (canLogin false)", async () => {
    const s = await mkStudent({ fullName: "Kutilgan Bola", gender: "ogil", status: "kutilmoqda" });
    const r = await dir().post("/api/users/parent", {
      fullName: "Ona Kutilgan",
      phone: PHONE,
      relation: "ona",
      studentIds: [s.id],
    });
    expect(r.json().canLogin).toBe(false);
    const res = await login(PHONE, r.json().credentials.password);
    expect(res.statusCode).toBe(403);
    expect(res.json().error.message).toContain("tasdiqlanmagan");
  });

  it("hisobsiz ota-ona yozuvi bo'lsa — o'shanga hisob ochiladi (ikkinchi yozuv yaratilmaydi)", async () => {
    const s = await mkStudent({ fullName: "Ali Valiyev", gender: "ogil" });
    const old = await prisma.parent.create({ data: { fullName: "Eski Yozuv", phone: PHONE } });
    const r = await dir().post("/api/users/parent", {
      fullName: "Vali Valiyev",
      phone: PHONE,
      relation: "ota",
      studentIds: [s.id],
    });
    expect(r.statusCode).toBe(201);
    expect(r.json().parentId).toBe(old.id);
    expect(await prisma.parent.count()).toBe(1);
  });

  it("rad etiladi va hech narsa yaratilmaydi: band telefon, band email, 2 ota-onali o'quvchi, arxiv", async () => {
    const s = await mkStudent({ fullName: "Ali Valiyev", gender: "ogil" });
    const body = { fullName: "Vali Valiyev", phone: PHONE, relation: "ota", studentIds: [s.id] };
    await prisma.user.create({ data: { fullName: "Xodim", role: "zavuch", phone: PHONE } });
    const staff = await dir().post("/api/users/parent", body);
    expect(staff.statusCode).toBe(409);
    expect(staff.json().error.message).toContain("xodimi");

    await prisma.user.deleteMany();
    await prisma.user.create({ data: { fullName: "Bor Ota", role: "otaona", phone: PHONE } });
    expect((await dir().post("/api/users/parent", body)).json().error.message).toContain(
      "ota-ona hisobi allaqachon bor",
    );

    await prisma.user.deleteMany();
    await prisma.user.create({ data: { fullName: "X", role: "zavuch", email: "a@gmail.com" } });
    const em = await dir().post("/api/users/parent", { ...body, email: "A@gmail.com" });
    expect(em.statusCode).toBe(409);
    expect(em.json().error.details).toEqual({ email: "Bu email boshqa hisobga bog'langan" });

    const [p1, p2] = await Promise.all(
      ["+998901111111", "+998902222222"].map((phone, i) =>
        prisma.parent.create({ data: { fullName: `P${i}`, phone } }),
      ),
    );
    await prisma.studentParent.createMany({
      data: [p1, p2].map((p) => ({ studentId: s.id, parentId: p.id })),
    });
    const full = await dir().post("/api/users/parent", body);
    expect(full.statusCode).toBe(409);
    expect(full.json().error.message).toContain("2 ta ota-ona");

    const arch = await mkStudent({
      fullName: "Ketgan Bola",
      gender: "ogil",
      archivedAt: new Date(),
    });
    const ar = await dir().post("/api/users/parent", { ...body, studentIds: [arch.id] });
    expect(ar.statusCode).toBe(409);

    expect(await prisma.user.count({ where: { role: "otaona" } })).toBe(0);
    expect(await prisma.auditLog.count({ where: { action: "parent.account.create" } })).toBe(0);
  });

  it("validatsiya: farzandsiz, takror farzand, noto'g'ri telefon, kimligi yo'q → 400", async () => {
    const s = await mkStudent({ fullName: "Ali Valiyev", gender: "ogil" });
    const ok = { fullName: "Vali Valiyev", phone: PHONE, relation: "ota", studentIds: [s.id] };
    for (const bad of [
      { ...ok, studentIds: [] },
      { ...ok, studentIds: [s.id, s.id] },
      { ...ok, phone: "12345" },
      { ...ok, relation: undefined },
      { ...ok, phone: "" },
    ]) {
      const r = await dir().post("/api/users/parent", bad);
      expect(r.statusCode).toBe(400);
    }
    const empty = await dir().post("/api/users/parent", { ...ok, phone: "" });
    expect(empty.json().error.details.phone).toBe("Telefon kiriting");
  });

  it("faqat direktor: zavuch, buxgalter, ota-ona → 403; ro'yxatda farzandlari bilan ko'rinadi", async () => {
    const s = await mkStudent({ fullName: "Ali Valiyev", gender: "ogil" });
    const body = { fullName: "Vali Valiyev", phone: PHONE, relation: "ota", studentIds: [s.id] };
    for (const role of ["zavuch", "admin", "otaona"] as const)
      expect((await as(app, role).post("/api/users/parent", body)).statusCode).toBe(403);
    await dir().post("/api/users/parent", body);
    const list = (await dir().get("/api/users?role=otaona")).json();
    expect(list.items).toHaveLength(1);
    expect(list.items[0]).toMatchObject({ fullName: "Vali Valiyev", children: ["Ali Valiyev"] });
    // Standart ro'yxat (xodimlar) ota-onani ko'rsatmaydi
    const staff = (await dir().get("/api/users")).json();
    expect(staff.items.some((u: { role: string }) => u.role === "otaona")).toBe(false);
  });
});
