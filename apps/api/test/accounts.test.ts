import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { buildApp } from "../src/app";
import { prisma } from "../src/db";
import { hashPassword } from "../src/lib/password";
import { MAX_PER_LOGIN, resetRateLimit } from "../src/lib/rate-limit";
import { as, asUser, mkStudent, resetDb, type TestApp } from "./helpers";

let app: TestApp;
/** Google javobini soxtalashtirish: code = email (yoki "unverified:email") */
const googleExchange = async (code: string) =>
  code.startsWith("unverified:")
    ? { email: code.slice(11), emailVerified: false }
    : { email: code, emailVerified: true };

beforeAll(async () => {
  app = await buildApp({ logger: false, googleExchange });
});
afterAll(async () => {
  await app.close();
  await prisma.$disconnect();
});

const PASS = "Parol2026";

/** Cookie'ni javobdan olish va keyingi so'rovlarga qo'shish */
const cookieOf = (res: { headers: Record<string, unknown> }) => {
  const raw = res.headers["set-cookie"];
  const list = (Array.isArray(raw) ? raw : [raw]).filter(Boolean) as string[];
  const c = list.find((x) => x.startsWith("ts_session="));
  return c ? c.split(";")[0] : "";
};
const withCookie = (cookie: string) => ({
  get: (url: string) => app.inject({ method: "GET", url, headers: { cookie } }),
  post: (url: string, payload: unknown = {}) =>
    app.inject({ method: "POST", url, headers: { cookie }, payload: payload as object }),
  patch: (url: string, payload: unknown = {}) =>
    app.inject({ method: "PATCH", url, headers: { cookie }, payload: payload as object }),
});
const login = (loginName: string, password = PASS) =>
  app.inject({ method: "POST", url: "/api/auth/login", payload: { login: loginName, password } });

async function fixture() {
  const c7 = await prisma.schoolClass.create({ data: { grade: 7, letter: "A" } });
  const [m, e] = await Promise.all([
    prisma.subject.create({ data: { name: "Matematika", price: 800_000 } }),
    prisma.subject.create({ data: { name: "English", price: 900_000 } }),
  ]);
  const hash = await hashPassword(PASS);
  const [director, zavuch, teacher] = await Promise.all([
    prisma.user.create({
      data: { fullName: "Direktor", role: "direktor", phone: "+998900000010", passwordHash: hash },
    }),
    prisma.user.create({
      data: {
        fullName: "Zavuch",
        role: "zavuch",
        phone: "+998900000011",
        email: "zavuch@maktab.uz",
        passwordHash: hash,
      },
    }),
    prisma.user.create({
      data: { fullName: "Ustoz", role: "oqituvchi", phone: "+998900000012", passwordHash: hash },
    }),
  ]);
  return { c7, m, e, director, zavuch, teacher };
}

let f: Awaited<ReturnType<typeof fixture>>;
beforeEach(async () => {
  await resetDb();
  resetRateLimit();
  f = await fixture();
});

/** Zavuch o'quvchi yaratadi (ota-ona — yangi hisob bilan) */
const createStudent = async (phone = "+998935550001", email?: string) => {
  const r = await asUser(app, f.zavuch.id).post("/api/students", {
    firstName: "Laylo",
    lastName: "Rahimova",
    gender: "qiz",
    birthDate: "2013-05-01",
    classId: f.c7.id,
    subjectIds: [f.m.id, f.e.id],
    parent: { fullName: "Gulnora Rahimova", phone, email },
  });
  expect(r.statusCode).toBe(201);
  return r.json().id as string;
};

