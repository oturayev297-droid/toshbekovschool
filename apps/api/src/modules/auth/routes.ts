import { randomBytes } from "node:crypto";
import type { FastifyInstance } from "fastify";
import {
  type AuthConfig,
  type AuthUser,
  ChangePasswordSchema,
  LoginSchema,
  normalizePhone,
} from "@toshbekov/shared";
import { prisma } from "../../db";
import { loginBlockReason } from "../../lib/auth";
import { AppError } from "../../lib/errors";
import { hashPassword, verifyDummy, verifyPassword } from "../../lib/password";
import { clearFailures, isLimited, recordFailure } from "../../lib/rate-limit";
import {
  clearCookie,
  type CookieOptions,
  createSession,
  deleteSessionByToken,
  readCookie,
  setCookie,
} from "../../lib/session";
import { SESSION_COOKIE } from "@toshbekov/shared";

/** Google'dan olingan foydalanuvchi ma'lumoti (testlarda soxtalashtiriladi) */
export type GoogleProfile = { email: string; emailVerified: boolean };
export type GoogleExchange = (code: string, redirectUri: string) => Promise<GoogleProfile>;

export type AuthRoutesOptions = {
  cookie: CookieOptions;
  /** Web manzili (Google'dan keyin qaytish uchun) */
  webOrigin: string;
  /** API'ning tashqi manzili (redirect URI: <apiUrl>/api/auth/google/callback) */
  apiUrl: string;
  devRoleSwitch: boolean;
  google: { clientId: string; clientSecret: string } | null;
  googleExchange?: GoogleExchange;
};

const STATE_COOKIE = "ts_oauth_state";

const toAuthUser = (u: {
  id: string;
  fullName: string;
  role: AuthUser["role"];
  mustChangePassword: boolean;
}): AuthUser => ({
  id: u.id,
  fullName: u.fullName,
  role: u.role,
  mustChangePassword: u.mustChangePassword,
});

/**
 * Haqiqiy Google token almashinuvi: code → id_token (to'g'ridan-to'g'ri Google'dan TLS orqali
 * olinadi, shuning uchun imzo qayta tekshirilmaydi — Google hujjatiga mos).
 */
const realExchange =
  (clientId: string, clientSecret: string): GoogleExchange =>
  async (code, redirectUri) => {
    const res = await fetch("https://oauth2.googleapis.com/token", {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        code,
        client_id: clientId,
        client_secret: clientSecret,
        redirect_uri: redirectUri,
        grant_type: "authorization_code",
      }),
    });
    if (!res.ok) throw new Error("google_token");
    const json = (await res.json()) as { id_token?: string };
    if (!json.id_token) throw new Error("google_token");
    const payload = JSON.parse(
      Buffer.from(json.id_token.split(".")[1], "base64url").toString("utf8"),
    ) as { email?: string; email_verified?: boolean; aud?: string };
    if (payload.aud !== clientId || !payload.email) throw new Error("google_token");
    return { email: payload.email.toLowerCase(), emailVerified: !!payload.email_verified };
  };

