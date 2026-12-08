import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { buildApp } from "../src/app";
import { prisma } from "../src/db";
import {
  CLIENT_IP_HEADER,
  ipBucket,
  PROXY_AUTH_HEADER,
  RAILWAY_TRUST,
  trustProxyFromEnv,
} from "../src/lib/client-ip";
import { hashPassword } from "../src/lib/password";
import {
  isLimited,
  MAX_PER_IP,
  MAX_PER_LOGIN,
  rateLimitSize,
  recordFailure,
  resetRateLimit,
} from "../src/lib/rate-limit";
import { resetDb, type TestApp } from "./helpers";

/**
 * Production zanjiri: brauzer → Vercel → Railway edge (100.64.x) → API.
 * inject({ remoteAddress }) — API'ga to'g'ridan-to'g'ri ulangan manzil (Railway edge yoki boshqa).
 */
const SECRET = "s".repeat(40);
const EDGE = "100.64.0.7";
const VERCEL = "50.18.225.10";
const PASS = "Parol2026";
let app: TestApp;
const prevSecret = process.env.WEB_PROXY_SECRET;

beforeAll(async () => {
  process.env.WEB_PROXY_SECRET = SECRET;
  app = await buildApp({ logger: false, trustProxy: RAILWAY_TRUST });
});
afterAll(async () => {
  if (prevSecret === undefined) delete process.env.WEB_PROXY_SECRET;
  else process.env.WEB_PROXY_SECRET = prevSecret;
  await app.close();
  await prisma.$disconnect();
});
beforeEach(async () => {
  await resetDb();
  resetRateLimit();
  await prisma.user.create({
    data: {
      fullName: "Zavuch",
      role: "zavuch",
      phone: "+998900000020",
      passwordHash: await hashPassword(PASS),
    },
  });
});

/** Railway edge orqali: Railway mijozning (yoki Vercel'ning) IP'sini X-Forwarded-For oxiriga qo'shadi */
const viaEdge = (xff: string, extra: Record<string, string> = {}) => ({
  remoteAddress: EDGE,
  headers: { "x-forwarded-for": xff, ...extra },
});
/** Vercel → Railway: Vercel middleware x-ts-client-ip + sir qo'shadi */
const viaWeb = (client: string, secret = SECRET) =>
  viaEdge(VERCEL, { [CLIENT_IP_HEADER]: client, [PROXY_AUTH_HEADER]: secret });

const seen = async (o: { remoteAddress: string; headers: Record<string, string> }) =>
  (await app.inject({ method: "GET", url: "/api/meta/client-ip", ...o })).json() as {
    ip: string;
    source: string;
  };

const login = (
  o: { remoteAddress: string; headers: Record<string, string> },
  password = PASS,
  loginName = "+998900000020",
) =>
  app.inject({
    method: "POST",
    url: "/api/auth/login",
    remoteAddress: o.remoteAddress,
    headers: o.headers,
    payload: { login: loginName, password },
  });

describe("Mijoz IP'si: trustProxy faqat Railway edge'ga", () => {
  it("to'g'ridan-to'g'ri (Railway edge orqali) — edge qo'shgan oxirgi manzil", async () => {
    expect(await seen(viaEdge("203.0.113.7"))).toEqual({ ip: "203.0.113.7", source: "edge" });
  });

  it("soxta X-Forwarded-For: mijoz qo'shgan manzillar e'tiborsiz, edge ko'rgani olinadi", async () => {
    expect((await seen(viaEdge("1.1.1.1, 8.8.8.8, 203.0.113.7"))).ip).toBe("203.0.113.7");
  });

  it("ishonchsiz manzildan kelgan X-Forwarded-For'ga umuman ishonilmaydi", async () => {
    const r = await seen({
      remoteAddress: "198.51.100.9",
      headers: { "x-forwarded-for": "1.1.1.1" },
    });
    expect(r.ip).toBe("198.51.100.9");
  });

  it("Vercel orqali: sir to'g'ri — x-ts-client-ip; sir yo'q/noto'g'ri/IP yaroqsiz — Vercel IP'si", async () => {
    expect(await seen(viaWeb("192.0.2.44"))).toEqual({ ip: "192.0.2.44", source: "web-proxy" });
    expect(await seen(viaEdge(VERCEL, { [CLIENT_IP_HEADER]: "192.0.2.44" }))).toEqual({
      ip: VERCEL,
      source: "edge",
    });
    expect((await seen(viaWeb("192.0.2.44", "x".repeat(40)))).ip).toBe(VERCEL);
    expect((await seen(viaWeb("192.0.2.44", SECRET.slice(1)))).ip).toBe(VERCEL);
    expect((await seen(viaWeb("not-an-ip"))).ip).toBe(VERCEL);
    expect((await seen(viaWeb("::ffff:192.0.2.5"))).ip).toBe("192.0.2.5");
  });

  it("sir juda qisqa (32 dan kam) bo'lsa — x-ts-client-ip ishlatilmaydi", async () => {
    process.env.WEB_PROXY_SECRET = "qisqa";
    try {
      expect((await seen(viaWeb("192.0.2.44", "qisqa"))).ip).toBe(VERCEL);
    } finally {
      process.env.WEB_PROXY_SECRET = SECRET;
    }
  });
});

