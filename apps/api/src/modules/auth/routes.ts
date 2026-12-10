import { randomBytes } from "node:crypto";
import type { FastifyInstance, FastifyRequest } from "fastify";
import {
  type AuthConfig,
  type AuthUser,
  ChangePasswordSchema,
  LoginSchema,
  type MyProfile,
  normalizePhone,
  ProfileUpdateSchema,
  type TelegramCode,
} from "@toshbekov/shared";
import { prisma } from "../../db";
import { audit } from "../../lib/audit";
import { currentUserId, loginBlockReason } from "../../lib/auth";
import { cancelPendingFor, issueSelfLinkToken } from "../../lib/telegram";
import { AppError } from "../../lib/errors";
import { hashPassword, verifyDummy, verifyPassword } from "../../lib/password";
import { clientIp } from "../../lib/client-ip";
import { requestWebOrigin } from "../../lib/web-origin";
import { clearFailures, isLimited, overLimit, recordFailure } from "../../lib/rate-limit";
import {
  clearCookie,
  type CookieOptions,
  createSession,
  deleteSessionByToken,
  readCookie,
  setCookie,
} from "../../lib/session";
import { SESSION_COOKIE } from "@toshbekov/shared";

/** O'z Telegram tokeni: foydalanuvchiga 10 daqiqada 5 ta */
export const SELF_CODE_LIMIT = 5;
const SELF_CODE_WINDOW_MS = 10 * 60_000;

/** Google'dan olingan foydalanuvchi ma'lumoti (testlarda soxtalashtiriladi) */
export type GoogleProfile = { email: string; emailVerified: boolean };
export type GoogleExchange = (code: string, redirectUri: string) => Promise<GoogleProfile>;

