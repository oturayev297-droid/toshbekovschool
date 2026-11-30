import type { FastifyInstance, FastifyRequest } from "fastify";
import {
  type Access,
  type Action,
  can,
  DEV_ROLE_HEADER,
  DEV_USER_HEADER,
  PERMISSIONS,
  type Resource,
  type Role,
  RoleSchema,
} from "@toshbekov/shared";
import { prisma } from "../db";
import { AppError } from "./errors";
import { sessionFromRequest } from "./session";

declare module "fastify" {
  interface FastifyRequest {
    /** Joriy foydalanuvchi roli: sessiyadan (login) yoki dev rejimida sarlavhadan */
    role: Role | null;
    /** Joriy foydalanuvchi id (sessiya; dev: x-dev-user yoki shu roldagi birinchi faol foydalanuvchi) */
    userId: string | null;
    /** userId hali aniqlanmagan (dangasa: faqat kerak bo'lganda DB'dan) */
    userResolved: boolean;
    /** So'rov sessiya (login) orqalimi */
    viaSession: boolean;
  }
}

const header = (req: FastifyRequest, name: string) => {
  const raw = req.headers[name];
  return Array.isArray(raw) ? raw[0] : raw;
};

/**
 * Kirishga ruxsat: tasdiqlanmagan (yoki rad etilgan/arxivlangan) o'quvchi kira olmaydi;
 * ota-ona — kamida bitta faol farzandi bo'lsagina. Qaytadi: rad sababi (o'zbekcha) yoki null.
 */
export async function loginBlockReason(user: { id: string; role: Role; active: boolean }) {
  if (!user.active) return "Hisob o'chirilgan — maktabga murojaat qiling";
  if (user.role === "oquvchi") {
    const s = await prisma.student.findUnique({ where: { userId: user.id } });
    if (!s || s.archivedAt || s.status !== "faol")
      return "Hisob hali tasdiqlanmagan — maktab tasdiqlashini kuting";
  }
  if (user.role === "otaona") {
    const n = await prisma.student.count({
      where: {
        status: "faol",
        archivedAt: null,
        parents: { some: { parent: { userId: user.id } } },
      },
    });
    if (n === 0) return "Hisob hali tasdiqlanmagan — maktab tasdiqlashini kuting";
  }
  return null;
}

/**
 * Rolni aniqlash:
 * 1) sessiya cookie (login) — asosiy yo'l, productionda yagona yo'l;
 * 2) faqat dev rejimida va sessiya bo'lmasa: `x-dev-user` (aniq foydalanuvchi) yoki `x-dev-role`.
 * Productionda dev sarlavhalari butunlay e'tiborsiz (avtotest bilan tekshiriladi).
 */
export function registerAuth(app: FastifyInstance, opts: { devRoleSwitch: boolean }) {
  app.decorateRequest("role", null);
  app.decorateRequest("userId", null);
  app.decorateRequest("userResolved", false);
  app.decorateRequest("viaSession", false);
  app.addHook("onRequest", async (req) => {
    req.role = null;
    req.userId = null;
    req.userResolved = false;
    req.viaSession = false;

    const session = await sessionFromRequest(req).catch(() => null);
    if (session) {
      // Tasdiqlanmagan o'quvchi/ota-ona yoki o'chirilgan hisob — sessiya bekor
      if (await loginBlockReason(session.user)) {
        await prisma.session.deleteMany({ where: { id: session.id } });
        return;
      }
      req.role = session.user.role;
      req.userId = session.user.id;
      req.userResolved = true;
      req.viaSession = true;
      return;
    }
    if (!opts.devRoleSwitch) return;

    const devUser = header(req, DEV_USER_HEADER);
    if (devUser) {
      const user = await prisma.user.findFirst({ where: { id: devUser } }).catch(() => null);
      if (user && !(await loginBlockReason(user))) {
        req.role = user.role;
        req.userId = user.id;
        req.userResolved = true;
      }
      return;
    }
    const parsed = RoleSchema.safeParse(header(req, DEV_ROLE_HEADER));
    if (parsed.success) req.role = parsed.data;
  });
}

/** Joriy foydalanuvchi id: kerak bo'lganda aniqlanadi (dev: shu roldagi birinchi faol foydalanuvchi) */
export async function currentUserId(req: FastifyRequest): Promise<string | null> {
  if (req.userResolved || !req.role) return req.userId;
  const user = await prisma.user.findFirst({
    where: { role: req.role, active: true },
    orderBy: { createdAt: "asc" },
    select: { id: true },
  });
  req.userId = user?.id ?? null;
  req.userResolved = true;
  return req.userId;
}

/** Rolning bo'limdagi kirish darajasi (full | own | view | none) */
export const accessOf = (req: FastifyRequest, resource: Resource): Access =>
  req.role ? PERMISSIONS[resource][req.role] : "none";

/** preHandler: rol bo'limda amalni bajara oladimi (RBAC, shared PERMISSIONS matritsasi) */
export const requirePermission =
  (resource: Resource, action: Action) => async (req: FastifyRequest) => {
    if (!req.role) throw new AppError("UNAUTHORIZED", "Tizimga kirish kerak");
    if (!can(req.role, resource, action))
      throw new AppError("FORBIDDEN", "Bu amal uchun ruxsatingiz yo'q");
  };

/**
 * preHandler: faqat to'liq huquqli rollar (masalan, o'quvchini yaratish/tahrirlash —
 * "own" huquqli ota-ona yoki o'qituvchi bu amallarni bajara olmaydi).
 */
export const requireFull = (resource: Resource) => async (req: FastifyRequest) => {
  if (!req.role) throw new AppError("UNAUTHORIZED", "Tizimga kirish kerak");
  if (PERMISSIONS[resource][req.role] !== "full")
    throw new AppError("FORBIDDEN", "Bu amal uchun ruxsatingiz yo'q");
};

/** preHandler: faqat ko'rsatilgan rollar (masalan, o'quvchi yaratish — faqat zavuch) */
export const requireRole =
  (...roles: Role[]) =>
  async (req: FastifyRequest) => {
    if (!req.role) throw new AppError("UNAUTHORIZED", "Tizimga kirish kerak");
    if (!roles.includes(req.role))
      throw new AppError("FORBIDDEN", "Bu amal uchun ruxsatingiz yo'q");
  };
