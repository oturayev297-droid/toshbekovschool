/**
 * API manzili (brauzerdan).
 * - Productionda (Vercel): API_PROXY_TARGET berilsa — web o'z domenidagi `/api/*` orqali API'ga
 *   murojaat qiladi (next.config rewrites). Sessiya cookie'si birinchi tomon (first-party) bo'ladi —
 *   Safari/iPhone ham uchinchi tomon cookie'sini to'smaydi, CORS kerak emas.
 * - Aks holda: NEXT_PUBLIC_API_URL (dev: http://localhost:4000).
 */
export const API_BASE =
  process.env.NEXT_PUBLIC_API_PROXY === "1"
    ? ""
    : (process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:4000");