describe("Kirish: telefon/login + parol, sessiya, chiqish", () => {
  it("telefon bilan kiradi → httpOnly cookie; /me; chiqish sessiyani o'chiradi", async () => {
    const r = await login("+998 90 000 00 10");
    expect(r.statusCode).toBe(200);
    expect(r.json().user).toMatchObject({ fullName: "Direktor", role: "direktor" });
    const setCookie = String([r.headers["set-cookie"]].flat()[0]);
    expect(setCookie).toMatch(/ts_session=.+; Path=\/; HttpOnly; SameSite=Lax; Max-Age=2592000/);
    const c = cookieOf(r);
    expect((await withCookie(c).get("/api/auth/me")).json().user.role).toBe("direktor");
    // Sessiya bilan API'ga kirish (dev sarlavhasiz)
    expect((await withCookie(c).get("/api/students")).statusCode).toBe(200);
    // Bazada token emas, faqat xeshi
    const s = await prisma.session.findFirstOrThrow();
    expect(c).not.toContain(s.tokenHash);
    expect((await withCookie(c).post("/api/auth/logout")).statusCode).toBe(200);
    expect((await withCookie(c).get("/api/auth/me")).statusCode).toBe(401);
    expect(await prisma.session.count()).toBe(0);
  });

  it("email bilan ham kiradi; noto'g'ri parol → 401 bir xil xabar; parol xeshlangan", async () => {
    expect((await login("ZAVUCH@maktab.uz")).statusCode).toBe(200);
    const bad = await login("+998900000010", "xato-parol1");
    expect(bad.statusCode).toBe(401);
    expect(bad.json().error.message).toBe("Telefon/login yoki parol noto'g'ri");
    const unknown = await login("+998999999999");
    expect(unknown.json().error.message).toBe("Telefon/login yoki parol noto'g'ri");
    const u = await prisma.user.findUniqueOrThrow({ where: { id: f.director.id } });
    expect(u.passwordHash).toMatch(/^\$2[aby]\$/);
    expect(u.passwordHash).not.toContain(PASS);
  });

  it("barcha qurilmalardan chiqish: hamma sessiyalar yopiladi", async () => {
    const c1 = cookieOf(await login("+998900000010"));
    const c2 = cookieOf(await login("+998900000010"));
    expect(await prisma.session.count()).toBe(2);
    const r = await withCookie(c1).post("/api/auth/logout-all");
    expect(r.json().ended).toBe(2);
    expect((await withCookie(c2).get("/api/auth/me")).statusCode).toBe(401);
  });

  it(`rate limit: ${MAX_PER_LOGIN} ta xato urinishdan keyin to'g'ri parol bilan ham 429`, async () => {
    for (let i = 0; i < MAX_PER_LOGIN; i++)
      expect((await login("+998900000010", "xato-parol1")).statusCode).toBe(401);
    const blocked = await login("+998900000010");
    expect(blocked.statusCode).toBe(429);
    expect(blocked.json().error.message).toMatch(/Juda ko'p urinish/);
    // Boshqa login cheklanmaydi
    expect((await login("+998900000011")).statusCode).toBe(200);
  });

  it("bir martalik parol → mustChangePassword; almashtirish: kuchsiz parol 400, to'g'ri — 200", async () => {
    const reset = await asUser(app, f.director.id).post(
      `/api/users/${f.teacher.id}/reset-password`,
      {},
    );
    expect(reset.statusCode).toBe(200);
    const temp = reset.json().password as string;
    const r = await login("+998900000012", temp);
    expect(r.json().user.mustChangePassword).toBe(true);
    const c = cookieOf(r);
    const weak = await withCookie(c).post("/api/auth/change-password", {
      currentPassword: temp,
      newPassword: "qisqa",
    });
    expect(weak.statusCode).toBe(400);
    const wrong = await withCookie(c).post("/api/auth/change-password", {
      currentPassword: "noto'g'ri1",
      newPassword: "YangiParol9",
    });
    expect(wrong.json().error.details.currentPassword).toBe("Joriy parol noto'g'ri");
    const ok = await withCookie(c).post("/api/auth/change-password", {
      currentPassword: temp,
      newPassword: "YangiParol9",
    });
    expect(ok.statusCode).toBe(200);
    const c2 = cookieOf(ok);
    expect((await withCookie(c2).get("/api/auth/me")).json().user.mustChangePassword).toBe(false);
    expect((await login("+998900000012", "YangiParol9")).statusCode).toBe(200);
  });
});

describe("Google bilan kirish: hisob yaratilmaydi", () => {
  it("kalit yo'q bo'lsa: config.google=false, start → 409 tushunarli xabar", async () => {
    const plain = await buildApp({ logger: false });
    expect((await plain.inject({ method: "GET", url: "/api/auth/config" })).json()).toMatchObject({
      google: false,
    });
    const r = await plain.inject({ method: "GET", url: "/api/auth/google/start" });
    expect(r.statusCode).toBe(409);
    expect(r.json().error.message).toMatch(/telefon va parol/);
    await plain.close();
  });

  it("mavjud email → sessiya; noma'lum email → «not_found», hisob yaratilmaydi; holat (state) tekshiriladi", async () => {
    const go = (code: string, state = "S1", cookieState = "S1") =>
      app.inject({
        method: "GET",
        url: `/api/auth/google/callback?code=${encodeURIComponent(code)}&state=${state}`,
        headers: { cookie: `ts_oauth_state=${cookieState}` },
      });
    const ok = await go("zavuch@maktab.uz");
    expect(ok.statusCode).toBe(302);
    expect(ok.headers.location).toBe("http://localhost:3000/");
    expect(cookieOf(ok)).toMatch(/^ts_session=/);
    const users = await prisma.user.count();
    const nf = await go("begona@gmail.com");
    expect(nf.headers.location).toBe("http://localhost:3000/login?error=not_found");
    expect(await prisma.user.count()).toBe(users);
    expect((await go("zavuch@maktab.uz", "S1", "BOSHQA")).headers.location).toMatch(
      /error=google_failed/,
    );
    expect((await go("unverified:zavuch@maktab.uz")).headers.location).toMatch(
      /error=google_failed/,
    );
  });
});

describe("Google kirish: bir nechta web domeni (yangi domen, www, eski vercel.app)", () => {
  const SECRET = "s".repeat(40);
  const ORIGINS =
    "https://toshbekovschool.uz,https://www.toshbekovschool.uz,https://eski.vercel.app";
  const keys = [
    "WEB_ORIGIN",
    "WEB_PROXY_SECRET",
    "GOOGLE_CLIENT_ID",
    "GOOGLE_CLIENT_SECRET",
    "API_PUBLIC_URL",
  ] as const;
  const prev: Record<string, string | undefined> = {};
  let multi: TestApp;
  const used: string[] = [];

  beforeAll(async () => {
    for (const k of keys) prev[k] = process.env[k];
    Object.assign(process.env, {
      WEB_ORIGIN: ORIGINS,
      WEB_PROXY_SECRET: SECRET,
      GOOGLE_CLIENT_ID: "id",
      GOOGLE_CLIENT_SECRET: "sir",
      API_PUBLIC_URL: "https://eski.vercel.app",
    });
    multi = await buildApp({
      logger: false,
      googleExchange: async (code, redirectUri) => {
        used.push(redirectUri);
        return { email: code, emailVerified: true };
      },
    });
  });
  afterAll(async () => {
    await multi.close();
    for (const k of keys) {
      if (prev[k] === undefined) delete process.env[k];
      else process.env[k] = prev[k];
    }
  });

  const viaProxy = (host: string, secret = SECRET) => ({
    "x-ts-web-host": host,
    "x-ts-proxy-auth": secret,
  });
  const startUri = async (headers: Record<string, string>) => {
    const r = await multi.inject({ method: "GET", url: "/api/auth/google/start", headers });
    expect(r.statusCode).toBe(302);
    return new URL(String(r.headers.location)).searchParams.get("redirect_uri");
  };

  it("start: redirect_uri so'rov kelgan domenda (yangi, www, eski)", async () => {
    expect(await startUri(viaProxy("toshbekovschool.uz"))).toBe(
      "https://toshbekovschool.uz/api/auth/google/callback",
    );
    expect(await startUri(viaProxy("www.toshbekovschool.uz"))).toBe(
      "https://www.toshbekovschool.uz/api/auth/google/callback",
    );
    expect(await startUri(viaProxy("eski.vercel.app"))).toBe(
      "https://eski.vercel.app/api/auth/google/callback",
    );
  });

  it("soxta yoki ro'yxatda yo'q domen, sirsiz sarlavha — standart API_PUBLIC_URL", async () => {
    const def = "https://eski.vercel.app/api/auth/google/callback";
    expect(await startUri(viaProxy("yovuz.example.com"))).toBe(def);
    expect(await startUri(viaProxy("toshbekovschool.uz", "noto'g'ri-sir-".repeat(4)))).toBe(def);
    expect(await startUri({ "x-ts-web-host": "toshbekovschool.uz" })).toBe(def);
    expect(await startUri(viaProxy("toshbekovschool.uz/../x"))).toBe(def);
  });

  it("callback: token almashinuvi va qaytish o'sha domenda, sessiya cookie'si beriladi", async () => {
    used.length = 0;
    const r = await multi.inject({
      method: "GET",
      url: "/api/auth/google/callback?code=zavuch%40maktab.uz&state=S9",
      headers: { ...viaProxy("toshbekovschool.uz"), cookie: "ts_oauth_state=S9" },
    });
    expect(r.statusCode).toBe(302);
    expect(r.headers.location).toBe("https://toshbekovschool.uz/");
    expect(cookieOf(r)).toMatch(/^ts_session=/);
    expect(used).toEqual(["https://toshbekovschool.uz/api/auth/google/callback"]);
    const nf = await multi.inject({
      method: "GET",
      url: "/api/auth/google/callback?code=begona%40gmail.com&state=S9",
      headers: { ...viaProxy("www.toshbekovschool.uz"), cookie: "ts_oauth_state=S9" },
    });
    expect(nf.headers.location).toBe("https://www.toshbekovschool.uz/login?error=not_found");
  });

  it("CORS: ro'yxatdagi uchala domen ruxsat etiladi, begonasi yo'q", async () => {
    for (const origin of ORIGINS.split(",")) {
      const r = await multi.inject({ method: "GET", url: "/health", headers: { origin } });
      expect(r.headers["access-control-allow-origin"]).toBe(origin);
    }
    const bad = await multi.inject({
      method: "GET",
      url: "/health",
      headers: { origin: "https://yovuz.example.com" },
    });
    expect(bad.headers["access-control-allow-origin"]).toBeUndefined();
  });
});

describe("O'quvchi: zavuch yaratadi → direktor tasdiqlaydi/rad etadi (audit)", () => {
  it("tasdiqlanmagan o'quvchi va ota-ona kira olmaydi; tasdiqdan keyin kiradi", async () => {
    const id = await createStudent();
    // O'quvchiga maktab login/paroli (zavuch)
    const cred = await asUser(app, f.zavuch.id).post(`/api/students/${id}/credentials`, {});
    expect(cred.statusCode).toBe(200);
    expect(cred.json().login).toBe("laylo.rahimova");
    // Ota-ona paroli (zavuch tiklaydi)
    const parentUser = await prisma.user.findUniqueOrThrow({ where: { phone: "+998935550001" } });
    const pc = await asUser(app, f.zavuch.id).post(
      `/api/users/${parentUser.id}/reset-password`,
      {},
    );
    expect(pc.statusCode).toBe(200);

    const s1 = await login(cred.json().login, cred.json().password);
    expect(s1.statusCode).toBe(403);
    expect(s1.json().error.message).toMatch(/tasdiqlanmagan/);
    const p1 = await login("+998935550001", pc.json().password);
    expect(p1.statusCode).toBe(403);
    // Dev sarlavha bilan ham ma'lumot ko'rinmaydi
    expect((await asUser(app, parentUser.id).get("/api/me/children")).statusCode).toBe(401);
    // Boshqalarga ham ko'rinmaydi: umumiy ro'yxat, o'qituvchi, ota-ona
    expect((await asUser(app, f.director.id).get("/api/students")).json().total).toBe(0);
    expect((await asUser(app, f.teacher.id).get(`/api/students/${id}`)).statusCode).toBe(404);

    expect(
      (await asUser(app, f.director.id).post(`/api/students/${id}/approve`, {})).statusCode,
    ).toBe(200);
    expect((await login(cred.json().login, cred.json().password)).statusCode).toBe(200);
    const p2 = await login("+998935550001", pc.json().password);
    expect(p2.statusCode).toBe(200);
    const kids = await withCookie(cookieOf(p2)).get("/api/me/children");
    expect(kids.json().items.map((k: { fullName: string }) => k.fullName)).toEqual([
      "Laylo Rahimova",
    ]);
    expect((await asUser(app, f.director.id).get("/api/students")).json().total).toBe(1);
  });

  it("navbat: direktor hammasini, zavuch faqat o'zinikini ko'radi; soni", async () => {
    await createStudent();
    const other = await prisma.user.create({ data: { fullName: "Zavuch 2", role: "zavuch" } });
    expect(
      (await asUser(app, f.director.id).get("/api/students/review")).json().items,
    ).toHaveLength(1);
    expect(
      (await asUser(app, f.zavuch.id).get("/api/students/review")).json().items[0],
    ).toMatchObject({
      fullName: "Laylo Rahimova",
      status: "kutilmoqda",
      createdBy: "Zavuch",
      age: expect.any(Number),
    });
    expect((await asUser(app, other.id).get("/api/students/review")).json().items).toHaveLength(0);
    expect((await asUser(app, f.director.id).get("/api/students/review/count")).json()).toEqual({
      pending: 1,
      rejected: 0,
    });
    expect((await asUser(app, f.teacher.id).get("/api/students/review")).statusCode).toBe(403);
  });

  it("rad etish: sabab majburiy; faqat direktor; audit log; qayta yuborish", async () => {
    const id = await createStudent();
    const d = asUser(app, f.director.id);
    expect((await d.post(`/api/students/${id}/reject`, {})).statusCode).toBe(400);
    expect((await d.post(`/api/students/${id}/reject`, { reason: "yo'q" })).statusCode).toBe(400);
    expect(
      (
        await asUser(app, f.zavuch.id).post(`/api/students/${id}/reject`, {
          reason: "Hujjat yetishmaydi",
        })
      ).statusCode,
    ).toBe(403);
    expect(
      (await asUser(app, f.zavuch.id).post(`/api/students/${id}/approve`, {})).statusCode,
    ).toBe(403);
    const r = await d.post(`/api/students/${id}/reject`, { reason: "Hujjat yetishmaydi" });
    expect(r.statusCode).toBe(200);
    expect((await d.post(`/api/students/${id}/approve`, {})).statusCode).toBe(409);
    const zs = (
      await asUser(app, f.zavuch.id).get("/api/students/review?status=rad_etilgan")
    ).json();
    expect(zs.items[0]).toMatchObject({
      rejectReason: "Hujjat yetishmaydi",
      reviewedBy: "Direktor",
    });
    expect(
      (await asUser(app, f.zavuch.id).post(`/api/students/${id}/resubmit`, {})).statusCode,
    ).toBe(200);
    expect((await d.post(`/api/students/${id}/approve`, {})).statusCode).toBe(200);
    const history = (await d.get(`/api/students/${id}/history`)).json().items;
    expect(history.map((h: { action: string }) => h.action)).toEqual([
      "student.create",
      "student.reject",
      "student.resubmit",
      "student.approve",
    ]);
    expect(history[1]).toMatchObject({
      actorName: "Direktor (direktor)",
      details: { reason: "Hujjat yetishmaydi" },
    });
  });

  it("audit log o'zgartirilmaydi va o'chirilmaydi (DB triggeri)", async () => {
    await createStudent();
    const log = await prisma.auditLog.findFirstOrThrow();
    await expect(
      prisma.auditLog.update({ where: { id: log.id }, data: { action: "x" } }),
    ).rejects.toThrow(/audit_logs_readonly/);
    await expect(prisma.auditLog.delete({ where: { id: log.id } })).rejects.toThrow(
      /audit_logs_readonly/,
    );
  });

  it("bitta ota-onaning ikki farzandi: biri faol bo'lsa — ota-ona kiradi, faqat faolini ko'radi", async () => {
    const first = await createStudent();
    await asUser(app, f.director.id).post(`/api/students/${first}/approve`, {});
    await asUser(app, f.zavuch.id).post("/api/students", {
      firstName: "Kamron",
      lastName: "Rahimov",
      gender: "ogil",
      birthDate: "2015-01-01",
      classId: f.c7.id,
      subjectIds: [f.m.id, f.e.id],
      parent: { phone: "+998935550001" },
    });
    const pu = await prisma.user.findUniqueOrThrow({ where: { phone: "+998935550001" } });
    const kids = (await asUser(app, pu.id).get("/api/me/children")).json().items;
    expect(kids.map((k: { fullName: string }) => k.fullName)).toEqual(["Laylo Rahimova"]);
  });
});

describe("Hisoblar: ustoz va xodimni faqat direktor yaratadi", () => {
  it("direktor yaratadi (bir martalik parol, audit); zavuch → 403; takror telefon → 409", async () => {
    const d = asUser(app, f.director.id);
    const r = await d.post("/api/users", {
      fullName: "Yangi Ustoz",
      role: "oqituvchi",
      phone: "+998 93 777 00 11",
      subjectId: f.m.id,
    });
    expect(r.statusCode).toBe(201);
    expect(r.json()).toMatchObject({
      role: "oqituvchi",
      mustChangePassword: true,
      credentials: { login: "+998937770011" },
    });
    expect(await prisma.teacher.count({ where: { fullName: "Yangi Ustoz" } })).toBe(1);
    expect(await prisma.auditLog.count({ where: { action: "user.create" } })).toBe(1);
    expect((await login("+998937770011", r.json().credentials.password)).statusCode).toBe(200);
    expect(
      (
        await asUser(app, f.zavuch.id).post("/api/users", {
          fullName: "X Y",
          role: "oshpaz",
          phone: "+998937770012",
        })
      ).statusCode,
    ).toBe(403);
    expect(
      (await d.post("/api/users", { fullName: "Boshqa", role: "oshpaz", phone: "+998937770011" }))
        .statusCode,
    ).toBe(409);
    const noSubject = await d.post("/api/users", {
      fullName: "Ustoz Fansiz",
      role: "oqituvchi",
      phone: "+998937770013",
    });
    expect(noSubject.json().error.details.subjectId).toBe("O'qituvchi uchun fanni tanlang");
  });

  it("hisobni o'chirish: sessiyalar yopiladi, kira olmaydi; zavuch xodim parolini tiklay olmaydi", async () => {
    const c = cookieOf(await login("+998900000012"));
    expect(
      (await asUser(app, f.director.id).post(`/api/users/${f.teacher.id}/deactivate`, {}))
        .statusCode,
    ).toBe(200);
    expect((await withCookie(c).get("/api/auth/me")).statusCode).toBe(401);
    expect((await login("+998900000012")).statusCode).toBe(403);
    expect(
      (await asUser(app, f.zavuch.id).post(`/api/users/${f.teacher.id}/reset-password`, {}))
        .statusCode,
    ).toBe(403);
  });
});

describe("Production: faqat login", () => {
  it("dev sarlavhalari (x-dev-role, x-dev-user) e'tiborsiz; config.devRoleSwitch=false; cookie Secure", async () => {
    const prev = process.env.NODE_ENV;
    process.env.NODE_ENV = "production";
    const prod = await buildApp({ logger: false });
    process.env.NODE_ENV = prev;
    expect((await as(prod, "direktor").get("/api/students")).statusCode).toBe(401);
    expect((await asUser(prod, f.director.id).get("/api/students")).statusCode).toBe(401);
    expect(
      (await prod.inject({ method: "GET", url: "/api/auth/config" })).json().devRoleSwitch,
    ).toBe(false);
    const r = await prod.inject({
      method: "POST",
      url: "/api/auth/login",
      payload: { login: "+998900000010", password: PASS },
    });
    expect(String([r.headers["set-cookie"]].flat()[0])).toMatch(/; Secure/);
    const c = cookieOf(r);
    expect(
      (await prod.inject({ method: "GET", url: "/api/students", headers: { cookie: c } }))
        .statusCode,
    ).toBe(200);
    await prod.close();
  });
});

describe("Profilim: o'z ma'lumotlari va ism-familiya", () => {
  it("ota-ona: Telegram holati ota-onalar ro'yxatidagi belgi bilan bir xil (409 bilan zid emas)", async () => {
    const u = await prisma.user.create({
      data: {
        fullName: "Ona",
        role: "otaona",
        phone: "+998900000019",
        passwordHash: await hashPassword(PASS),
      },
    });
    const parent = await prisma.parent.create({
      data: { fullName: "Ona", phone: "+998900000019", userId: u.id, telegramLinked: true },
    });
    const child = await mkStudent({ fullName: "Bola Onayeva", gender: "qiz" }, [f.m.id, f.e.id]);
    await prisma.studentParent.create({ data: { studentId: child.id, parentId: parent.id } });
    const c = cookieOf(await login("+998900000019"));
    expect((await withCookie(c).get("/api/auth/profile")).json().telegramLinked).toBe(true);
    // Profilim «ulangan» desa, kod so'rash ham «allaqachon ulangan» — ikkalasi bir xil
    expect((await withCookie(c).post("/api/auth/telegram/code")).statusCode).toBe(409);
    // Uzilgach — ikkalasi ham «ulanmagan», yangi kod beriladi
    expect((await withCookie(c).post("/api/auth/telegram/unlink")).statusCode).toBe(200);
    expect((await withCookie(c).get("/api/auth/profile")).json().telegramLinked).toBe(false);
    expect((await withCookie(c).post("/api/auth/telegram/code")).statusCode).toBe(201);
  });

  it("kirmagan yoki dev rol headeri bilan → 401", async () => {
    expect((await as(app, null).get("/api/auth/profile")).statusCode).toBe(401);
    expect((await as(app, "direktor").get("/api/auth/profile")).statusCode).toBe(401);
    expect(
      (await as(app, "direktor").patch("/api/auth/profile", { firstName: "A", lastName: "B" }))
        .statusCode,
    ).toBe(401);
  });

  it("o'qituvchi: profil (fani bilan), parol xeshi qaytmaydi; ism o'zgarsa o'qituvchi yozuvi ham, audit", async () => {
    await prisma.teacher.create({
      data: { fullName: "Ustoz", salary: 5_000_000, subjectId: f.m.id, userId: f.teacher.id },
    });
    const c = cookieOf(await login("+998900000012"));
    const r = await withCookie(c).get("/api/auth/profile");
    expect(r.statusCode).toBe(200);
    const body = r.json();
    expect(body).toMatchObject({
      fullName: "Ustoz",
      role: "oqituvchi",
      phone: "+998900000012",
      hasPassword: true,
      canEditName: true,
      teacher: { subject: "Matematika" },
      student: null,
    });
    expect(JSON.stringify(body)).not.toContain("passwordHash");

    const bad = await withCookie(c).patch("/api/auth/profile", { firstName: "N1", lastName: "" });
    expect(bad.statusCode).toBe(400);
    expect(bad.json().error.details).toHaveProperty("firstName");
    expect(bad.json().error.details).toHaveProperty("lastName");

    const ok = await withCookie(c).patch("/api/auth/profile", {
      firstName: "  Nilufar ",
      lastName: "Karimova",
    });
    expect(ok.statusCode).toBe(200);
    expect(ok.json()).toEqual({ fullName: "Nilufar Karimova" });
    expect(
      (await prisma.teacher.findFirstOrThrow({ where: { userId: f.teacher.id } })).fullName,
    ).toBe("Nilufar Karimova");
    expect((await withCookie(c).get("/api/auth/me")).json().user.fullName).toBe("Nilufar Karimova");
    const log = await prisma.auditLog.findFirstOrThrow({ where: { action: "user.rename" } });
    expect(log.entityId).toBe(f.teacher.id);
  });

  it("o'quvchi: sinf va fanlar ko'rinadi, ismini o'zi o'zgartira olmaydi (403)", async () => {
    const u = await prisma.user.create({
      data: {
        fullName: "Laylo Rahimova",
        role: "oquvchi",
        login: "laylo.rahimova",
        passwordHash: await hashPassword(PASS),
      },
    });
    await mkStudent({ fullName: "Laylo Rahimova", gender: "qiz", classId: f.c7.id, userId: u.id }, [
      f.m.id,
      f.e.id,
    ]);
    const c = cookieOf(await login("laylo.rahimova"));
    const r = await withCookie(c).get("/api/auth/profile");
    expect(r.statusCode).toBe(200);
    expect(r.json()).toMatchObject({
      canEditName: false,
      student: { className: "7-A", subjects: ["Matematika", "English"] },
      teacher: null,
    });
    const no = await withCookie(c).patch("/api/auth/profile", {
      firstName: "Boshqa",
      lastName: "Ism",
    });
    expect(no.statusCode).toBe(403);
    expect((await prisma.user.findUniqueOrThrow({ where: { id: u.id } })).fullName).toBe(
      "Laylo Rahimova",
    );
  });
});

describe("Direktor: xodimga yangi bir martalik parol", () => {
  it("zavuch: eski parol va sessiyalar bekor, audit (parolsiz), birinchi kirishda almashtirish", async () => {
    const old = cookieOf(await login("+998900000011"));
    expect((await withCookie(old).get("/api/auth/me")).statusCode).toBe(200);

    const r = await asUser(app, f.director.id).post(`/api/users/${f.zavuch.id}/reset-password`, {});
    expect(r.statusCode).toBe(200);
    const { login: loginName, password } = r.json() as { login: string; password: string };
    expect(loginName).toBe("+998900000011");
    expect(password).toMatch(/^[a-z2-9]{10}$/);

    // Bazada faqat xesh; eski sessiya yopilgan; eski parol ishlamaydi
    const u = await prisma.user.findUniqueOrThrow({ where: { id: f.zavuch.id } });
    expect(u.passwordHash).not.toContain(password);
    expect(u.mustChangePassword).toBe(true);
    expect((await withCookie(old).get("/api/auth/me")).statusCode).toBe(401);
    expect((await login("+998900000011")).statusCode).toBe(401);

    // Audit: kim, kimga; parol yozilmaydi
    const log = await prisma.auditLog.findFirstOrThrow({
      where: { action: "user.reset_password", entityId: f.zavuch.id },
    });
    expect(log.actorId).toBe(f.director.id);
    expect(JSON.stringify(log)).not.toContain(password);

    // Yangi parol bilan kiradi → almashtirish majburiy
    const fresh = await login("+998900000011", password);
    expect(fresh.statusCode).toBe(200);
    expect(fresh.json().user.mustChangePassword).toBe(true);
  });

  it("ruxsatlar: zavuch direktor parolini tiklay olmaydi; ustoz → 403; noma'lum id → 404", async () => {
    expect(
      (await asUser(app, f.zavuch.id).post(`/api/users/${f.director.id}/reset-password`, {}))
        .statusCode,
    ).toBe(403);
    expect(
      (await asUser(app, f.teacher.id).post(`/api/users/${f.zavuch.id}/reset-password`, {}))
        .statusCode,
    ).toBe(403);
    expect(
      (
        await asUser(app, f.director.id).post(
          "/api/users/00000000-0000-4000-8000-000000000000/reset-password",
          {},
        )
      ).statusCode,
    ).toBe(404);
    expect(await prisma.auditLog.count({ where: { action: "user.reset_password" } })).toBe(0);
  });
});
