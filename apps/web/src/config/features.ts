/**
 * Maket (mock) bo'limlari faqat dev'da ko'rinadi. Productionda (Vercel) — faqat haqiqiy API bilan
 * ishlaydigan bo'limlar; qolganlari menyudan yashiriladi va manzil ochilsa "tayyorlanmoqda" chiqadi.
 * Mahalliy production build'da maketni ko'rish uchun: NEXT_PUBLIC_SHOW_MOCK=1.
 */
export const SHOW_MOCK =
  process.env.NODE_ENV !== "production" || process.env.NEXT_PUBLIC_SHOW_MOCK === "1";

/**
 * Haqiqiy (API bilan ishlaydigan) bo'limlar — yangi bo'lim haqiqiy bo'lganda shu ro'yxatga qo'shiladi.
 * Prefiks bo'yicha: "/direktor/oquvchilar" → "/direktor/oquvchilar/123" ham.
 * Kabinet ildizi (masalan "/direktor") faqat aniq mos kelsa.
 */
export const LIVE_ROUTES = [
  "/direktor",
  "/direktor/oquvchilar",
  "/direktor/tasdiq",
  "/direktor/dars-jadvali",
  "/direktor/sozlamalar",
  "/direktor/moliya",
  "/direktor/oqituvchilar",
  "/direktor/xodimlar",
  "/zavuch/oquvchilar",
  "/zavuch/jadval",
  "/zavuch/davomat",
  "/zavuch/sifat",
  "/zavuch/akademik",
  "/oqituvchi",
  "/oqituvchi/guruhlar",
  "/oqituvchi/davomat",
  "/oqituvchi/jadval",
  "/oquvchi/jadval",
  "/ota-ona",
  "/ota-ona/tolov",
  "/ota-ona/yotoqxona",
  "/direktor/yotoqxona",
  "/buxgalter",
  "/buxgalter/oqituvchilar",
  "/buxgalter/xodimlar",
  "/buxgalter/oquvchilar",
  "/buxgalter/kvitansiya",
  "/ota-ona/kvitansiya",
  "/tarbiyachi",
  "/tarbiyachi/xabarlar",
  "/tarbiyachi/jadval",
  "/oshpaz",
  "/direktor/oshxona",
  "/ota-ona/menyu",
  "/oquvchi/menyu",
  "/direktor/testlar",
  "/oqituvchi/testlar",
  "/oquvchi/testlar",
  "/ota-ona/testlar",
  "/oquvchi/mentor",
  "/oquvchi/reja",
  "/ota-ona/hisobot",
  "/direktor/ai-markaz",
  "/direktor/ai-xodim",
  "/psixolog",
  "/psixolog/oquvchilar",
  "/direktor/profil",
  "/zavuch/profil",
  "/oqituvchi/profil",
  "/oquvchi/profil",
  "/ota-ona/profil",
  "/buxgalter/profil",
  "/tarbiyachi/profil",
  "/oshpaz/profil",
  "/psixolog/profil",
] as const;

const ROOTS = new Set([
  "/direktor",
  "/zavuch",
  "/oqituvchi",
  "/oquvchi",
  "/ota-ona",
  "/buxgalter",
  "/tarbiyachi",
  "/oshpaz",
  "/psixolog",
]);

/** Bo'lim productionda ochiqmi (dev'da — hammasi) */
export function isLive(pathname: string): boolean {
  if (SHOW_MOCK) return true;
  return LIVE_ROUTES.some((r) =>
    ROOTS.has(r) ? pathname === r : pathname === r || pathname.startsWith(`${r}/`),
  );
}
