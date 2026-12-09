import { NextResponse, type NextRequest } from "next/server";

/**
 * /api/* proksi (next.config rewrite → API) uchun haqiqiy mijoz IP'si (API'dagi login cheklovi uchun).
 * Vercel `x-real-ip` ni o'zi qo'yadi va mijoz yuborgan qiymatni ustidan yozadi — soxtalab bo'lmaydi.
 * Shuning uchun unga faqat Vercel'da (VERCEL=1) ishoniladi; lokal sinovda WEB_TRUST_REAL_IP=1.
 * API bu IP'ga faqat WEB_PROXY_SECRET (API'dagi bilan bir xil) to'g'ri bo'lsa ishonadi.
 * Mijoz yuborgan x-ts-* sarlavhalar har doim olib tashlanadi. Sir berilmagan bo'lsa — hech narsa
 * qo'shilmaydi (API Vercel serveri IP'sini ko'radi, xavfsiz tomonga).
 *
 * `x-ts-web-host` — so'rov kelgan web domeni (toshbekovschool.uz, www yoki eski *.vercel.app).
 * Google kirishda API Google'ga ketish va qaytishni shu domenda qiladi, chunki cookie domenga
 * bog'langan. API domenni faqat sir to'g'ri va domen WEB_ORIGIN ro'yxatida bo'lsa qabul qiladi.
 */
const CLIENT_IP_HEADER = "x-ts-client-ip";
const PROXY_AUTH_HEADER = "x-ts-proxy-auth";
const WEB_HOST_HEADER = "x-ts-web-host";

export function middleware(req: NextRequest) {
  const headers = new Headers(req.headers);
  headers.delete(CLIENT_IP_HEADER);
  headers.delete(PROXY_AUTH_HEADER);
  headers.delete(WEB_HOST_HEADER);
  const secret = process.env.WEB_PROXY_SECRET;
  if (process.env.API_PROXY_TARGET && secret) {
    const onVercel = process.env.VERCEL === "1" || process.env.WEB_TRUST_REAL_IP === "1";
    const ip = onVercel ? req.headers.get("x-real-ip")?.trim() : undefined;
    if (ip) headers.set(CLIENT_IP_HEADER, ip);
    headers.set(WEB_HOST_HEADER, req.nextUrl.host);
    headers.set(PROXY_AUTH_HEADER, secret);
  }
  return NextResponse.next({ request: { headers } });
}

export const config = { matcher: "/api/:path*" };
