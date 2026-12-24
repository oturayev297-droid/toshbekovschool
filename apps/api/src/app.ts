import Fastify from "fastify";
import cors from "@fastify/cors";
import type { Health } from "@toshbekov/shared";
import { prisma } from "./db";
import { registerAuth } from "./lib/auth";
import { registerErrorHandler } from "./lib/errors";
import { clientIp, PROXY_AUTH_HEADER, trustProxyFromEnv } from "./lib/client-ip";
import { webOriginList } from "./lib/web-origin";
import { academicRoutes } from "./modules/academic/routes";
import { attendanceRoutes } from "./modules/attendance/routes";
import { authRoutes, type GoogleExchange } from "./modules/auth/routes";
import { usersRoutes } from "./modules/users/routes";
import { dashboardRoutes } from "./modules/dashboard/routes";
import { financeRoutes } from "./modules/finance/routes";
import { paymentFlowRoutes } from "./modules/payment-flow/routes";
import { peopleRoutes } from "./modules/people/routes";
import { dormRoutes } from "./modules/dorm/routes";
import { internalRoutes } from "./modules/internal/routes";
import { backupRoutes } from "./modules/backup/routes";
import { publicReceiptsRoutes, receiptsRoutes } from "./modules/receipts/routes";
import { kitchenRoutes } from "./modules/kitchen/routes";
import { testsRoutes } from "./modules/tests/routes";
import { testsAiRoutes } from "./modules/tests/ai-routes";
import { type AiRunner, createAiRunner } from "./modules/tests/ai-jobs";
import { geminiPdfTestAi, type PdfTestAi } from "./ai/test-pdf";
import { mentorsRoutes } from "./modules/mentors/routes";
import { aiCenterRoutes } from "./modules/ai-center/routes";
import { geminiSummarizer, reportsRoutes, type Summarizer } from "./modules/reports/routes";
import { geminiAnalyzer, type Analyzer } from "./ai/analysis";
import { geminiMentor, type MentorLlm } from "./ai/llm";
import { meRoutes, parentsRoutes } from "./modules/parents/routes";
import { settingsRoutes } from "./modules/settings/routes";
import { studentsRoutes } from "./modules/students/routes";
import { timetableRoutes } from "./modules/timetable/routes";

export type AppOptions = {
  /** Dev "rolni almashtirish" (x-dev-role). Productionda doim o'chiq. */
  devRoleSwitch?: boolean;
  logger?: boolean;
  /** Testlar uchun: Google token almashinuvini soxtalashtirish */
  googleExchange?: GoogleExchange;
  /** Testlar uchun: AI mentor javobini soxtalashtirish */
  mentorLlm?: MentorLlm;
  /** Testlar uchun: AI tahlilni soxtalashtirish */
  analyzer?: Analyzer;
  /** Testlar uchun: hisobot AI xulosasini soxtalashtirish */
  summarizer?: Summarizer;
  /** Testlar uchun: PDF→test AI ni soxtalashtirish */
  pdfTestAi?: PdfTestAi;
  /** Testlar uchun: AI kaliti bormi (standart — GEMINI_API_KEY) */
  aiConfigured?: () => boolean;
  /** Fon ishlarini API ishga tushganda tiklash va boshlash (testlarda o'chiq) */
  aiRunnerAutoStart?: boolean;
  /** Testlar uchun: Fastify trustProxy (standart — TRUST_PROXY env / productionda Railway edge) */
  trustProxy?: string | false;
};

/** Ruxsat etilgan web manzillar (WEB_ORIGIN, vergul bilan); dev'da istalgan localhost porti ham */
function corsOrigin(isProd: boolean) {
  const list = webOriginList();
  return (origin: string | undefined, cb: (err: Error | null, allow: boolean) => void) => {
    if (!origin) return cb(null, true);
    if (list.includes(origin)) return cb(null, true);
    if (!isProd && /^http:\/\/(localhost|127\.0\.0\.1):\d+$/.test(origin)) return cb(null, true);
    cb(null, false);
  };
}

