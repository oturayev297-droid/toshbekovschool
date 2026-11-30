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
  return `Ota-ona sifatida ulandingiz${who}. Farzandingiz haqidagi xabarlar shu yerga keladi.`;
}
