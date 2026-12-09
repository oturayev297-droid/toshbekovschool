import { GrammyError } from "grammy";
import { describe, expect, it, vi } from "vitest";
import { createShutdown, startWithConflictRetry, type PollingBot } from "../src/lifecycle";

/** Telegram'ga ulanmaydigan soxta xato va soxta bot */
const tgError = (code: number) =>
  new GrammyError(
    `Call to 'getUpdates' failed! (${code})`,
    { ok: false, error_code: code, description: "test", parameters: {} },
    "getUpdates",
    {},
  );

function fakeBot(startResults: (Error | undefined)[]): PollingBot & {
  start: ReturnType<typeof vi.fn>;
  stop: ReturnType<typeof vi.fn>;
} {
  const queue = [...startResults];
  return {
    start: vi.fn(async () => {
      const r = queue.shift();
      if (r) throw r;
    }),
    stop: vi.fn(async () => undefined),
  };
}

describe("startWithConflictRetry", () => {
  it("409 bo'lsa kutib qayta urinadi va ogohlantirish yozadi", async () => {
    const bot = fakeBot([tgError(409), tgError(409), undefined]);
    const log = vi.fn();
    const sleep = vi.fn(async () => undefined);
    await startWithConflictRetry(bot, { log, sleep });
    expect(bot.start).toHaveBeenCalledTimes(3);
    expect(sleep).toHaveBeenCalledTimes(2);
    expect(sleep).toHaveBeenCalledWith(5_000);
    expect(log.mock.calls[0]?.[0]).toMatch(/^409: eski nusxa to'xtashini kutyapman \(1\/12/);
  });

  it("12 marta qayta urinishdan keyin 409 xatosini tashlaydi", async () => {
    const err = tgError(409);
    const bot = fakeBot(Array.from({ length: 20 }, () => err));
    const log = vi.fn();
    const sleep = vi.fn(async () => undefined);
    await expect(startWithConflictRetry(bot, { log, sleep })).rejects.toBe(err);
    expect(bot.start).toHaveBeenCalledTimes(13); // 1 + 12 qayta urinish
    expect(sleep).toHaveBeenCalledTimes(12);
    expect(log.mock.calls.at(-1)?.[0]).toMatch(/12 marta qayta urinildi/);
  });

  it.each([
    ["401 (token xato)", tgError(401)],
    ["oddiy xato", new Error("tarmoq")],
  ])("boshqa xatoda (%s) darrov yiqiladi", async (_name, err) => {
    const bot = fakeBot([err, undefined]);
    const sleep = vi.fn(async () => undefined);
    await expect(startWithConflictRetry(bot, { log: vi.fn(), sleep })).rejects.toBe(err);
    expect(bot.start).toHaveBeenCalledTimes(1);
    expect(sleep).not.toHaveBeenCalled();
  });

  it("to'xtatish boshlangan bo'lsa qayta urinmaydi", async () => {
    const bot = fakeBot([tgError(409), undefined]);
    let stopping = false;
    const sleep = vi.fn(async () => {
      stopping = true;
    });
    await startWithConflictRetry(bot, { log: vi.fn(), sleep, isStopping: () => stopping });
    expect(bot.start).toHaveBeenCalledTimes(1);
  });
});

describe("createShutdown", () => {
  it("SIGTERM da bot.stop() kutiladi, tozalanadi va exit(0)", async () => {
    const bot = fakeBot([]);
    const exit = vi.fn();
    const cleanup = vi.fn();
    const { shutdown, isStopping } = createShutdown(bot, { log: vi.fn(), exit, cleanup });
    await shutdown("SIGTERM");
    expect(bot.stop).toHaveBeenCalledTimes(1);
    expect(cleanup).toHaveBeenCalledTimes(1);
    expect(exit).toHaveBeenCalledWith(0);
    expect(isStopping()).toBe(true);
    await shutdown("SIGTERM"); // takroriy signal
    expect(bot.stop).toHaveBeenCalledTimes(1);
  });

  it("bot.stop() 10 soniyada tugamasa exit(1)", async () => {
    vi.useFakeTimers();
    try {
      const bot = fakeBot([]);
      bot.stop.mockImplementation(() => new Promise(() => undefined));
      const exit = vi.fn();
      const { shutdown } = createShutdown(bot, { log: vi.fn(), exit });
      void shutdown("SIGTERM");
      await vi.advanceTimersByTimeAsync(9_999);
      expect(exit).not.toHaveBeenCalled();
      await vi.advanceTimersByTimeAsync(1);
      expect(exit).toHaveBeenCalledWith(1);
    } finally {
      vi.useRealTimers();
    }
  });
});
