import { z } from "zod";

/** 9 ta rol (PLAN.md 2-bo'lim) */
export const ROLES = [
  "direktor",
  "zavuch",
  "admin",
  "oqituvchi",
  "tarbiyachi",
  "psixolog",
  "oshpaz",
  "otaona",
  "oquvchi",
] as const;
export const RoleSchema = z.enum(ROLES);
export type Role = z.infer<typeof RoleSchema>;

/**
 * Ruxsat turi: full — o'qish va yozish; view — faqat o'qish;
 * own — faqat o'ziga / o'z farzandi / o'z guruhiga tegishli ma'lumot; none — yo'q.
 */
export type Access = "full" | "own" | "view" | "none";

/** Bo'limlar (resurslar) — API va UI shu kalitlar bilan ishlaydi */
export const RESOURCES = [
  "dashboard",
  "students",
  "schedule",
  "attendance",
  "teacherQuality",
  "finance",
  "staff",
  "dorm",
  "iq",
  "behaviorGeneral",
  "psychologistNotes",
  "healthNotes",
  "kitchen",
  "tests",
  "aiCenter",
  "aiMentors",
  "settings",
] as const;
export type Resource = (typeof RESOURCES)[number];

const row = (
  direktor: Access,
  zavuch: Access,
  admin: Access,
  oqituvchi: Access,
  tarbiyachi: Access,
  psixolog: Access,
  oshpaz: Access,
  otaona: Access,
  oquvchi: Access,
): Record<Role, Access> => ({
  direktor,
  zavuch,
  admin,
  oqituvchi,
  tarbiyachi,
  psixolog,
  oshpaz,
  otaona,
  oquvchi,
});

/**
 * Ruxsatlar matritsasi — yagona manba (API middleware va Sozlamalar sahifasidagi jadval).
 * Ustunlar: direktor, zavuch, admin, o'qituvchi, tarbiyachi, psixolog, oshpaz, ota-ona, o'quvchi.
 */
export const PERMISSIONS: Record<Resource, Record<Role, Access>> = {
  dashboard: row("full", "none", "none", "none", "none", "none", "none", "none", "none"),
  // Zavuch o'quvchini yaratadi va tahrirlaydi (4-bosqich); tasdiqlash — faqat direktor
  students: row("full", "full", "full", "own", "own", "view", "none", "own", "none"),
  schedule: row("full", "full", "none", "own", "none", "none", "none", "none", "own"),
  attendance: row("full", "full", "none", "own", "none", "none", "none", "none", "none"),
  teacherQuality: row("full", "full", "none", "none", "none", "none", "none", "none", "none"),
  finance: row("full", "none", "full", "none", "none", "none", "none", "own", "none"),
  staff: row("full", "none", "full", "own", "own", "none", "own", "none", "none"),
  dorm: row("full", "none", "none", "none", "full", "none", "none", "own", "none"),
  iq: row("full", "none", "none", "none", "none", "view", "none", "none", "none"),
  behaviorGeneral: row("full", "view", "none", "none", "none", "view", "none", "none", "none"),
  psychologistNotes: row("full", "none", "none", "none", "none", "full", "none", "none", "none"),
  healthNotes: row("full", "none", "none", "none", "full", "view", "none", "none", "none"),
  kitchen: row("full", "none", "full", "none", "none", "none", "full", "own", "own"),
  tests: row("full", "full", "none", "own", "none", "none", "none", "own", "own"),
  aiCenter: row("full", "view", "none", "own", "none", "view", "none", "own", "own"),
  aiMentors: row("full", "view", "none", "own", "none", "none", "none", "own", "own"),
  settings: row("full", "none", "none", "none", "none", "none", "none", "none", "none"),
};

export type Action = "read" | "write";

/** Rol shu bo'limda shu amalni bajara oladimi (own — egalik tekshiruvi alohida, handler ichida) */
export function can(role: Role, resource: Resource, action: Action): boolean {
  const a = PERMISSIONS[resource][role];
  if (a === "none") return false;
  if (action === "read") return true;
  return a === "full" || a === "own";
}
