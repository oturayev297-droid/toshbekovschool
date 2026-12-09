import { GrammyError } from "grammy";

/**
 * Bot ishga tushishi va to'xtashi (deploy paytida eski va yangi nusxa ustma-ust kelishi uchun).
 * - Ishga tushishda Telegram 409 (boshqa nusxa hali getUpdates qilyapti) bo'lsa — kutib qayta uriniladi.
 * - Boshqa har qanday xato avvalgidek darrov tashlanadi (yashirilmaydi).
 * - SIGTERM/SIGINT da `bot.stop()` kutiladi, chiqish qattiq chegara bilan.
 */

/** Telegram bilan ishlaydigan qism — testda soxta obyekt beriladi */
export interface PollingBot {
  start(options?: { onStart?: (me: { username?: string }) => void | Promise<void> }): Promise<void>;
  stop(): Promise<void>;
}

export const CONFLICT_RETRY_DELAY_MS = 5_000;
export const CONFLICT_MAX_RETRIES = 12;
export const SHUTDOWN_TIMEOUT_MS = 10_000;

export function isConflict(e: unknown): boolean {
  return e instanceof GrammyError && e.error_code === 409;
}

const wait = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

export interface StartOptions {
  onStart?: (me: { username?: string }) => void | Promise<void>;
  /** Oddiy log (stdout) — ogohlantirishlar ham shu yerga, error sifatida emas */
  log: (msg: string) => void;
  /** to'xtatish boshlangan bo'lsa true — qayta urinish to'xtaydi */
  isStopping?: () => boolean;
  sleep?: (ms: number) => Promise<void>;
  delayMs?: number;
  maxRetries?: number;
}

/**
 * `bot.start()` ni ishga tushiradi; faqat 409 da `delayMs` kutib qayta urinadi (eng ko'pi
 * `maxRetries` marta). Urinishlar tugasa yoki boshqa xato bo'lsa — xato tashlanadi.
 */
export async function startWithConflictRetry(bot: PollingBot, opts: StartOptions): Promise<void> {
  const sleep = opts.sleep ?? wait;
  const delayMs = opts.delayMs ?? CONFLICT_RETRY_DELAY_MS;
  const maxRetries = opts.maxRetries ?? CONFLICT_MAX_RETRIES;
  for (let retries = 0; ; retries++) {
    try {
      await bot.start({ onStart: opts.onStart });
      return;
    } catch (e) {
      if (!isConflict(e) || opts.isStopping?.()) throw e;
      if (retries >= maxRetries) {
        opts.log(
          `409: ${maxRetries} marta qayta urinildi, boshqa nusxa hali ishlayapti — bot to'xtatiladi`,
        );
        throw e;
      }
      opts.log(
        `409: eski nusxa to'xtashini kutyapman (${retries + 1}/${maxRetries}, ${delayMs / 1000} s)`,
      );
      await sleep(delayMs);
      if (opts.isStopping?.()) return;
    }
  }
}

export interface ShutdownOptions {
  log: (msg: string) => void;
  exit: (code: number) => void;
  /** chiqishdan oldin qo'shimcha tozalash (masalan navbat taymerini to'xtatish) */
  cleanup?: () => void;
  timeoutMs?: number;
}

/**
 * Signal kelganda chaqiriladigan funksiya yasaydi: `bot.stop()` kutiladi, so'ng exit(0).
 * `timeoutMs` ichida tugamasa — exit(1). Takroriy signal e'tiborsiz qoldiriladi.
 */
export function createShutdown(bot: PollingBot, opts: ShutdownOptions) {
  let stopping = false;
  const shutdown = async (signal: string): Promise<void> => {
    if (stopping) return;
    stopping = true;
    opts.log(`${signal}: to'xtatilyapti`);
    opts.cleanup?.();
    const timer = setTimeout(() => {
      opts.log(
        `to'xtash ${(opts.timeoutMs ?? SHUTDOWN_TIMEOUT_MS) / 1000} s dan oshdi — majburan chiqildi`,
      );
      opts.exit(1);
    }, opts.timeoutMs ?? SHUTDOWN_TIMEOUT_MS);
    timer.unref?.();
    try {
      await bot.stop();
      clearTimeout(timer);
      opts.exit(0);
    } catch {
      clearTimeout(timer);
      opts.exit(1);
    }
  };
  return { shutdown, isStopping: () => stopping };
}
