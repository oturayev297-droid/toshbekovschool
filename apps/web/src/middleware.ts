import { NextResponse, type NextRequest } from "next/server";

/**
 * /api/* proksi (next.config rewrite → API) uchun haqiqiy mijoz IP'si (API'dagi login cheklovi uchun).
 * Vercel `x-real-ip` ni o'zi qo'yadi va mijoz yuborgan qiymatni ustidan yozadi — soxtalab bo'lmaydi.
 * Shuning uchun unga faqat Vercel'da (VERCEL=1) ishoniladi; lokal sinovda WEB_TRUST_REAL_IP=1.
 * API bu IP'ga faqat WEB_PROXY_SECRET (API'dagi bilan bir xil) to'g'ri bo'lsa ishonadi.
 * Mijoz yuborgan x-ts-* sarlavhalar har doim olib tashlanadi. Sir berilmagan bo'lsa — hech narsa
 * qo'shilmaydi (API Vercel serveri IP'sini ko'radi, xavfsiz tomonga).
 */
const CLIENT_IP_HEADER = "x-ts-client-ip";
const PROXY_AUTH_HEADER = "x-ts-proxy-auth";

export function middleware(req: NextRequest) {
  const headers = new Headers(req.headers);
  headers.delete(CLIENT_IP_HEADER);
  headers.delete(PROXY_AUTH_HEADER);
  const secret = process.env.WEB_PROXY_SECRET;
  const onVercel = process.env.VERCEL === "1" || process.env.WEB_TRUST_REAL_IP === "1";
  const ip = onVercel ? req.headers.get("x-real-ip")?.trim() : undefined;
  if (process.env.API_PROXY_TARGET && secret && ip) {
    headers.set(CLIENT_IP_HEADER, ip);
    headers.set(PROXY_AUTH_HEADER, secret);
  }
  return NextResponse.next({ request: { headers } });
}

export const config = { matcher: "/api/:path*" };
