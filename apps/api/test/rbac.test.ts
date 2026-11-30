import { ROLES } from "@toshbekov/shared";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { buildApp } from "../src/app";
import { prisma } from "../src/db";
import { as, mkStudent, resetDb, type TestApp } from "./helpers";

let app: TestApp;
let studentId = "";
beforeAll(async () => {
  app = await buildApp({ logger: false, mentorLlm: async () => ({ text: "ok", refused: false }) });
  await resetDb();
  studentId = (await mkStudent({ fullName: "Ali Valiyev", gender: "ogil" })).id;
});
afterAll(async () => {
  await app.close();
  await prisma.$disconnect();
});

/** Barcha asosiy o'qish endpointlari (rol bo'yicha to'liq ruxsat sinovi) */
const GETS = () => [
  "/api/dashboard/summary",
  "/api/students",
  `/api/students/${studentId}`,
  `/api/students/${studentId}/finance`,
  `/api/students/${studentId}/dorm`,
  `/api/students/${studentId}/tests`,
  "/api/parents",
  "/api/users",
  "/api/settings/classes",
  "/api/finance/summary",
  "/api/finance/debtors",
  "/api/finance/payments",
  "/api/teachers",
  "/api/staff",
  "/api/salaries",
  "/api/dorm/board",
  "/api/dorm/messages",
  "/api/kitchen/menu",
  "/api/tests",
  "/api/tests/stats",
  "/api/mentors",
  "/api/mentors/stats",
  "/api/ai-center/overview",
  `/api/ai-center/students/${studentId}`,
  "/api/reports",
];

describe("Ruxsatlar matritsasi (barcha rollar × asosiy endpointlar)", () => {
  it("kirmagan foydalanuvchi → 401 (hech qayerda 200 yoki 500 yo'q)", async () => {
    for (const url of GETS()) {
      const r = await as(app, null).get(url);
      expect([401, 403], url).toContain(r.statusCode);
    }
  });

  it("har rol: 500 yo'q; ruxsat bo'lmasa 403/404 — ma'lumot oqib chiqmaydi", async () => {
    const failures: string[] = [];
    for (const role of ROLES)
      for (const url of GETS()) {
        const r = await as(app, role).get(url);
        if (r.statusCode >= 500 || ![200, 403, 404].includes(r.statusCode))
          failures.push(`${role} ${url} → ${r.statusCode}`);
      }
    expect(failures).toEqual([]);
  });

  it("maxfiy bo'limlar: faqat tegishli rollar", async () => {
    const allowed = async (url: string) =>
      (
        await Promise.all(
          ROLES.map(async (r) => [r, (await as(app, r).get(url)).statusCode] as const),
        )
      )
        .filter(([, s]) => s === 200)
        .map(([r]) => r)
        .sort();
    expect(await allowed("/api/reports")).toEqual(["direktor"]);
    expect(await allowed("/api/finance/summary")).toEqual(["admin", "direktor"]);
    expect(await allowed("/api/salaries")).toEqual(["admin", "direktor"]);
    expect(await allowed("/api/dorm/board")).toEqual(["direktor", "tarbiyachi"]);
    expect(await allowed("/api/dashboard/summary")).toEqual(["direktor"]);
  });
});
