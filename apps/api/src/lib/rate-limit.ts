/**
 * Kirish urinishlarini cheklash (xotirada; bitta API nusxasi uchun yetarli).
 * Kalit: IP + login. 15 daqiqada 5 ta muvaffaqiyatsiz urinishdan keyin — 429.
 * Bir IP dan barcha loginlar bo'yicha 30 ta — 429 (ko'p hisobni sinab ko'rishga qarshi).
 */
const WINDOW_MS = 15 * 60_000;
export const MAX_PER_LOGIN = 5;
const MAX_PER_IP = 30;

const hits = new Map<string, number[]>();

const recent = (key: string, now: number) => {
  const list = (hits.get(key) ?? []).filter((t) => now - t < WINDOW_MS);
  hits.set(key, list);
  return list;
};

export function isLimited(ip: string, login: string, now = Date.now()) {
  return (
    recent(`l|${ip}|${login}`, now).length >= MAX_PER_LOGIN ||
    recent(`i|${ip}`, now).length >= MAX_PER_IP
  );
}

export function recordFailure(ip: string, login: string, now = Date.now()) {
  recent(`l|${ip}|${login}`, now).push(now);
  recent(`i|${ip}`, now).push(now);
}

export function clearFailures(ip: string, login: string) {
  hits.delete(`l|${ip}|${login}`);
}

/** Testlar uchun */
export function resetRateLimit() {
  hits.clear();
}
