import { Bot, GrammyError } from "grammy";
import {
  BOT_TEXT,
  botLinkedText,
  botPollMs,
  TelegramLinkPayloadSchema,
  type TelegramLinkKind,
} from "@toshbekov/shared";
import { createShutdown, startWithConflictRetry } from "./lifecycle";

/**
 * ToshbekovSchool Telegram boti (alohida servis).
 * - Ulanish: deep link (https://t.me/<bot>?start=KOD → «Start» → /start KOD) yoki zaxira sifatida
 *   8 belgili kodni qo'lda yuborish. Javob rolga mos: direktor / xodim / ota-ona.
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
/** Navbatni tekshirish oralig'i: BOT_POLL_MS (standart 5 soniya) */
const POLL_MS = botPollMs(process.env.BOT_POLL_MS);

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

  type Linked = { ok: boolean; fullName?: string; kind?: TelegramLinkKind };

  /** false — kod emas; null — noto'g'ri/eskirgan/ishlatilgan; aks holda ulangan */
  async function link(chatId: number, raw: string): Promise<false | null | Linked> {
    const code = TelegramLinkPayloadSchema.safeParse(raw);
    if (!code.success) return false;
    const r = await internal<Linked>("/telegram/link", { code: code.data, chatId: String(chatId) });
    return r.ok ? r : null;
  }

  async function reply(chatId: number, raw: string, emptyIsWelcome: boolean) {
    if (!raw) return emptyIsWelcome ? BOT_TEXT.welcome : BOT_TEXT.badCode;
    const r = await link(chatId, raw).catch(() => undefined);
    if (r === undefined) return BOT_TEXT.failed;
    if (r === false) return emptyIsWelcome ? BOT_TEXT.badCode : BOT_TEXT.welcome;
    if (r === null) return BOT_TEXT.badCode;
    return botLinkedText(r.kind, r.fullName);
  }

  // Deep link: «Start» bosilganda /start KOD keladi; KOD bo'lmasa — salomlashish
  bot.command("start", async (ctx) =>
    ctx.reply(await reply(ctx.chat.id, ctx.match?.trim() ?? "", true)),
  );

  // Zaxira: kodni qo'lda yuborish
  bot.on("message:text", async (ctx) =>
    ctx.reply(await reply(ctx.chat.id, ctx.message.text.trim(), false)),
  );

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
  const dispatchTimer = setInterval(() => void dispatch(), POLL_MS);

  // Deploy paytida Railway eski nusxani SIGTERM bilan to'xtatadi: Telegram ulanishi darrov bo'shatiladi
  const { shutdown, isStopping } = createShutdown(bot, {
    log,
    exit: (code) => process.exit(code),
    cleanup: () => clearInterval(dispatchTimer),
  });
  process.once("SIGINT", () => void shutdown("SIGINT"));
  process.once("SIGTERM", () => void shutdown("SIGTERM"));

  // 409 (eski nusxa hali ishlayapti) — kutib qayta urinadi; boshqa xato — avvalgidek yiqiladi
  void startWithConflictRetry(bot, {
    log,
    isStopping,
    onStart: (me) => log(`ishga tushdi: @${me.username}, navbat har ${POLL_MS / 1000} soniyada`),
  });
}