export async function authRoutes(app: FastifyInstance, o: AuthRoutesOptions) {
  const exchange =
    o.googleExchange ?? (o.google ? realExchange(o.google.clientId, o.google.clientSecret) : null);
  const redirectUri = `${o.apiUrl}/api/auth/google/callback`;

  app.get("/config", async (): Promise<AuthConfig> => ({
    google: !!(o.google || o.googleExchange),
    devRoleSwitch: o.devRoleSwitch,
  }));

  // --- Telefon / login + parol ---
  app.post("/login", async (req, reply): Promise<{ user: AuthUser }> => {
    const body = LoginSchema.parse(req.body);
    const login = body.login.includes("@")
      ? body.login.toLowerCase()
      : body.login.startsWith("+") || /^\d/.test(body.login)
        ? normalizePhone(body.login)
        : body.login.toLowerCase();
    if (isLimited(req.ip, login))
      throw new AppError(
        "TOO_MANY_REQUESTS",
        "Juda ko'p urinish. 15 daqiqadan keyin qayta urinib ko'ring",
      );
    const user = await prisma.user.findFirst({
      where: { OR: [{ login }, { phone: login }, { email: login }] },
    });
    const ok = user?.passwordHash
      ? await verifyPassword(body.password, user.passwordHash)
      : await verifyDummy(body.password);
    if (!user || !ok) {
      recordFailure(req.ip, login);
      throw new AppError("UNAUTHORIZED", "Telefon/login yoki parol noto'g'ri");
    }
    const blocked = await loginBlockReason(user);
    if (blocked) throw new AppError("FORBIDDEN", blocked);
    clearFailures(req.ip, login);
    await createSession(reply, user.id, req.headers["user-agent"], o.cookie);
    return { user: toAuthUser(user) };
  });

  app.get("/me", async (req): Promise<{ user: AuthUser }> => {
    if (!req.viaSession || !req.userId) throw new AppError("UNAUTHORIZED", "Tizimga kirish kerak");
    const user = await prisma.user.findUniqueOrThrow({ where: { id: req.userId } });
    return { user: toAuthUser(user) };
  });

  app.post("/logout", async (req, reply) => {
    await deleteSessionByToken(req);
    clearCookie(reply, SESSION_COOKIE, o.cookie);
    return { ok: true };
  });

  /** Barcha qurilmalardan chiqish: foydalanuvchining hamma sessiyalari o'chadi */
  app.post("/logout-all", async (req, reply) => {
    if (!req.viaSession || !req.userId) throw new AppError("UNAUTHORIZED", "Tizimga kirish kerak");
    const r = await prisma.session.deleteMany({ where: { userId: req.userId } });
    clearCookie(reply, SESSION_COOKIE, o.cookie);
    return { ended: r.count };
  });

  /** Parolni almashtirish (bir martalik paroldan keyin majburiy). Boshqa sessiyalar yopiladi */
  app.post("/change-password", async (req, reply) => {
    if (!req.viaSession || !req.userId) throw new AppError("UNAUTHORIZED", "Tizimga kirish kerak");
    const body = ChangePasswordSchema.parse(req.body);
    const user = await prisma.user.findUniqueOrThrow({ where: { id: req.userId } });
    if (!user.passwordHash || !(await verifyPassword(body.currentPassword, user.passwordHash)))
      throw new AppError("VALIDATION_ERROR", "Ma'lumotlarda xato bor", {
        currentPassword: "Joriy parol noto'g'ri",
      });
    await prisma.user.update({
      where: { id: user.id },
      data: { passwordHash: await hashPassword(body.newPassword), mustChangePassword: false },
    });
    await prisma.session.deleteMany({ where: { userId: user.id } });
    await createSession(reply, user.id, req.headers["user-agent"], o.cookie);
    return { ok: true };
  });

  // --- Google bilan kirish: HISOB YARATILMAYDI, faqat mavjud email bo'yicha topiladi ---
  app.get("/google/start", async (_req, reply) => {
    if (!o.google)
      throw new AppError(
        "CONFLICT",
        "Google bilan kirish hali sozlanmagan — telefon va parol bilan kiring",
      );
    const state = randomBytes(16).toString("base64url");
    setCookie(reply, STATE_COOKIE, state, 600, o.cookie);
    const url = new URL("https://accounts.google.com/o/oauth2/v2/auth");
    url.search = new URLSearchParams({
      client_id: o.google.clientId,
      redirect_uri: redirectUri,
      response_type: "code",
      scope: "openid email",
      state,
      prompt: "select_account",
    }).toString();
    return reply.redirect(url.toString());
  });

  app.get("/google/callback", async (req, reply) => {
    const q = req.query as { code?: string; state?: string; error?: string };
    const back = (error?: string) =>
      reply.redirect(`${o.webOrigin}/login${error ? `?error=${error}` : ""}`);
    const state = readCookie(req, STATE_COOKIE);
    clearCookie(reply, STATE_COOKIE, o.cookie);
    if (!exchange) return back("google_off");
    if (q.error || !q.code || !q.state || q.state !== state) return back("google_failed");
    let profile: GoogleProfile;
    try {
      profile = await exchange(q.code, redirectUri);
    } catch {
      return back("google_failed");
    }
    if (!profile.emailVerified) return back("google_failed");
    const user = await prisma.user.findUnique({ where: { email: profile.email } });
    if (!user) return back("not_found");
    if (await loginBlockReason(user)) return back("not_approved");
    await createSession(reply, user.id, req.headers["user-agent"], o.cookie);
    return reply.redirect(`${o.webOrigin}/`);
  });
}
