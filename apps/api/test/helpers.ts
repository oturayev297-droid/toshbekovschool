import type { Role } from "@toshbekov/shared";
import { buildApp } from "../src/app";
import { prisma } from "../src/db";

export type TestApp = Awaited<ReturnType<typeof buildApp>>;

/** Rol bilan so'rov (dev "rolni almashtirish" headeri). role = null — headersiz */
export function as(app: TestApp, role: Role | null) {
  return withHeaders(app, role ? { "x-dev-role": role } : {});
}

/** Aniq foydalanuvchi nomidan so'rov (dev: x-dev-user) — "faqat o'z farzandi" sinovlari uchun */
export function asUser(app: TestApp, userId: string) {
  return withHeaders(app, { "x-dev-user": userId });
}

function withHeaders(app: TestApp, headers: Record<string, string>) {
  return {
    get: (url: string) => app.inject({ method: "GET", url, headers }),
    post: (url: string, payload: unknown) =>
      app.inject({ method: "POST", url, headers, payload: payload as object }),
    patch: (url: string, payload: unknown) =>
      app.inject({ method: "PATCH", url, headers, payload: payload as object }),
    put: (url: string, payload: unknown) =>
      app.inject({ method: "PUT", url, headers, payload: payload as object }),
    del: (url: string) => app.inject({ method: "DELETE", url, headers }),
  };
}

/** Test bazasini tozalash (faqat *_test bazada) */
export async function resetDb() {
  if (!process.env.DATABASE_URL?.includes("_test")) throw new Error("Faqat test bazasi tozalanadi");
  await prisma.$executeRawUnsafe(`
    TRUNCATE TABLE "student_subjects", "student_parent", "attendance", "timetable", "students",
      "parents", "teachers", "staff", "subjects", "classes", "rooms", "dorm_rooms",
      "school_settings", "tuition_plans", "payments", "tests", "test_attempts", "dorm_logs",
      "users" RESTART IDENTITY CASCADE;
  `);
}
