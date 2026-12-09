import { createHash, timingSafeEqual } from "node:crypto";
import { isIP } from "node:net";
import type { FastifyRequest } from "fastify";

/**
 * Mijozning haqiqiy IP manzili (login cheklovi uchun).
 *
 * Production zanjiri: brauzer → Vercel (web, /api/* proksi) → Railway edge → API.
 * - Railway domeni ochiq, shuning uchun `X-Forwarded-For` ni istalgan kishi soxtalashtira oladi.
 *   Fastify `trustProxy` faqat Railway edge (CGNAT 100.64.0.0/10) va loopback'ga ishonadi:
 *   `req.ip` = Railway edge ko'rgan ulanish manzili (to'g'ridan-to'g'ri mijoz yoki Vercel serveri).
 * - Vercel orqali kelgan so'rovda `req.ip` Vercel serverining IP'si (hamma foydalanuvchi uchun umumiy).
 *   Haqiqiy IP'ni web middleware `x-ts-client-ip` da beradi; unga FAQAT `x-ts-proxy-auth` sirimiz
 *   (WEB_PROXY_SECRET, Vercel va API'da bir xil) to'g'ri bo'lsa ishoniladi.
 * - Sir yo'q yoki noto'g'ri — `req.ip` ishlatiladi (xavfsiz tomonga: soxta sarlavha hech narsa bermaydi).
 */
export const CLIENT_IP_HEADER = "x-ts-client-ip";
export const PROXY_AUTH_HEADER = "x-ts-proxy-auth";
const MIN_SECRET = 32;

/** Railway edge + loopback. `true` (har qanday proksiga ishonish) ataylab qo'llanmaydi. */
export const RAILWAY_TRUST = "loopback,100.64.0.0/10";

export function trustProxyFromEnv(env: NodeJS.ProcessEnv = process.env): string | false {
  const v = env.TRUST_PROXY?.trim();
  if (v === undefined || v === "") return env.NODE_ENV === "production" ? RAILWAY_TRUST : false;
  if (v === "false" || v === "0") return false;
  if (v === "true" || /^\d+$/.test(v))
    throw new Error("TRUST_PROXY: true yoki son emas, ishonchli manzillar (CIDR) ro'yxati kerak");
  return v;
}

const digest = (s: string) => createHash("sha256").update(s).digest();

export function proxyAuthOk(header: unknown, secret: string | undefined): boolean {
  if (!secret || secret.length < MIN_SECRET || typeof header !== "string") return false;
  return timingSafeEqual(digest(header), digest(secret));
}

/** IPv4-mapped IPv6 → IPv4; IPv6 — kichik harf */
function normalizeIp(ip: string): string {
  const s = ip.trim().toLowerCase();
  const m = /^::ffff:(\d{1,3}(?:\.\d{1,3}){3})$/.exec(s);
  return m ? m[1]! : s;
}

export type ClientIp = { ip: string; source: "web-proxy" | "edge" };

export function clientIp(
  req: FastifyRequest,
  secret: string | undefined = process.env.WEB_PROXY_SECRET,
): ClientIp {
  const fwd = req.headers[CLIENT_IP_HEADER];
  if (typeof fwd === "string" && proxyAuthOk(req.headers[PROXY_AUTH_HEADER], secret)) {
    const ip = normalizeIp(fwd);
    if (isIP(ip)) return { ip, source: "web-proxy" };
  }
  return { ip: normalizeIp(req.ip), source: "edge" };
}

/**
 * Cheklov kaliti: IPv4 — to'liq manzil; IPv6 — /64 tarmoq (bitta abonentda butun /64 bo'ladi,
 * aks holda manzilni almashtirib cheklovni chetlab o'tish oson).
 */
export function ipBucket(ip: string): string {
  if (isIP(ip) !== 6) return ip;
  const [head = "", tail = ""] = ip.split("::");
  const h = head ? head.split(":") : [];
  const t = tail ? tail.split(":") : [];
  const full = ip.includes("::") ? [...h, ...Array(8 - h.length - t.length).fill("0"), ...t] : h;
  return `${full
    .slice(0, 4)
    .map((x) => x.replace(/^0+(?=.)/, ""))
    .join(":")}::/64`;
}