export type AuthRoutesOptions = {
  cookie: CookieOptions;
  /** Standart web manzili (Google'dan keyin qaytish uchun, proksisiz so'rovlarda) */
  webOrigin: string;
  /** Ruxsat etilgan web manzillar (WEB_ORIGIN): proksi orqali kelgan so'rov shu domenda qoladi */
  webOrigins?: readonly string[];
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
  /**
   * Proksi (web domeni) orqali kelgan so'rov: Google'ga ketish va qaytish shu domenning o'zida
   * bo'ladi (cookie'lar domenga bog'langan). Proksisiz: API_PUBLIC_URL va standart WEB_ORIGIN.
   */
  const target = (req: FastifyRequest) => {
    const origin = requestWebOrigin(req, o.webOrigins ?? [o.webOrigin]);
    return {
      web: origin ?? o.webOrigin,
      redirectUri: `${origin ?? o.apiUrl}/api/auth/google/callback`,
    };
  };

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
    const { ip } = clientIp(req);
    if (isLimited(ip, login))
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
      recordFailure(ip, login);
      throw new AppError("UNAUTHORIZED", "Telefon/login yoki parol noto'g'ri");
    }
    const blocked = await loginBlockReason(user);
    if (blocked) throw new AppError("FORBIDDEN", blocked);
    clearFailures(ip, login);
    await createSession(reply, user.id, req.headers["user-agent"], o.cookie);
    return { user: toAuthUser(user) };
  });

  app.get("/me", async (req): Promise<{ user: AuthUser }> => {
    if (!req.viaSession || !req.userId) throw new AppError("UNAUTHORIZED", "Tizimga kirish kerak");
    const user = await prisma.user.findUniqueOrThrow({ where: { id: req.userId } });
    return { user: toAuthUser(user) };
  });

  /** O'z profilim */
  app.get("/profile", async (req): Promise<MyProfile> => {
    if (!req.viaSession || !req.userId) throw new AppError("UNAUTHORIZED", "Tizimga kirish kerak");
    const u = await prisma.user.findUniqueOrThrow({
      where: { id: req.userId },
      include: {
        parent: true,
        teacher: { include: { subject: true } },
        student: {
          include: {
            class: true,
            subjects: { include: { subject: true }, orderBy: { slot: "asc" } },
          },
        },
        telegramLinks: { where: { chatId: { not: null } } },
      },
    });
    const [firstName, ...rest] = u.fullName.split(" ");
    return {
      id: u.id,
      fullName: u.fullName,
      firstName,
      lastName: rest.join(" "),
      role: u.role,
      phone: u.phone,
      email: u.email,
      login: u.login,
      hasPassword: !!u.passwordHash,
      // Ota-onalar ro'yxati bilan bir xil manba: telegramLinked belgisi ham hisobga olinadi
      telegramLinked:
        u.telegramLinks.length > 0 || !!u.parent?.telegramChatId || !!u.parent?.telegramLinked,
      lastLoginAt: u.lastLoginAt?.toISOString() ?? null,
      canEditName: u.role !== "oquvchi",
      teacher: u.teacher ? { subject: u.teacher.subject?.name ?? null } : null,
      student: u.student
        ? {
            className: u.student.class
              ? `${u.student.class.grade}-${u.student.class.letter}`
              : null,
            subjects: u.student.subjects.map((x) => x.subject.name),
          }
        : null,
    };
  });

  /** Ism-familiyani o'zgartirish: hisob, o'qituvchi va ota-ona yozuvida bir xil bo'ladi */
  app.patch("/profile", async (req) => {
    if (!req.viaSession || !req.userId) throw new AppError("UNAUTHORIZED", "Tizimga kirish kerak");
    const { firstName, lastName } = ProfileUpdateSchema.parse(req.body);
    const u = await prisma.user.findUniqueOrThrow({ where: { id: req.userId } });
    if (u.role === "oquvchi")
      throw new AppError("FORBIDDEN", "O'quvchi ism-familiyasini zavuch o'zgartiradi");
    const fullName = `${firstName} ${lastName}`;
    await prisma.$transaction(async (tx) => {
      await tx.user.update({ where: { id: u.id }, data: { fullName } });
      await tx.teacher.updateMany({ where: { userId: u.id }, data: { fullName } });
      await tx.parent.updateMany({ where: { userId: u.id }, data: { fullName } });
      await audit(req, "user.rename", "user", u.id, { from: u.fullName, to: fullName }, tx);
    });
    return { fullName };
  });

  /**
   * O'z Telegramimni ulash (har qanday rol, faqat o'z hisobi — foydalanuvchi id sessiyadan,
   * so'rovdan emas): bir martalik token (10 daqiqa, bazada xesh) va deep link.
   * Allaqachon ulangan bo'lsa — 409 (avval «Uzish»). Cheklov: foydalanuvchiga 10 daqiqada 5 ta.
   * Ota-ona token bilan ulanganda bot uni ota-ona yozuvi sifatida bog'laydi (xabarlar o'sha chatga).
   */
  app.post("/telegram/code", async (req, reply): Promise<TelegramCode> => {
    const userId = req.role ? await currentUserId(req) : null;
    if (!userId) throw new AppError("UNAUTHORIZED", "Tizimga kirish kerak");
    const user = await prisma.user.findUnique({
      where: { id: userId },
      include: { parent: true, telegramLinks: { where: { chatId: { not: null } } } },
    });
    if (!user) throw new AppError("UNAUTHORIZED", "Tizimga kirish kerak");
    if (user.telegramLinks.length || user.parent?.telegramChatId || user.parent?.telegramLinked)
      throw new AppError("CONFLICT", "Telegram allaqachon ulangan");
    if (overLimit(`tg-self:${userId}`, clientIp(req).ip, SELF_CODE_LIMIT, SELF_CODE_WINDOW_MS))
      throw new AppError(
        "TOO_MANY_REQUESTS",
        "Juda ko'p urinish. Bir necha daqiqadan keyin qayta urinib ko'ring",
      );
    const res = await issueSelfLinkToken(userId);
    await audit(req, "telegram.code", "user", userId);
    reply.code(201);
    return res;
  });

  /**
   * O'z Telegramimni uzish (har qanday rol): xodim ulanishi va (ota-ona bo'lsa) ota-ona chati.
   * Shu chatlarga navbatdagi xabarlar bekor qilinadi; audit logga yoziladi.
   */
  app.post("/telegram/unlink", async (req) => {
    const userId = req.role ? await currentUserId(req) : null;
    if (!userId) throw new AppError("UNAUTHORIZED", "Tizimga kirish kerak");
    const done = await prisma.$transaction(async (tx) => {
      const links = await tx.telegramLink.findMany({ where: { userId, chatId: { not: null } } });
      const parent = await tx.parent.findUnique({ where: { userId } });
      const chats = [
        ...links.map((l) => l.chatId!),
        ...(parent?.telegramChatId ? [parent.telegramChatId] : []),
      ];
      if (!chats.length && !parent?.telegramLinked) return null;
      // Ishlatilmagan kodlar ham bekor (eski havola bilan qayta ulanib bo'lmasin)
      await tx.telegramLink.deleteMany({ where: { userId } });
      if (parent)
        await tx.parent.update({
          where: { id: parent.id },
          data: {
            telegramChatId: null,
            telegramLinked: false,
            telegramCode: null,
            telegramCodeExpiresAt: null,
          },
        });
      const cancelled = await cancelPendingFor(tx, chats);
      await audit(req, "telegram.unlink", "user", userId, { cancelled }, tx);
      return { cancelled };
    });
    if (!done) throw new AppError("CONFLICT", "Telegram ulanmagan");
    return { unlinked: true, cancelled: done.cancelled };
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
  app.get("/google/start", async (req, reply) => {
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
      redirect_uri: target(req).redirectUri,
      response_type: "code",
      scope: "openid email",
      state,
      prompt: "select_account",
    }).toString();
    return reply.redirect(url.toString());
  });

  app.get("/google/callback", async (req, reply) => {
    const q = req.query as { code?: string; state?: string; error?: string };
    const { web, redirectUri } = target(req);
    const back = (error?: string) =>
      reply.redirect(`${web}/login${error ? `?error=${error}` : ""}`);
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
    return reply.redirect(`${web}/`);
  });
}
