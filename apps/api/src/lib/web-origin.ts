import type { FastifyRequest } from "fastify";
import { PROXY_AUTH_HEADER, proxyAuthOk } from "./client-ip";

/**
 * Web domeni (Host). Uni web middleware /api/* proksida qo'yadi. Bir nechta domen bo'lishi mumkin:
 * asosiy domen, www va eski *.vercel.app. Google'ga ketish (redirect_uri) va Google'dan qaytish
 * so'rov kelgan domenning o'zida bo'lishi kerak. Aks holda state/sessiya cookie'si boshqa domenda
 * qoladi, chunki cookie domenga bog'langan.
 */
export const WEB_HOST_HEADER = "x-ts-web-host";

/** WEB_ORIGIN (vergul bilan) → ruxsat etilgan web manzillar ro'yxati */
export function webOriginList(env: NodeJS.ProcessEnv = process.env): string[] {
  return (env.WEB_ORIGIN ?? "http://localhost:3000")
    .split(",")
    .map((s) => s.trim().replace(/\/+$/, ""))
    .filter(Boolean);
}

/**
 * So'rov qaysi web domeni orqali kelgan. Sarlavhaga faqat proksi siri (WEB_PROXY_SECRET) to'g'ri
 * bo'lsa va domen WEB_ORIGIN ro'yxatida bo'lsa ishoniladi. Aks holda null qaytadi va sozlamadagi
 * standart manzil ishlatiladi.
 */
export function requestWebOrigin(
  req: FastifyRequest,
  allowed: readonly string[],
  secret: string | undefined = process.env.WEB_PROXY_SECRET,
): string | null {
  const host = req.headers[WEB_HOST_HEADER];
  if (typeof host !== "string" || !proxyAuthOk(req.headers[PROXY_AUTH_HEADER], secret)) return null;
  const h = host.trim().toLowerCase();
  if (!/^[a-z0-9.-]+(:\d+)?$/.test(h)) return null;
  return [`https://${h}`, `http://${h}`].find((o) => allowed.includes(o)) ?? null;
}