describe("Login cheklovi: login + haqiqiy IP", () => {
  it(`bitta IP'dan ${MAX_PER_LOGIN} xato → shu IP'ga 429; boshqa IP'dan shu login ishlaydi`, async () => {
    for (let i = 0; i < MAX_PER_LOGIN; i++)
      expect((await login(viaEdge("203.0.113.7"), "xato-parol1")).statusCode).toBe(401);
    expect((await login(viaEdge("203.0.113.7"))).statusCode).toBe(429);
    // Login hamma uchun bloklanmaydi
    expect((await login(viaEdge("203.0.113.8"))).statusCode).toBe(200);
  });

  it("Vercel orqali: turli mijozlar bitta Vercel IP'sida bo'lsa ham bir-biriga xalal bermaydi", async () => {
    for (let i = 0; i < MAX_PER_LOGIN; i++)
      expect((await login(viaWeb("192.0.2.10"), "xato-parol1")).statusCode).toBe(401);
    expect((await login(viaWeb("192.0.2.10"))).statusCode).toBe(429);
    expect((await login(viaWeb("192.0.2.11"))).statusCode).toBe(200);
  });

  it("chetlab o'tishga urinish: X-Forwarded-For boshini almashtirish yordam bermaydi", async () => {
    for (let i = 0; i < MAX_PER_LOGIN; i++)
      await login(viaEdge(`10.0.0.${i}, 203.0.113.9`), "xato-parol1");
    expect((await login(viaEdge("10.9.9.9, 203.0.113.9"))).statusCode).toBe(429);
  });

  it("chetlab o'tishga urinish: sirsiz x-ts-client-ip almashtirish yordam bermaydi", async () => {
    for (let i = 0; i < MAX_PER_LOGIN; i++)
      await login(viaEdge("203.0.113.12", { [CLIENT_IP_HEADER]: `192.0.2.${i}` }), "xato-parol1");
    const r = await login(viaEdge("203.0.113.12", { [CLIENT_IP_HEADER]: "192.0.2.200" }));
    expect(r.statusCode).toBe(429);
    expect(r.json().error.message).toMatch(/Juda ko'p urinish/);
  });

  it("muvaffaqiyatli kirish shu IP+login hisoblagichini tozalaydi", async () => {
    for (let i = 0; i < MAX_PER_LOGIN - 1; i++) await login(viaEdge("203.0.113.30"), "xato-parol1");
    expect((await login(viaEdge("203.0.113.30"))).statusCode).toBe(200);
    for (let i = 0; i < MAX_PER_LOGIN - 1; i++)
      expect((await login(viaEdge("203.0.113.30"), "xato-parol1")).statusCode).toBe(401);
  });
});

describe("rate-limit moduli", () => {
  it(`IP bo'yicha umumiy chegara: ${MAX_PER_IP} ta xato (har xil login) → shu IP'ga 429, boshqasiga emas`, () => {
    const now = Date.now();
    for (let i = 0; i < MAX_PER_IP; i++) recordFailure("203.0.113.50", `login${i}`, now);
    expect(isLimited("203.0.113.50", "yangi-login", now)).toBe(true);
    expect(isLimited("203.0.113.51", "yangi-login", now)).toBe(false);
    // 15 daqiqadan keyin ochiladi
    expect(isLimited("203.0.113.50", "yangi-login", now + 15 * 60_000 + 1)).toBe(false);
  });

  it(`${MAX_PER_IP - 1} ta xato — hali cheklanmaydi (maktab Wi-Fi'si)`, () => {
    for (let i = 0; i < MAX_PER_IP - 1; i++) recordFailure("203.0.113.60", `l${i}`);
    expect(isLimited("203.0.113.60", "boshqa")).toBe(false);
  });

  it("IPv6: bitta /64 tarmoqdagi manzillar bitta hisoblagichda", () => {
    expect(ipBucket("2001:db8:1:2:aaaa::1")).toBe("2001:db8:1:2::/64");
    expect(ipBucket("2001:0db8:0001:0002:ffff:1:2:3")).toBe("2001:db8:1:2::/64");
    expect(ipBucket("2001:db8::5")).toBe("2001:db8:0:0::/64");
    expect(ipBucket("203.0.113.5")).toBe("203.0.113.5");
    for (let i = 1; i <= MAX_PER_LOGIN; i++) recordFailure(`2001:db8:1:2::${i}`, "+998900000020");
    expect(isLimited("2001:db8:1:2:ffff::9", "+998900000020")).toBe(true);
    expect(isLimited("2001:db8:1:3::1", "+998900000020")).toBe(false);
  });

  it("eskirgan yozuvlar tozalanadi (xotira o'smaydi)", () => {
    const t0 = Date.now();
    for (let i = 0; i < 10_001; i++) recordFailure(`198.18.${i >> 8}.${i & 255}`, "x", t0);
    recordFailure("203.0.113.70", "x", t0 + 16 * 60_000);
    expect(rateLimitSize()).toBe(2);
  });
});

describe("TRUST_PROXY sozlamasi", () => {
  it("standart: productionda Railway edge, dev'da o'chiq; true/son rad etiladi", () => {
    expect(trustProxyFromEnv({ NODE_ENV: "production" })).toBe(RAILWAY_TRUST);
    expect(trustProxyFromEnv({ NODE_ENV: "development" })).toBe(false);
    expect(trustProxyFromEnv({ NODE_ENV: "production", TRUST_PROXY: "false" })).toBe(false);
    expect(trustProxyFromEnv({ TRUST_PROXY: "10.0.0.0/8" })).toBe("10.0.0.0/8");
    expect(() => trustProxyFromEnv({ TRUST_PROXY: "true" })).toThrow();
    expect(() => trustProxyFromEnv({ TRUST_PROXY: "2" })).toThrow();
  });
});
