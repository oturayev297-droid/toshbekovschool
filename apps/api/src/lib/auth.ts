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

declare module "fastify" {
  interface FastifyRequest {
    /** Joriy foydalanuvchi roli. Auth 12-bosqichda; hozircha faqat dev "rolni almashtirish". */
    role: Role | null;
    /** Joriy foydalanuvchi id (dev: x-dev-user yoki shu roldagi birinchi faol foydalanuvchi) */
    userId: string | null;
    /** userId hali aniqlanmagan (dangasa: faqat kerak bo'lganda DB'dan) */
    userResolved: boolean;
  }
}

const header = (req: FastifyRequest, name: string) => {
  const raw = req.headers[name];
  return Array.isArray(raw) ? raw[0] : raw;
};

/**
 * Rolni aniqlash. Dev rejimida `x-dev-role` (rolni almashtirish) va ixtiyoriy `x-dev-user`
 * (aniq foydalanuvchi; uning roli olinadi). Productionda ikkalasi e'tiborsiz — auth (12-bosqich)
 * bo'lmaguncha rol yo'q → 401.
 */
export function registerAuth(app: FastifyInstance, opts: { devRoleSwitch: boolean }) {
  app.decorateRequest("role", null);
  app.decorateRequest("userId", null);
  app.decorateRequest("userResolved", false);
  app.addHook("onRequest", async (req) => {
    req.role = null;
    req.userId = null;
    req.userResolved = false;
    if (!opts.devRoleSwitch) return;

    const devUser = header(req, DEV_USER_HEADER);
    if (devUser) {
      const user = await prisma.user
        .findFirst({ where: { id: devUser, active: true }, select: { id: true, role: true } })
        .catch(() => null);
      if (user) {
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
