import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { can, PERMISSIONS, ROLES } from "@toshbekov/shared";
import { buildApp } from "../src/app";
import { prisma } from "../src/db";
import { as, type TestApp } from "./helpers";

describe("RBAC matritsasi", () => {
  it("9 ta rolning har biri har bo'limda aniqlangan", () => {
    for (const r of Object.values(PERMISSIONS))
      expect(Object.keys(r).sort()).toEqual([...ROLES].sort());
  });
  it("sozlamalarni faqat direktor o'zgartiradi", () => {
    expect(ROLES.filter((r) => can(r, "settings", "write"))).toEqual(["direktor"]);
  });
  it("IQ ni faqat direktor va psixolog ko'radi; zavuch va ota-ona ko'rmaydi", () => {
    expect(ROLES.filter((r) => can(r, "iq", "read")).sort()).toEqual(["direktor", "psixolog"]);
  });
  it("zavuch moliya va xodimlar oyligini ko'rmaydi", () => {
    expect(can("zavuch", "finance", "read")).toBe(false);
    expect(can("zavuch", "staff", "read")).toBe(false);
  });
  it("psixolog faqat ko'radi (view) — o'quvchilarni o'zgartira olmaydi", () => {
    expect(can("psixolog", "students", "read")).toBe(true);
    expect(can("psixolog", "students", "write")).toBe(false);
  });
});

describe("Auth va xato formati", () => {
  let app: TestApp;
  beforeAll(async () => {
    app = await buildApp({ logger: false });
  });
  afterAll(async () => {
    await app.close();
  });

  it("/health — DB ulangan", async () => {
    const res = await app.inject({ method: "GET", url: "/health" });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toMatchObject({ status: "ok", db: "ok" });
  });

  it("rolsiz so'rov → 401 va yagona xato formati", async () => {
    const res = await as(app, null).get("/api/settings/classes");
    expect(res.statusCode).toBe(401);
    expect(res.json()).toEqual({
      error: { code: "UNAUTHORIZED", message: "Tizimga kirish kerak" },
    });
  });

  it("noma'lum rol headeri → 401", async () => {
    const res = await app.inject({
      method: "GET",
      url: "/api/settings/classes",
      headers: { "x-dev-role": "hacker" },
    });
    expect(res.statusCode).toBe(401);
  });

  it("noma'lum manzil → 404 o'zbekcha xabar", async () => {
    const res = await app.inject({ method: "GET", url: "/api/yoq" });
    expect(res.statusCode).toBe(404);
    expect(res.json().error.code).toBe("NOT_FOUND");
  });

  it("noto'g'ri JSON → 400 VALIDATION_ERROR", async () => {
    const res = await app.inject({
      method: "POST",
      url: "/api/settings/classes",
      headers: { "x-dev-role": "direktor", "content-type": "application/json" },
      payload: "{yaroqsiz",
    });
    expect(res.statusCode).toBe(400);
    expect(res.json().error.code).toBe("VALIDATION_ERROR");
  });

  it("productionda dev rol headeri e'tiborsiz qoldiriladi → 401", async () => {
    const prev = process.env.NODE_ENV;
    process.env.NODE_ENV = "production";
    const prod = await buildApp({ logger: false });
    process.env.NODE_ENV = prev;
    const res = await as(prod, "direktor").get("/api/settings/classes");
    expect(res.statusCode).toBe(401);
    // x-dev-user ham e'tiborsiz (mavjud foydalanuvchi id bo'lsa ham)
    const user = await prisma.user.create({ data: { fullName: "Direktor", role: "direktor" } });
    const byUser = await prod.inject({
      method: "GET",
      url: "/api/students",
      headers: { "x-dev-user": user.id },
    });
    expect(byUser.statusCode).toBe(401);
    await prod.close();
  });
});
