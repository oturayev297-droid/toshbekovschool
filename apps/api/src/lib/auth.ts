import type { FastifyInstance, FastifyRequest } from "fastify";
import {
  type Action,
  can,
  DEV_ROLE_HEADER,
  type Resource,
  type Role,
  RoleSchema,
} from "@toshbekov/shared";
import { AppError } from "./errors";

declare module "fastify" {
  interface FastifyRequest {
    /** Joriy foydalanuvchi roli. Auth 12-bosqichda; hozircha faqat dev "rolni almashtirish". */
    role: Role | null;
  }
}

/**
 * Rolni aniqlash. Dev rejimida `x-dev-role` headeri orqali (rolni almashtirish).
 * Productionda bu header e'tiborsiz qoldiriladi — auth (12-bosqich) bo'lmaguncha rol yo'q → 401.
 */
export function registerAuth(app: FastifyInstance, opts: { devRoleSwitch: boolean }) {
  app.decorateRequest("role", null);
  app.addHook("onRequest", async (req) => {
    req.role = null;
    if (!opts.devRoleSwitch) return;
    const raw = req.headers[DEV_ROLE_HEADER];
    const parsed = RoleSchema.safeParse(Array.isArray(raw) ? raw[0] : raw);
    if (parsed.success) req.role = parsed.data;
  });
}

/** preHandler: rol bo'limda amalni bajara oladimi (RBAC, shared PERMISSIONS matritsasi) */
export const requirePermission =
  (resource: Resource, action: Action) => async (req: FastifyRequest) => {
    if (!req.role) throw new AppError("UNAUTHORIZED", "Tizimga kirish kerak");
    if (!can(req.role, resource, action))
      throw new AppError("FORBIDDEN", "Bu amal uchun ruxsatingiz yo'q");
  };
