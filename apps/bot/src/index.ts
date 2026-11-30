import { Bot, GrammyError } from "grammy";
import { TelegramCodeSchema } from "@toshbekov/shared";

/**
 * ToshbekovSchool Telegram boti (alohida servis).
 * - Ota-ona ulanishi: maktab bergan 8 belgili kod (/start KOD yoki shunchaki kodni yuborish).
 * - Xabarlar navbati: har 2 soniyada API'dan yuborish vaqti kelgan xabarlarni oladi va yuboradi.
 * Bot bazaga to'g'ridan-to'g'ri ulanmaydi — faqat API ichki endpointlari (BOT_API_SECRET bilan).
 * Shaxsiy ma'lumot (xabar matni, telefon) logga yozilmaydi.
 */
const token = process.env.TELEGRAM_BOT_TOKEN;
const apiUrl = (
  process.env.API_INTERNAL_URL ??
  process.env.API_PUBLIC_URL ??
  "http://localhost:4000"
).replace(/\/+$/, "");
const secret = process.env.BOT_API_SECRET;
const POLL_MS = 2000;

const log = (msg: string): void => {
  process.stdout.write(`[bot] ${msg}\n`);
};

if (!token) {
  log("TELEGRAM_BOT_TOKEN berilmagan — bot ishga tushirilmadi.");
} else if (!secret) {
  log("BOT_API_SECRET berilmagan — bot ishga tushirilmadi.");
} else {
  const bot = new Bot(token);

  async function internal<T>(path: string, body: unknown = {}): Promise<T> {
    const res = await fetch(`${apiUrl}/api/internal${path}`, {
      method: "POST",
      headers: { "content-type": "application/json", "x-bot-secret": secret! },
      body: JSON.stringify(body),
    });
    if (!res.ok) throw new Error(`API ${res.status}`);
    return (await res.json()) as T;
  }

  async function link(chatId: number, raw: string) {
    const code = TelegramCodeSchema.safeParse(raw);
    if (!code.success) return false;
    const r = await internal<{ ok: boolean; fullName?: string }>("/telegram/link", {
      code: code.data,
      chatId: String(chatId),
    });
    return r.ok ? (r.fullName ?? "") : null;
  }

  const WELCOME =
    "Assalomu alaykum! Bu ToshbekovSchool boti.\n\nFarzandingiz haqidagi xabarlarni olish uchun maktab bergan 8 belgili kodni yuboring.";

  bot.command("start", async (ctx) => {
    const payload = ctx.match?.trim();
    if (!payload) return ctx.reply(WELCOME);
    const r = await link(ctx.chat.id, payload).catch(() => undefined);
    if (r === undefined)
      return ctx.reply("Xatolik yuz berdi, birozdan keyin qayta urinib ko'ring.");
    if (r === false || r === null)
      return ctx.reply("Kod noto'g'ri yoki muddati o'tgan. Maktabdan yangi kod so'rang.");
    return ctx.reply(
      `Ulandi${r ? `: ${r}` : ""}. Endi farzandingiz haqidagi xabarlar shu yerga keladi.`,
    );
  });

  bot.on("message:text", async (ctx) => {
    const r = await link(ctx.chat.id, ctx.message.text).catch(() => undefined);
    if (r === false) return ctx.reply(WELCOME);
    if (r === undefined)
      return ctx.reply("Xatolik yuz berdi, birozdan keyin qayta urinib ko'ring.");
    if (r === null)
      return ctx.reply("Kod noto'g'ri yoki muddati o'tgan. Maktabdan yangi kod so'rang.");
    return ctx.reply(
      `Ulandi${r ? `: ${r}` : ""}. Endi farzandingiz haqidagi xabarlar shu yerga keladi.`,
    );
  });

  bot.catch((err) => log(`xato: ${err.error instanceof Error ? err.error.name : "noma'lum"}`));

  /** Navbatdagi xabarlarni yuborish; natija API'ga qaytariladi (xato bo'lsa API qayta urinadi) */
  let busy = false;
  async function dispatch() {
    if (busy) return;
    busy = true;
    try {
      const { items } = await internal<{ items: { id: string; chatId: string; text: string }[] }>(
        "/outbox/claim",
      );
      for (const m of items) {
        try {
          await bot.api.sendMessage(m.chatId, m.text);
          await internal(`/outbox/${m.id}/result`, { ok: true });
        } catch (e) {
          const error =
            e instanceof GrammyError
              ? `Telegram ${e.error_code}: ${e.description}`
              : "Tarmoq xatosi";
          await internal(`/outbox/${m.id}/result`, { ok: false, error }).catch(() => undefined);
        }
      }
    } catch {
      // API vaqtincha javob bermasa — keyingi aylanishda qayta urinadi
    } finally {
      busy = false;
    }
  }
  setInterval(() => void dispatch(), POLL_MS);

  void bot.start({ onStart: (me) => log(`ishga tushdi: @${me.username}`) });
  const stop = () => void bot.stop();
  process.once("SIGINT", stop);
  process.once("SIGTERM", stop);
}
