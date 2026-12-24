import type { DiagramSpec } from "@toshbekov/shared";
import { DiagramError, planePoints, solidModel } from "./render";

/**
 * Chizma tavsifining ICHKI MOSLIGINI tekshirish (AI koordinatalarni "chamalab" yozgan bo'lsa ushlanadi):
 * - sonli uzunlik yorliqlari ("3", "4", "2.5") bilan haqiqiy uzunliklar nisbati hammasida bir xil
 *   bo'lishi shart (±4%) — masalan AT=3, TB=4 deb yozilgan-u, koordinatalarda AT=TB bo'lsa — xato;
 * - burchak yorlig'i ("30°") haqiqiy burchakka teng (±3°), to'g'ri burchak belgisi — 90° (±2°).
 * Natija — topilgan muammolar (AI ga qayta so'rash uchun, o'zbekcha). Bo'sh — mos.
 */

const num = (s: string | undefined) => {
  if (!s) return null;
  const m = /^\s*(\d+(?:[.,]\d+)?)\s*(?:sm|cm|m|dm)?\s*$/.exec(s);
  return m ? Number(m[1]!.replace(",", ".")) : null;
};
const deg = (s: string | undefined) => {
  if (!s) return null;
  const m = /^\s*(\d+(?:[.,]\d+)?)\s*(?:°|\^\\circ|\^\{\\circ\}|deg)\s*$/.exec(s);
  return m ? Number(m[1]!.replace(",", ".")) : null;
};
const f = (v: number) => String(Math.round(v * 100) / 100);

type Measured = { name: string; label: number; length: number };

function lengthIssues(items: Measured[]): string[] {
  const valid = items.filter((m) => m.length > 1e-9 && m.label > 0);
  if (valid.length < 2) return [];
  const ratios = valid.map((m) => m.length / m.label).sort((a, b) => a - b);
  const median = ratios[Math.floor(ratios.length / 2)]!;
  const bad = valid.filter((m) => Math.abs(m.length / m.label / median - 1) > 0.04);
  if (!bad.length) return [];
  const all = valid
    .map((m) => `${m.name}: yorliq ${f(m.label)}, koordinatalarda ${f(m.length)}`)
    .join("; ");
  return [
    `Uzunlik yorliqlari koordinatalarga mutanosib emas (${all}). Koordinatalarni shartdagi uzunliklarga aniq mos qilib qayta hisobla.`,
  ];
}

export function checkSpec(spec: DiagramSpec): string[] {
  try {
    if (spec.kind === "plane" && spec.plane) {
      const pl = spec.plane;
      const pts = planePoints(pl);
      const at = (n: string) => pts.get(n);
      const issues: string[] = [];
      const measured: Measured[] = [];
      for (const s of pl.segments) {
        const a = at(s.from);
        const b = at(s.to);
        const v = num(s.label);
        if (a && b && v !== null)
          measured.push({
            name: `${s.from}${s.to}`,
            label: v,
            length: Math.hypot(a.x - b.x, a.y - b.y),
          });
      }
      issues.push(...lengthIssues(measured));
      for (const an of pl.angles) {
        const o = at(an.at);
        const p = at(an.from);
        const q = at(an.to);
        if (!o || !p || !q) continue;
        const u = { x: p.x - o.x, y: p.y - o.y };
        const w = { x: q.x - o.x, y: q.y - o.y };
        const lu = Math.hypot(u.x, u.y);
        const lw = Math.hypot(w.x, w.y);
        if (lu < 1e-9 || lw < 1e-9) {
          issues.push(`∠${an.from}${an.at}${an.to}: burchak tomonlari noto'g'ri berilgan.`);
          continue;
        }
        const cos = (u.x * w.x + u.y * w.y) / (lu * lw);
        const real = (Math.acos(Math.max(-1, Math.min(1, cos))) * 180) / Math.PI;
        if (an.right && Math.abs(real - 90) > 2)
          issues.push(
            `∠${an.from}${an.at}${an.to} to'g'ri burchak deb belgilangan, koordinatalarda ${f(real)}°.`,
          );
        const d = deg(an.label);
        if (d !== null && Math.abs(real - d) > 3)
          issues.push(
            `∠${an.from}${an.at}${an.to} = ${f(d)}° deb yozilgan, koordinatalarda ${f(real)}°.`,
          );
      }
      return issues;
    }
    if (spec.kind === "solid" && spec.solid) {
      const sd = spec.solid;
      if (sd.type === "cylinder" || sd.type === "cone") return [];
      const { pts } = solidModel(sd);
      const measured: Measured[] = [];
      const add = (from: string, to: string, label: string | undefined) => {
        const a = pts.get(from);
        const b = pts.get(to);
        const v = num(label);
        if (a && b && v !== null)
          measured.push({
            name: `${from}${to}`,
            label: v,
            length: Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z),
          });
      };
      for (const s of sd.segments) add(s.from, s.to, s.label);
      for (const e of sd.edgeLabels) add(e.from, e.to, e.label);
      return lengthIssues(measured);
    }
    return [];
  } catch (e) {
    if (e instanceof DiagramError) return [`Tavsifni chizib bo'lmadi: ${e.message}`];
    throw e;
  }
}
