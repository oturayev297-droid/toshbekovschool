import type { TelegramLinkKind } from "./students";

/** Telegram bot javoblari (bot va testlar bitta manbadan foydalanadi) */
export const BOT_TEXT = {
  welcome:
    "Assalomu alaykum! Bu ToshbekovSchool boti.\n\nUlanish uchun saytdagi «Telegram ulash» havolasini bosing yoki maktab bergan 8 belgili kodni shu yerga yuboring.",
  badCode: "Kod noto'g'ri, muddati o'tgan yoki allaqachon ishlatilgan. Yangi kod oling.",
  failed: "Xatolik yuz berdi, birozdan keyin qayta urinib ko'ring.",
} as const;

/** Ulanish javobi rolga mos: direktor «ota-ona» deb chiqmaydi */
export function botLinkedText(kind: TelegramLinkKind | undefined, fullName?: string): string {
  const who = fullName ? ` (${fullName})` : "";
  if (kind === "director")
    return `Direktor sifatida ulandingiz${who}. Maktab hisobotlari va ogohlantirishlar shu yerga keladi.`;
  if (kind === "staff")
    return `Xodim sifatida ulandingiz${who}. Ishingizga oid xabarlar shu yerga keladi.`;
  if (kind === "student")
    return `O'quvchi sifatida ulandingiz${who}. Sizga oid xabarlar shu yerga keladi.`;
  return `Ota-ona sifatida ulandingiz${who}. Farzandingiz haqidagi xabarlar shu yerga keladi.`;
}

/** Bot navbatni tekshirish oralig'i (ms): BOT_POLL_MS env; standart 5000, chegaralar 1000–60000 */
export const BOT_POLL_DEFAULT_MS = 5000;
export function botPollMs(raw: string | undefined): number {
  const n = Number(raw);
  if (!raw || !Number.isFinite(n)) return BOT_POLL_DEFAULT_MS;
  return Math.min(60_000, Math.max(1_000, Math.round(n)));
}