export async function buildApp(opts: AppOptions = {}) {
  const isProd = process.env.NODE_ENV === "production";
  const app = Fastify({
    // Faqat Railway edge'ning X-Forwarded-For'iga ishoniladi (lib/client-ip.ts)
    trustProxy: opts.trustProxy ?? trustProxyFromEnv(),
    logger:
      (opts.logger ?? process.env.NODE_ENV !== "test")
        ? {
            // Sezgir ma'lumot logga tushmasligi uchun: auth headerlar va so'rov tanasi yozilmaydi
            redact: [
              "req.headers.authorization",
              "req.headers.cookie",
              'req.headers["x-backup-secret"]',
              `req.headers["${PROXY_AUTH_HEADER}"]`,
              "req.body",
            ],
          }
        : false,
  });

  await app.register(cors, {
    origin: corsOrigin(isProd),
    // Sessiya cookie'si bilan (web va API boshqa manzilda)
    credentials: true,
    methods: ["GET", "POST", "PATCH", "PUT", "DELETE"],
  });

  registerErrorHandler(app);
  const devRoleSwitch = !isProd && (opts.devRoleSwitch ?? true);
  registerAuth(app, { devRoleSwitch });

  const sameSite = (process.env.COOKIE_SAMESITE ?? "lax") as "lax" | "strict" | "none";
  const googleId = process.env.GOOGLE_CLIENT_ID;
  const googleSecret = process.env.GOOGLE_CLIENT_SECRET;
  await app.register(authRoutes, {
    prefix: "/api/auth",
    cookie: { secure: isProd, sameSite },
    webOrigin: webOriginList()[0] ?? "http://localhost:3000",
    webOrigins: webOriginList(),
    apiUrl: process.env.API_PUBLIC_URL ?? `http://localhost:${process.env.PORT ?? 4000}`,
    devRoleSwitch,
    google: googleId && googleSecret ? { clientId: googleId, clientSecret: googleSecret } : null,
    googleExchange: opts.googleExchange,
  });
  await app.register(usersRoutes, { prefix: "/api/users" });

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

  // Proksi zanjirini tekshirish: API qaysi IP'ni ko'rmoqda (faqat so'rovchining o'z IP'si qaytadi)
  app.get("/api/meta/client-ip", async (req) => clientIp(req));

  await app.register(settingsRoutes, { prefix: "/api/settings" });
  await app.register(studentsRoutes, { prefix: "/api/students" });
  await app.register(parentsRoutes, { prefix: "/api/parents" });
  await app.register(meRoutes, { prefix: "/api/me" });
  await app.register(dashboardRoutes, { prefix: "/api/dashboard" });
  await app.register(timetableRoutes, { prefix: "/api/timetable" });
  await app.register(attendanceRoutes, { prefix: "/api" });
  await app.register(academicRoutes, { prefix: "/api/academic" });
  await app.register(financeRoutes, { prefix: "/api/finance" });
  await app.register(paymentFlowRoutes, { prefix: "/api" });
  await app.register(receiptsRoutes, { prefix: "/api/receipts" });
  await app.register(publicReceiptsRoutes, { prefix: "/api/public/receipts" });
  await app.register(peopleRoutes, { prefix: "/api" });
  await app.register(dormRoutes, { prefix: "/api/dorm" });
  await app.register(internalRoutes, { prefix: "/api/internal" });
  await app.register(backupRoutes, { prefix: "/api/internal/backup" });
  await app.register(kitchenRoutes, { prefix: "/api/kitchen" });
  const pdfTestAi = opts.pdfTestAi ?? geminiPdfTestAi;
  const aiRunner = createAiRunner(pdfTestAi, (msg) => app.log.warn(msg));
  app.decorate("aiTestRunner", aiRunner);
  if (opts.aiRunnerAutoStart ?? process.env.NODE_ENV !== "test")
    app.addHook("onReady", async () => {
      await aiRunner.recover();
      aiRunner.kick();
    });
  await app.register(testsAiRoutes, {
    prefix: "/api/tests/ai",
    ai: pdfTestAi,
    runner: aiRunner,
    aiConfigured: opts.aiConfigured,
  });
  await app.register(testsRoutes, { prefix: "/api/tests", devRoleSwitch });
  await app.register(mentorsRoutes, {
    prefix: "/api/mentors",
    llm: opts.mentorLlm ?? geminiMentor,
  });
  await app.register(aiCenterRoutes, {
    prefix: "/api/ai-center",
    analyzer: opts.analyzer ?? geminiAnalyzer,
  });
  await app.register(reportsRoutes, {
    prefix: "/api/reports",
    summarize: opts.summarizer ?? geminiSummarizer,
  });

  return app;
}

declare module "fastify" {
  interface FastifyInstance {
    aiTestRunner: AiRunner;
  }
}
