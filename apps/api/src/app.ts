import Fastify from "fastify";
import cors from "@fastify/cors";
import type { Health } from "@toshbekov/shared";
import { prisma } from "./db";
import { registerAuth } from "./lib/auth";
import { registerErrorHandler } from "./lib/errors";
import { attendanceRoutes } from "./modules/attendance/routes";
import { dashboardRoutes } from "./modules/dashboard/routes";
import { meRoutes, parentsRoutes } from "./modules/parents/routes";
import { settingsRoutes } from "./modules/settings/routes";
import { studentsRoutes } from "./modules/students/routes";
import { timetableRoutes } from "./modules/timetable/routes";

export type AppOptions = {
  /** Dev "rolni almashtirish" (x-dev-role). Productionda doim o'chiq. */
  devRoleSwitch?: boolean;
  logger?: boolean;
};

export async function buildApp(opts: AppOptions = {}) {
  const isProd = process.env.NODE_ENV === "production";
  const app = Fastify({
    logger:
      (opts.logger ?? process.env.NODE_ENV !== "test")
        ? {
            // Sezgir ma'lumot logga tushmasligi uchun: auth headerlar va so'rov tanasi yozilmaydi
            redact: ["req.headers.authorization", "req.headers.cookie", "req.body"],
          }
        : false,
  });

  await app.register(cors, {
    origin: process.env.WEB_ORIGIN ?? true,
    methods: ["GET", "POST", "PATCH", "PUT", "DELETE"],
  });

  registerErrorHandler(app);
  registerAuth(app, { devRoleSwitch: !isProd && (opts.devRoleSwitch ?? true) });

  app.get("/health", async (_req, reply): Promise<Health> => {
    let db: Health["db"] = "ok";
    try {
      await prisma.$queryRaw`SELECT 1`;
    } catch {
      db = "error";
    }
    reply.code(db === "ok" ? 200 : 503);
    return { status: db === "ok" ? "ok" : "error", db, time: new Date().toISOString() };
  });

  app.get("/", async () => ({ message: "Salom! ToshbekovSchool API" }));

  await app.register(settingsRoutes, { prefix: "/api/settings" });
  await app.register(studentsRoutes, { prefix: "/api/students" });
  await app.register(parentsRoutes, { prefix: "/api/parents" });
  await app.register(meRoutes, { prefix: "/api/me" });
  await app.register(dashboardRoutes, { prefix: "/api/dashboard" });
  await app.register(timetableRoutes, { prefix: "/api/timetable" });
  await app.register(attendanceRoutes, { prefix: "/api" });

  return app;
}
