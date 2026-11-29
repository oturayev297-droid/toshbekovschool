import { createHash, randomBytes } from "node:crypto";
import type { FastifyReply, FastifyRequest } from "fastify";
import { SESSION_COOKIE, SESSION_DAYS } from "@toshbekov/shared";
import { prisma } from "../db";

const sha256 = (v: string) => createHash("sha256").update(v).digest("hex");

export type CookieOptions = { secure: boolean; sameSite: "lax" | "strict" | "none" };

/** Cookie sarlavhasidan qiymat olish (@fastify/cookie'siz) */
export function readCookie(req: FastifyRequest, name: string): string | null {
  const raw = req.headers.cookie;
  if (!raw) return null;
  for (const part of raw.split(";")) {
    const i = part.indexOf("=");
    if (i < 0) continue;
    if (part.slice(0, i).trim() === name) return decodeURIComponent(part.slice(i + 1).trim());
  }
  return null;
}

/** httpOnly cookie (JS o'qiy olmaydi); Secure — productionda; SameSite — sozlamadan */
export function setCookie(
  reply: FastifyReply,
  name: string,
  value: string,
  maxAgeSec: number,
  o: CookieOptions,
) {
  const parts = [
    `${name}=${encodeURIComponent(value)}`,
    "Path=/",
    "HttpOnly",
    `SameSite=${o.sameSite[0].toUpperCase()}${o.sameSite.slice(1)}`,
    `Max-Age=${maxAgeSec}`,
  ];
  if (o.secure || o.sameSite === "none") parts.push("Secure");
  const prev = reply.getHeader("set-cookie");
  const list = Array.isArray(prev) ? prev : prev ? [String(prev)] : [];
  reply.header("set-cookie", [...list, parts.join("; ")]);
}

export const clearCookie = (reply: FastifyReply, name: string, o: CookieOptions) =>
  setCookie(reply, name, "", 0, o);

/** Yangi sessiya: tasodifiy token cookie'ga, bazaga — faqat SHA-256 xeshi */
export async function createSession(
  reply: FastifyReply,
  userId: string,
  ua: string | undefined,
  o: CookieOptions,
) {
  const token = randomBytes(32).toString("base64url");
  await prisma.session.create({
    data: {
      userId,
      tokenHash: sha256(token),
      userAgent: ua?.slice(0, 200),
      expiresAt: new Date(Date.now() + SESSION_DAYS * 86_400_000),
    },
  });
  await prisma.user.update({ where: { id: userId }, data: { lastLoginAt: new Date() } });
  setCookie(reply, SESSION_COOKIE, token, SESSION_DAYS * 86_400, o);
}

/** Cookie'dagi sessiya (muddati o'tmagan) va foydalanuvchi */
export async function sessionFromRequest(req: FastifyRequest) {
  const token = readCookie(req, SESSION_COOKIE);
  if (!token) return null;
  const s = await prisma.session.findUnique({
    where: { tokenHash: sha256(token) },
    include: { user: true },
  });
  if (!s) return null;
  if (s.expiresAt < new Date()) {
    await prisma.session.deleteMany({ where: { id: s.id } });
    return null;
  }
  // Faollik vaqtini 5 daqiqada bir yangilash (har so'rovda yozmaslik uchun)
  if (Date.now() - s.lastSeenAt.getTime() > 300_000)
    await prisma.session.update({ where: { id: s.id }, data: { lastSeenAt: new Date() } });
  return s;
}

export async function deleteSessionByToken(req: FastifyRequest) {
  const token = readCookie(req, SESSION_COOKIE);
  if (token) await prisma.session.deleteMany({ where: { tokenHash: sha256(token) } });
}
