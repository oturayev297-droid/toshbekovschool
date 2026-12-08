// Sof funksiyalar (avtotestlanadi): fayl nomi, saqlash muddati, xatoni tozalash, sonlarni solishtirish.

export const FILE_RE = /toshbekov-(\d{4}-\d{2}-\d{2})T(\d{6})Z\.(dump\.age|manifest\.json)$/;

/** Zaxira fayli kaliti: "<prefix>2026/12/toshbekov-2026-12-08T220000Z" (+ ".dump.age" / ".manifest.json") */
export function objectBase(prefix: string, at: Date): string {
  const iso = at.toISOString(); // 2026-12-08T22:00:00.000Z
  const stamp = `${iso.slice(0, 10)}T${iso.slice(11, 13)}${iso.slice(14, 16)}${iso.slice(17, 19)}Z`;
  return `${normalizePrefix(prefix)}${iso.slice(0, 4)}/${iso.slice(5, 7)}/toshbekov-${stamp}`;
}

export function normalizePrefix(p: string): string {
  const t = p.trim().replace(/^\/+/, "");
  return t === "" || t.endsWith("/") ? t : `${t}/`;
}

/**
 * O'chiriladigan kalitlar: `days` kundan eski zaxiralar. Faqat bizning nomlash qolipiga mos
 * fayllarga tegiladi; eng yangi `keepMin` ta zaxira (sanasi qanday bo'lmasin) va `protect`
 * (hozirgina yuklangan) hech qachon o'chirilmaydi.
 */
export function selectExpired(
  keys: string[],
  now: Date,
  days: number,
  keepMin: number,
  protect: string[] = [],
): string[] {
  const cutoff = now.getTime() - days * 86_400_000;
  const parsed = keys
    .map((key) => {
      const m = FILE_RE.exec(key);
      if (!m) return null;
      const [, d, t] = m;
      const at = Date.parse(`${d}T${t.slice(0, 2)}:${t.slice(2, 4)}:${t.slice(4, 6)}Z`);
      return Number.isNaN(at)
        ? null
        : { key, at, base: key.replace(/\.(dump\.age|manifest\.json)$/, "") };
    })
    .filter((x): x is { key: string; at: number; base: string } => x !== null);
  const bases = [...new Set(parsed.map((p) => p.base))].sort().reverse(); // eng yangisi birinchi
  const kept = new Set(bases.slice(0, keepMin));
  const protectedBases = new Set(
    protect.map((k) => k.replace(/\.(dump\.age|manifest\.json)$/, "")),
  );
  return parsed
    .filter((p) => p.at < cutoff && !kept.has(p.base) && !protectedBases.has(p.base))
    .map((p) => p.key)
    .sort();
}

/** Xabar/log uchun xato matni: ulanish satrlari, kalitlar va parollar olib tashlanadi */
export function sanitizeError(e: unknown): string {
  const raw = e instanceof Error ? e.message : String(e);
  return raw
    .replace(/postgres(ql)?:\/\/\S+/gi, "postgres://***")
    .replace(/AGE-SECRET-KEY-[A-Z0-9-]+/gi, "***")
    .replace(/(password|secret|key|token)=\S+/gi, "$1=***")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 300);
}

export type Counts = Record<string, number>;

/** Manba va tiklangan bazadagi jadval/qator sonlari bir xilmi; farqlar ro'yxati */
export function compareCounts(source: Counts, restored: Counts): string[] {
  const diffs: string[] = [];
  for (const t of new Set([...Object.keys(source), ...Object.keys(restored)])) {
    if (!(t in restored)) diffs.push(`${t}: tiklangan bazada yo'q`);
    else if (!(t in source)) diffs.push(`${t}: manbada yo'q`);
    else if (source[t] !== restored[t]) diffs.push(`${t}: ${source[t]} ≠ ${restored[t]}`);
  }
  return diffs;
}

export const totalRows = (c: Counts) => Object.values(c).reduce((a, b) => a + b, 0);
