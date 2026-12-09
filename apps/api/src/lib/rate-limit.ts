import { ipBucket } from "./client-ip";

/**
 * Kirish urinishlarini cheklash (xotirada; bitta API nusxasi uchun yetarli, deploy'da nolga tushadi).
 * IP — `clientIp()` dan (haqiqiy mijoz IP'si; IPv6 — /64 tarmoq).
 * - login + IP: 15 daqiqada 5 ta xato → shu IP'dan shu loginga 429. Boshqa IP'dan shu login
 *   ishlayveradi — bitta loginni hamma uchun bloklab bo'lmaydi.
 * - IP: 15 daqiqada barcha loginlar bo'yicha 100 ta xato → 429 (ko'p hisobni sinashga qarshi).
 *   Maktab Wi-Fi'si kabi umumiy NAT ortidagi ko'p foydalanuvchini hisobga olib, chegara yuqori.
 */
const WINDOW_MS = 15 * 60_000;
export const MAX_PER_LOGIN = 5;
export const MAX_PER_IP = 100;
/** Xotira o'sib ketmasligi uchun: shundan oshsa eskirgan yozuvlar tozalanadi */
const SWEEP_AT = 10_000;

const hits = new Map<string, number[]>();
let lastSweep = 0;

const recent = (key: string, now: number) => {
  const list = (hits.get(key) ?? []).filter((t) => now - t < WINDOW_MS);
  if (list.length) hits.set(key, list);
  else hits.delete(key);
  return list;
};

const loginKey = (ip: string, login: string) => `l|${ipBucket(ip)}|${login}`;
const ipKey = (ip: string) => `i|${ipBucket(ip)}`;

export function isLimited(ip: string, login: string, now = Date.now()) {
  return (
    recent(loginKey(ip, login), now).length >= MAX_PER_LOGIN ||
    recent(ipKey(ip), now).length >= MAX_PER_IP
  );
}

function push(key: string, now: number) {
  const list = recent(key, now);
  list.push(now);
  hits.set(key, list);
}

export function recordFailure(ip: string, login: string, now = Date.now()) {
  push(loginKey(ip, login), now);
  push(ipKey(ip), now);
  if (hits.size > SWEEP_AT && now - lastSweep > 60_000) {
    lastSweep = now;
    for (const k of [...hits.keys()]) recent(k, now);
  }
}

export function clearFailures(ip: string, login: string) {
  hits.delete(loginKey(ip, login));
}

/** Testlar uchun */
export function resetRateLimit() {
  hits.clear();
  generic.clear();
  lastSweep = 0;
}

export function rateLimitSize() {
  return hits.size;
}

/**
 * Umumiy oddiy cheklov (masalan, ommaviy QR sahifasi): kalit bo'yicha oynada `max` ta so'rov.
 * true — chegaradan oshdi (so'rov rad etiladi). IP — clientIp() dan, IPv6 /64 bo'yicha.
 */
const generic = new Map<string, number[]>();
export function overLimit(
  bucket: string,
  ip: string,
  max: number,
  windowMs: number,
  now = Date.now(),
): boolean {
  const key = `${bucket}|${ipBucket(ip)}`;
  const list = (generic.get(key) ?? []).filter((t) => now - t < windowMs);
  if (list.length >= max) {
    generic.set(key, list);
    return true;
  }
  list.push(now);
  generic.set(key, list);
  if (generic.size > SWEEP_AT)
    for (const [k, v] of generic) if (!v.some((t) => now - t < windowMs)) generic.delete(k);
  return false;
}

export function resetGenericLimits() {
  generic.clear();
}
