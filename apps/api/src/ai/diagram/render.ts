import type { DiagramGraph, DiagramPlane, DiagramSolid, DiagramSpec } from "@toshbekov/shared";
import { compileExpr, type Fn } from "./expr";

/**
 * Chizma tavsifi (spec) → SVG. Hamma koordinata SERVERDA hisoblanadi: grafik formuladan
 * (900 nuqta), planimetriyada yasashlar (o'rta nuqta, perpendikulyar asosi, ichki/tashqi aylana),
 * 3D da qiya (kabinet) proyeksiya va yashirin qirralar (yoq normali bo'yicha) — punktir.
 * Yorliqlar chiziqlar va bir-biri bilan to'qnashmaydigan joyga qo'yiladi (o'qilishi uchun).
 * Natija `sanitizeSvg` va `rasterizeSvg` dan o'tadi (bu yerda faqat ruxsat etilgan teglar).
 */

export class DiagramError extends Error {}

const W = 800;
const INK = "#111827";
const CURVE = "#03265C";
const SHADE = "#E0C1E3";
const HATCH = "#7F0B92";
const GRID = "#E5E7EB";
const SERIF = "DejaVu Serif";
const NAME_SIZE = 28;
const NUM_SIZE = 20;

type P = { x: number; y: number };
type Box = { x0: number; y0: number; x1: number; y1: number };

const f2 = (v: number) => (Math.round(v * 100) / 100).toString();
const esc = (s: string) =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const sub = (a: P, b: P): P => ({ x: a.x - b.x, y: a.y - b.y });
const add = (a: P, b: P): P => ({ x: a.x + b.x, y: a.y + b.y });
const mul = (a: P, k: number): P => ({ x: a.x * k, y: a.y * k });
const dist = (a: P, b: P) => Math.hypot(a.x - b.x, a.y - b.y);
const poly = (ps: P[]) => ps.map((p) => `${f2(p.x)},${f2(p.y)}`).join(" ");

// ---------------- matn (yorliqlar) ----------------

/** Yorliq bo'lagi: matn, italik, holat (0 — oddiy, 1 — pastki indeks, −1 — yuqori indeks) */
type Run = { t: string; italic: boolean; mode: 0 | 1 | -1 };

/** Funksiya nomlari (sin, log, abs) — italik emas */
function isWordAt(s: string, i: number) {
  const words = ["sin", "cos", "tg", "ctg", "tan", "log", "lg", "ln", "abs", "sqrt", "max", "min"];
  return words.some((w) => {
    for (let st = Math.max(0, i - w.length + 1); st <= i; st++)
      if (s.slice(st, st + w.length) === w) return true;
    return false;
  });
}

/**
 * Yorliqni bo'laklarga ajratish: harflar — italik, raqam va belgilar — tik (sin, log — tik).
 * "O1", "A1" → O₁, A₁ (pastki indeks), "x^2" → x², "a_1" → a₁, "y=|x^2-1|".
 */
export function labelRuns(raw: string): Run[] {
  const s = raw
    .replace(/\$/g, "")
    .replace(/\\cdot/g, "·")
    .replace(/-/g, "−");
  const point = /^([A-Za-z])(\d+)?([′']*)$/.exec(s);
  if (point) {
    const runs: Run[] = [{ t: point[1]!, italic: true, mode: 0 }];
    if (point[2]) runs.push({ t: point[2], italic: false, mode: 1 });
    if (point[3])
      runs.push({ t: "′".repeat(point[3].length), italic: false, mode: point[2] ? -1 : 0 });
    return runs;
  }
  const runs: Run[] = [];
  for (let i = 0; i < s.length; i++) {
    const c = s[i]!;
    if ((c === "^" || c === "_") && i + 1 < s.length) {
      let j = i + 1;
      let tok: string;
      if (s[j] === "{") {
        const end = s.indexOf("}", j);
        tok = s.slice(j + 1, end < 0 ? s.length : end);
        j = end < 0 ? s.length : end + 1;
      } else {
        tok = /^[0-9a-zA-Z]+/.exec(s.slice(j))?.[0] ?? s[j]!;
        j += tok.length;
      }
      for (const ch of tok)
        runs.push({ t: ch, italic: /[A-Za-z]/.test(ch), mode: c === "^" ? -1 : 1 });
      i = j - 1;
      continue;
    }
    runs.push({ t: c, italic: /[A-Za-z]/.test(c) && !isWordAt(s, i), mode: 0 });
  }
  return runs;
}

/** Bo'laklar → <tspan>: indeks — kichik shrift va dy siljish (shrift: DejaVu, server tomonida) */
export function labelTspans(raw: string, size: number): string {
  let cur = 0;
  return labelRuns(raw)
    .map((r) => {
      const target = r.mode === 1 ? size * 0.3 : r.mode === -1 ? -size * 0.4 : 0;
      const dy = target - cur;
      cur = target;
      const fs = r.mode ? size * 0.68 : size;
      return `<tspan${r.italic ? ` font-style="italic"` : ""} font-size="${f2(fs)}"${dy ? ` dy="${f2(dy)}"` : ""}>${esc(r.t)}</tspan>`;
    })
    .join("");
}

/** Yorliq o'lchami (taxminiy, DejaVu Serif): kenglik va balandlik */
function labelSize(raw: string, size: number) {
  let w = 0;
  for (const r of labelRuns(raw)) {
    const k = /[()|;:,.'′ ]/.test(r.t) ? 0.36 : /[A-Z]/.test(r.t) ? 0.7 : 0.6;
    w += k * size * (r.mode ? 0.68 : 1);
  }
  return { w: Math.max(w, size * 0.5), h: size * 1.05 };
}

function textSvg(c: P, t: string, size: number, anchor: "start" | "middle" | "end" = "middle") {
  const body = labelTspans(t, size);
  const common = `x="${f2(c.x)}" y="${f2(c.y + size * 0.36)}" font-family="${SERIF}" font-size="${size}" text-anchor="${anchor}"`;
  // ingichka oq chegara — fon chizig'i yaqin bo'lsa ham harf aniq
  return `<text ${common} fill="#ffffff" stroke="#ffffff" stroke-width="${f2(size * 0.16)}" stroke-linejoin="round">${body}</text><text ${common} fill="${INK}">${body}</text>`;
}

// ---------------- kanva: chiziqlar + to'qnashuvsiz yorliqlar ----------------

type LabelReq = {
  anchors: P[];
  text: string;
  size: number;
  /** Afzal yo'nalish (masalan, figura markazidan tashqariga) */
  prefer?: P;
  dists: number[];
};

class Canvas {
  geo: string[] = [];
  private obs: P[] = [];
  private boxes: Box[] = [];
  private reqs: LabelReq[] = [];
  constructor(
    public w: number,
    public h: number,
  ) {}

  private sample(a: P, b: P) {
    const n = Math.max(1, Math.ceil(dist(a, b) / 4));
    for (let i = 0; i <= n; i++)
      this.obs.push({ x: a.x + ((b.x - a.x) * i) / n, y: a.y + ((b.y - a.y) * i) / n });
  }
  raw(svg: string) {
    this.geo.push(svg);
  }
  line(a: P, b: P, o: { w?: number; dash?: boolean; color?: string; obstacle?: boolean } = {}) {
    this.geo.push(
      `<line x1="${f2(a.x)}" y1="${f2(a.y)}" x2="${f2(b.x)}" y2="${f2(b.y)}" stroke="${o.color ?? INK}" stroke-width="${o.w ?? 2.6}" stroke-linecap="round"${o.dash ? ` stroke-dasharray="9 7"` : ""}/>`,
    );
    if (o.obstacle !== false) this.sample(a, b);
  }
  polyline(ps: P[], closed = false) {
    for (let i = 0; i + 1 < ps.length; i++) this.sample(ps[i]!, ps[i + 1]!);
    if (closed && ps.length > 2) this.sample(ps[ps.length - 1]!, ps[0]!);
  }
  ellipseObs(c: P, rx: number, ry: number) {
    const n = Math.max(24, Math.ceil((2 * Math.PI * Math.max(rx, ry)) / 4));
    for (let i = 0; i < n; i++) {
      const t = (2 * Math.PI * i) / n;
      this.obs.push({ x: c.x + rx * Math.cos(t), y: c.y + ry * Math.sin(t) });
    }
  }
  dot(p: P, r = 4.8) {
    this.geo.push(`<circle cx="${f2(p.x)}" cy="${f2(p.y)}" r="${r}" fill="${INK}"/>`);
    for (let k = 0; k < 8; k++)
      this.obs.push({ x: p.x + r * Math.cos(k), y: p.y + r * Math.sin(k) });
    this.obs.push(p);
  }
  /** Joyi aniq matn (o'q bo'linmalari) — boshqa yorliqlar uni chetlab o'tadi */
  fixedText(c: P, t: string, size: number, anchor: "start" | "middle" | "end" = "middle") {
    const s = labelSize(t, size);
    const x0 = anchor === "middle" ? c.x - s.w / 2 : anchor === "start" ? c.x : c.x - s.w;
    this.boxes.push({ x0, y0: c.y - s.h / 2, x1: x0 + s.w, y1: c.y + s.h / 2 });
    this.geo.push(textSvg(c, t, size, anchor));
  }
  label(anchor: P | P[], text: string, o: { size?: number; prefer?: P; dists?: number[] } = {}) {
    this.reqs.push({
      anchors: Array.isArray(anchor) ? anchor : [anchor],
      text,
      size: o.size ?? NAME_SIZE,
      prefer: o.prefer,
      dists: o.dists ?? [10, 17, 26, 38],
    });
  }

  private score(b: Box): number {
    let s = 0;
    const m = 2;
    for (const p of this.obs)
      if (p.x > b.x0 - m && p.x < b.x1 + m && p.y > b.y0 - m && p.y < b.y1 + m) s += 4;
    for (const o of this.boxes) {
      const ix = Math.min(b.x1, o.x1) - Math.max(b.x0, o.x0);
      const iy = Math.min(b.y1, o.y1) - Math.max(b.y0, o.y0);
      if (ix > -2 && iy > -2) s += 60 + Math.max(0, ix) * Math.max(0, iy) * 0.2;
    }
    if (b.x0 < 3 || b.y0 < 3 || b.x1 > this.w - 3 || b.y1 > this.h - 3) s += 400;
    return s;
  }

  /** Yorliqlarni joylashtirish: 16 yo'nalish × masofalar, eng kam to'qnashuvli o'rin */
  render(): string {
    const out = [...this.geo];
    for (const r of this.reqs) {
      const sz = labelSize(r.text, r.size);
      let best: { c: P; s: number } | null = null;
      r.anchors.forEach((a, ai) => {
        r.dists.forEach((d, di) => {
          for (let k = 0; k < 16; k++) {
            const ang = (k * Math.PI) / 8;
            const u = { x: Math.cos(ang), y: Math.sin(ang) };
            const off = d + Math.abs(u.x) * (sz.w / 2) + Math.abs(u.y) * (sz.h / 2);
            const c = add(a, mul(u, off));
            const box = {
              x0: c.x - sz.w / 2,
              y0: c.y - sz.h / 2,
              x1: c.x + sz.w / 2,
              y1: c.y + sz.h / 2,
            };
            let s = this.score(box) + di * 1.2 + ai * 1.5;
            if (r.prefer) {
              const pl = Math.hypot(r.prefer.x, r.prefer.y) || 1;
              s += (1 - (u.x * r.prefer.x + u.y * r.prefer.y) / pl) * 2.5;
            }
            if (!best || s < best.s) best = { c, s };
          }
        });
      });
      const c = (best as { c: P } | null)?.c ?? r.anchors[0]!;
      this.boxes.push({
        x0: c.x - sz.w / 2,
        y0: c.y - sz.h / 2,
        x1: c.x + sz.w / 2,
        y1: c.y + sz.h / 2,
      });
      out.push(textSvg(c, r.text, r.size));
    }
    return `<svg xmlns="http://www.w3.org/2000/svg" width="${f2(this.w)}" height="${f2(this.h)}" viewBox="0 0 ${f2(this.w)} ${f2(this.h)}"><rect x="0" y="0" width="${f2(this.w)}" height="${f2(this.h)}" fill="#ffffff"/>${out.join("")}</svg>`;
  }
}

// ---------------- grafik ----------------

function niceStep(span: number, target = 10) {
  const raw = span / target;
  const mag = 10 ** Math.floor(Math.log10(raw));
  const n = raw / mag;
  return (n <= 1 ? 1 : n <= 2 ? 2 : n <= 5 ? 5 : 10) * mag;
}
const numLabel = (v: number) => (Number.isInteger(v) ? String(v) : String(+v.toFixed(2)));

function renderGraph(g: DiagramGraph): string {
  const { xMin, xMax, yMin, yMax } = g;
  if (!(xMax > xMin && yMax > yMin) || xMax - xMin > 1e4 || yMax - yMin > 1e4)
    throw new DiagramError("graph range");
  const fns: (Fn | null)[] = g.curves.map((c) => compileExpr(c.expr));
  if (g.curves.length && fns.every((f) => !f)) throw new DiagramError("graph expr");
  const m = { l: 50, r: 46, t: 44, b: 46 };
  const sx = (W - m.l - m.r) / (xMax - xMin);
  // Teng masshtab (geometriya to'g'ri ko'rinadi); juda cho'ziq bo'lsa — y alohida masshtab
  let sy = sx;
  const natural = (yMax - yMin) * sx;
  if (natural < 0.42 * W || natural > 0.85 * W)
    sy = Math.min(0.85 * W, Math.max(0.5 * W, natural)) / (yMax - yMin);
  const H = (yMax - yMin) * sy + m.t + m.b;
  const X = (x: number) => m.l + (x - xMin) * sx;
  const Y = (y: number) => m.t + (yMax - y) * sy;
  const cv = new Canvas(W, H);
  cv.raw(
    `<defs><clipPath id="plot"><rect x="${f2(m.l)}" y="${f2(m.t)}" width="${f2(W - m.l - m.r)}" height="${f2(H - m.t - m.b)}"/></clipPath></defs>`,
  );

  let stepX = niceStep(xMax - xMin, 8);
  let stepY = niceStep(yMax - yMin, 8);
  while (sx * stepX < 56) stepX *= 2;
  while (sy * stepY < 32) stepY *= 2;
  const ticks = (lo: number, hi: number, st: number) => {
    const out: number[] = [];
    for (let v = Math.ceil(lo / st - 1e-9) * st; v <= hi + 1e-9; v += st) out.push(+v.toFixed(6));
    return out;
  };
  const ticksX = ticks(xMin, xMax, stepX);
  const ticksY = ticks(yMin, yMax, stepY);
  for (const v of ticksX)
    cv.line(
      { x: X(v), y: Y(yMin) },
      { x: X(v), y: Y(yMax) },
      { w: 1, color: GRID, obstacle: false },
    );
  for (const v of ticksY)
    cv.line(
      { x: X(xMin), y: Y(v) },
      { x: X(xMax), y: Y(v) },
      { w: 1, color: GRID, obstacle: false },
    );

  // shtrix soha (integral): egri chiziq va x o'qi (yoki ikkinchi egri) orasi
  if (g.shade) {
    const f = fns[g.shade.curve];
    const f2c = g.shade.curve2 !== undefined ? fns[g.shade.curve2] : null;
    const a = Math.max(Math.min(g.shade.from, g.shade.to), xMin);
    const b = Math.min(Math.max(g.shade.from, g.shade.to), xMax);
    if (f && b > a) {
      const top: P[] = [];
      const bottom: P[] = [];
      for (let i = 0; i <= 400; i++) {
        const x = a + ((b - a) * i) / 400;
        const y1 = f(x);
        const y2 = f2c ? f2c(x) : 0;
        if (!Number.isFinite(y1) || !Number.isFinite(y2)) continue;
        top.push({ x: X(x), y: Y(Math.max(yMin, Math.min(yMax, y1))) });
        bottom.push({ x: X(x), y: Y(Math.max(yMin, Math.min(yMax, y2))) });
      }
      if (top.length > 2) {
        const region = [...top, ...bottom.reverse()];
        cv.raw(`<defs><clipPath id="shade"><polygon points="${poly(region)}"/></clipPath></defs>`);
        cv.raw(`<polygon points="${poly(region)}" fill="${SHADE}" fill-opacity="0.7"/>`);
        const hatch: string[] = [];
        for (let k = -H; k < W + H; k += 13)
          hatch.push(
            `<line x1="${f2(k)}" y1="${f2(H)}" x2="${f2(k + H)}" y2="0" stroke="${HATCH}" stroke-width="1.4"/>`,
          );
        cv.raw(`<g clip-path="url(#shade)" stroke-opacity="0.5">${hatch.join("")}</g>`);
      }
    }
  }

  // o'qlar: koordinata boshi ko'rinsa — u orqali, aks holda chetdan
  const ax = yMin <= 0 && yMax >= 0 ? 0 : yMin > 0 ? yMin : yMax;
  const ay = xMin <= 0 && xMax >= 0 ? 0 : xMin > 0 ? xMin : xMax;
  const xEnd = { x: W - 12, y: Y(ax) };
  const yEnd = { x: X(ay), y: 10 };
  cv.line({ x: 12, y: Y(ax) }, xEnd, { w: 2 });
  cv.line({ x: X(ay), y: H - 10 }, yEnd, { w: 2 });
  const s = 14;
  cv.raw(
    `<polygon points="${poly([xEnd, { x: xEnd.x - s, y: xEnd.y - s * 0.42 }, { x: xEnd.x - s, y: xEnd.y + s * 0.42 }])}" fill="${INK}"/>`,
  );
  cv.raw(
    `<polygon points="${poly([yEnd, { x: yEnd.x - s * 0.42, y: yEnd.y + s }, { x: yEnd.x + s * 0.42, y: yEnd.y + s }])}" fill="${INK}"/>`,
  );
  cv.fixedText({ x: W - 20, y: Y(ax) + 26 }, "x", NAME_SIZE);
  cv.fixedText({ x: X(ay) + 26, y: 20 }, "y", NAME_SIZE);
  for (const v of ticksX) {
    if (Math.abs(v - ay) < 1e-9 || X(v) > W - 44) continue;
    cv.line({ x: X(v), y: Y(ax) - 5 }, { x: X(v), y: Y(ax) + 5 }, { w: 1.6 });
    cv.fixedText({ x: X(v), y: Y(ax) + 22 }, numLabel(v).replace("-", "−"), NUM_SIZE);
  }
  for (const v of ticksY) {
    if (Math.abs(v - ax) < 1e-9 || Y(v) < 40) continue;
    cv.line({ x: X(ay) - 5, y: Y(v) }, { x: X(ay) + 5, y: Y(v) }, { w: 1.6 });
    cv.fixedText({ x: X(ay) - 11, y: Y(v) }, numLabel(v).replace("-", "−"), NUM_SIZE, "end");
  }
  if (ax === 0 && ay === 0) cv.fixedText({ x: X(0) - 15, y: Y(0) + 20 }, "O", NUM_SIZE + 2);

  // vertikal/gorizontal chiziqlar
  for (const l of g.lines) {
    if (l.x !== undefined && l.x >= xMin && l.x <= xMax) {
      cv.line(
        { x: X(l.x), y: Y(yMin) },
        { x: X(l.x), y: Y(yMax) },
        { w: 2, dash: l.dashed !== false },
      );
      if (l.label) cv.label({ x: X(l.x), y: m.t + 10 }, l.label, { size: NUM_SIZE + 2 });
    } else if (l.y !== undefined && l.y >= yMin && l.y <= yMax) {
      cv.line(
        { x: X(xMin), y: Y(l.y) },
        { x: X(xMax), y: Y(l.y) },
        { w: 2, dash: l.dashed !== false },
      );
      if (l.label) cv.label({ x: W - m.r - 30, y: Y(l.y) }, l.label, { size: NUM_SIZE + 2 });
    }
  }

  // egri chiziqlar: formuladan hisoblangan nuqtalar (uzilish/asimptotada bo'linadi)
  const paths: string[] = [];
  g.curves.forEach((c, ci) => {
    const f = fns[ci];
    if (!f) return;
    const a = Math.max(c.from ?? xMin, xMin);
    const b = Math.min(c.to ?? xMax, xMax);
    if (!(b > a)) return;
    const N = 900;
    const span = yMax - yMin;
    let d = "";
    let prev: number | null = null;
    const visible: P[] = [];
    let run: P[] = [];
    const flush = () => {
      cv.polyline(run);
      run = [];
    };
    for (let i = 0; i <= N; i++) {
      const x = a + ((b - a) * i) / N;
      const y = f(x);
      const ok = Number.isFinite(y) && y > yMin - span && y < yMax + span;
      if (!ok || (prev !== null && Math.abs(y - prev) > span * 0.8)) {
        flush();
        prev = ok ? y : null;
        if (ok) d += `M${f2(X(x))},${f2(Y(y))}`;
        continue;
      }
      d += `${prev === null ? "M" : "L"}${f2(X(x))},${f2(Y(y))}`;
      prev = y;
      if (y >= yMin && y <= yMax) {
        const p = { x: X(x), y: Y(y) };
        visible.push(p);
        run.push(p);
      } else flush();
    }
    flush();
    if (!d) return;
    paths.push(
      `<path d="${d}" fill="none" stroke="${CURVE}" stroke-width="3.4" stroke-linejoin="round" stroke-linecap="round"${c.dashed ? ` stroke-dasharray="11 8"` : ""}/>`,
    );
    if (c.label && visible.length) {
      // egri chiziq bo'ylab bir nechta nomzod nuqta (yuqori qismi afzal)
      const cands = [0.9, 0.78, 0.65, 0.5, 0.35, 0.2, 0.08].map(
        (q) => visible[Math.min(visible.length - 1, Math.floor(q * visible.length))]!,
      );
      cv.label(cands, c.label, {
        size: NUM_SIZE + 4,
        prefer: { x: 0.3, y: -1 },
        dists: [8, 16, 28],
      });
    }
  });
  cv.raw(`<g clip-path="url(#plot)">${paths.join("")}</g>`);

  // nuqtalar (egri chiziqda bo'lsa — y formuladan hisoblanadi)
  for (const p of g.points) {
    const f = p.curve !== undefined ? fns[p.curve] : null;
    const y = f ? f(p.x) : p.y;
    if (y === undefined || !Number.isFinite(y) || p.x < xMin || p.x > xMax || y < yMin || y > yMax)
      continue;
    const at = { x: X(p.x), y: Y(y) };
    if (p.guides) {
      cv.line(at, { x: at.x, y: Y(ax) }, { w: 1.6, dash: true });
      cv.line(at, { x: X(ay), y: at.y }, { w: 1.6, dash: true });
    }
    cv.dot(at, 5.5);
    if (p.label) cv.label(at, p.label, { size: NUM_SIZE + 4, prefer: { x: 1, y: -1 } });
  }
  return cv.render();
}

// ---------------- planimetriya ----------------

type Pts = Map<string, P>;

function incenter(a: P, b: P, c: P) {
  const la = dist(b, c);
  const lb = dist(a, c);
  const lc = dist(a, b);
  const s = la + lb + lc;
  if (s < 1e-12) throw new DiagramError("degenerate");
  const center = {
    x: (la * a.x + lb * b.x + lc * c.x) / s,
    y: (la * a.y + lb * b.y + lc * c.y) / s,
  };
  const area = Math.abs((b.x - a.x) * (c.y - a.y) - (c.x - a.x) * (b.y - a.y)) / 2;
  return { center, r: (2 * area) / s };
}
function circumcenter(a: P, b: P, c: P) {
  const d = 2 * (a.x * (b.y - c.y) + b.x * (c.y - a.y) + c.x * (a.y - b.y));
  if (Math.abs(d) < 1e-12) throw new DiagramError("degenerate");
  const a2 = a.x ** 2 + a.y ** 2;
  const b2 = b.x ** 2 + b.y ** 2;
  const c2 = c.x ** 2 + c.y ** 2;
  const center = {
    x: (a2 * (b.y - c.y) + b2 * (c.y - a.y) + c2 * (a.y - b.y)) / d,
    y: (a2 * (c.x - b.x) + b2 * (a.x - c.x) + c2 * (b.x - a.x)) / d,
  };
  return { center, r: dist(center, a) };
}
function foot(p: P, a: P, b: P) {
  const ab = sub(b, a);
  const t = ((p.x - a.x) * ab.x + (p.y - a.y) * ab.y) / (ab.x ** 2 + ab.y ** 2 || 1);
  return add(a, mul(ab, t));
}
function intersect(a: P, b: P, c: P, d: P) {
  const r = sub(b, a);
  const s = sub(d, c);
  const den = r.x * s.y - r.y * s.x;
  if (Math.abs(den) < 1e-12) throw new DiagramError("parallel");
  const t = ((c.x - a.x) * s.y - (c.y - a.y) * s.x) / den;
  return add(a, mul(r, t));
}

const NEED = {
  midpoint: 2,
  foot: 3,
  centroid: 3,
  incenter: 3,
  circumcenter: 3,
  along: 2,
  intersection: 4,
  touch: 3,
};

/** Nuqtalarni hisoblash (yasashlar keyingi nuqtalarga tayanishi mumkin — bir necha o'tish) */
/** Son yoki sonli ifoda → son */
export function constValue(v: number | string | undefined): number | undefined {
  if (v === undefined) return undefined;
  if (typeof v === "number") return v;
  const f = compileExpr(v);
  const r = f ? f(0) : NaN;
  if (!Number.isFinite(r)) throw new DiagramError(`expr ${v.slice(0, 30)}`);
  return r;
}

export function planePoints(pl: DiagramPlane): Pts {
  const pts: Pts = new Map();
  if (pl.triangle) {
    const [A, B, C] = pl.triangle.names as [string, string, string];
    const ab = constValue(pl.triangle.ab)!;
    const bc = constValue(pl.triangle.bc)!;
    const ca = constValue(pl.triangle.ca)!;
    const eps = 1e-9 * Math.max(ab, bc, ca);
    if (
      !(ab > 0 && bc > 0 && ca > 0) ||
      ab + bc <= ca + eps ||
      bc + ca <= ab + eps ||
      ca + ab <= bc + eps
    )
      throw new DiagramError("triangle sides");
    const cx = (ab * ab + ca * ca - bc * bc) / (2 * ab);
    pts.set(A, { x: 0, y: 0 });
    pts.set(B, { x: ab, y: 0 });
    pts.set(C, { x: cx, y: Math.sqrt(Math.max(0, ca * ca - cx * cx)) });
  }
  if (pl.regular) {
    const { names, cx, cy, r, startDeg } = pl.regular;
    names.forEach((n, i) => {
      const ang = ((startDeg + (360 * i) / names.length) * Math.PI) / 180;
      pts.set(n, { x: cx + r * Math.cos(ang), y: cy + r * Math.sin(ang) });
    });
  }
  const pending = [...pl.points];
  for (let pass = 0; pass < 6 && pending.length; pass++) {
    for (let i = 0; i < pending.length; i++) {
      const p = pending[i]!;
      let v: P | null = null;
      if (!p.of && p.x !== undefined && p.y !== undefined)
        v = { x: constValue(p.x)!, y: constValue(p.y)! };
      else if (p.of && p.refs && p.refs.every((r) => pts.has(r))) {
        const R = p.refs.map((r) => pts.get(r)!);
        if (R.length < NEED[p.of]) throw new DiagramError(`refs ${p.name}`);
        const [a, b, c, d] = R as [P, P, P, P];
        v =
          p.of === "midpoint"
            ? mul(add(a, b), 0.5)
            : p.of === "foot"
              ? foot(a, b, c)
              : p.of === "centroid"
                ? mul(add(add(a, b), c), 1 / 3)
                : p.of === "incenter"
                  ? incenter(a, b, c).center
                  : p.of === "circumcenter"
                    ? circumcenter(a, b, c).center
                    : p.of === "along"
                      ? add(a, mul(sub(b, a), p.t ?? 0.5))
                      : p.of === "intersection"
                        ? intersect(a, b, c, d)
                        : foot(incenter(a, b, c).center, a, b);
      }
      if (v) {
        if (!Number.isFinite(v.x) || !Number.isFinite(v.y)) throw new DiagramError("nan");
        pts.set(p.name, v);
        pending.splice(i--, 1);
      }
    }
  }
  if (pending.length) throw new DiagramError(`unresolved ${pending.map((p) => p.name).join(",")}`);
  return pts;
}

/** Kesma yorlig'i uchun nomzod nuqtalar: o'rtadan boshlab (kesishmalardan qochish uchun) */
const alongAnchors = (a: P, b: P) =>
  [0.5, 0.42, 0.58, 0.34, 0.66].map((t) => add(a, mul(sub(b, a), t)));

/** Dunyo koordinatalari → kanva (o'qlar nisbati saqlanadi) */
function fit(xs: number[], ys: number[], maxH: number, pad: number) {
  const minX = Math.min(...xs);
  const maxX = Math.max(...xs);
  const minY = Math.min(...ys);
  const maxY = Math.max(...ys);
  const spanX = Math.max(maxX - minX, 1e-6);
  const spanY = Math.max(maxY - minY, 1e-6);
  const k = Math.min((W - 2 * pad) / spanX, (maxH - 2 * pad) / spanY);
  const h = spanY * k + 2 * pad;
  const w = Math.max(spanX * k + 2 * pad, Math.min(W, h * 0.9));
  const offX = (w - spanX * k) / 2;
  return { k, w, h, S: (p: P): P => ({ x: offX + (p.x - minX) * k, y: pad + (maxY - p.y) * k }) };
}

function renderPlane(pl: DiagramPlane): string {
  const pts = planePoints(pl);
  if (pts.size < 2) throw new DiagramError("few points");
  const need = (n: string) => {
    const p = pts.get(n);
    if (!p) throw new DiagramError(`no point ${n}`);
    return p;
  };
  const circles = pl.circles.map((c) => {
    if (c.incircle) {
      const [a, b, cc] = c.incircle.map(need) as [P, P, P];
      return { ...incenter(a, b, cc), dashed: c.dashed };
    }
    if (c.circumcircle) {
      const [a, b, cc] = c.circumcircle.map(need) as [P, P, P];
      return { ...circumcenter(a, b, cc), dashed: c.dashed };
    }
    if (!c.center) throw new DiagramError("circle center");
    const center = need(c.center);
    const r = c.r ?? (c.through ? dist(center, need(c.through)) : NaN);
    if (!(r > 0)) throw new DiagramError("circle r");
    return { center, r, dashed: c.dashed };
  });

  const xs: number[] = [];
  const ys: number[] = [];
  for (const p of pts.values()) {
    xs.push(p.x);
    ys.push(p.y);
  }
  for (const c of circles) {
    xs.push(c.center.x - c.r, c.center.x + c.r);
    ys.push(c.center.y - c.r, c.center.y + c.r);
  }
  const { k, w, h, S } = fit(xs, ys, W * 0.9, 62);
  const cv = new Canvas(w, h);
  const sNeed = (n: string) => S(need(n));
  const all = [...pts.values()].map(S);
  const center = mul(all.reduce(add, { x: 0, y: 0 }), 1 / all.length);
  /** Ko'pburchak uchlari — nuqta belgisisiz (faqat nomi) */
  const vertices = new Set<string>();

  // `triangle`/`regular` berilib, ko'pburchak yozilmagan bo'lsa — shaklning o'zi chiziladi
  const polygons = [...pl.polygons];
  for (const names of [pl.triangle?.names, pl.regular?.names])
    if (names && !polygons.some((g) => names.every((n) => g.points.includes(n))))
      polygons.push({ points: names, shade: false });
  for (const g of polygons) {
    const ps = g.points.map(sNeed);
    g.points.forEach((n) => vertices.add(n));
    cv.raw(
      `<polygon points="${poly(ps)}" fill="${g.shade ? SHADE : "none"}" fill-opacity="0.6" stroke="${INK}" stroke-width="2.8" stroke-linejoin="round"/>`,
    );
    cv.polyline(ps, true);
  }
  for (const c of circles) {
    const cc = S(c.center);
    cv.raw(
      `<circle cx="${f2(cc.x)}" cy="${f2(cc.y)}" r="${f2(c.r * k)}" fill="none" stroke="${CURVE}" stroke-width="2.8"${c.dashed ? ` stroke-dasharray="9 7"` : ""}/>`,
    );
    cv.ellipseObs(cc, c.r * k, c.r * k);
  }
  for (const s of pl.segments) {
    const a = sNeed(s.from);
    const b = sNeed(s.to);
    cv.line(a, b, { w: 2.6, dash: !!s.dashed });
    if (s.label) {
      const mid = mul(add(a, b), 0.5);
      const nrm = { x: -(b.y - a.y), y: b.x - a.x };
      const away = sub(mid, center);
      const prefer = nrm.x * away.x + nrm.y * away.y >= 0 ? nrm : mul(nrm, -1);
      cv.label(alongAnchors(a, b), s.label, { size: NUM_SIZE + 3, prefer, dists: [6, 12, 20] });
    }
  }
  for (const an of pl.angles) {
    const o = sNeed(an.at);
    const eu = norm(sub(sNeed(an.from), o));
    const ev = norm(sub(sNeed(an.to), o));
    if (an.right) {
      const s = 18;
      const p1 = add(o, mul(eu, s));
      const p3 = add(o, mul(ev, s));
      cv.raw(
        `<polyline points="${poly([p1, add(p1, mul(ev, s)), p3])}" fill="none" stroke="${INK}" stroke-width="2"/>`,
      );
    } else {
      const r = 30;
      const a1 = add(o, mul(eu, r));
      const a2 = add(o, mul(ev, r));
      const cross = eu.x * ev.y - eu.y * ev.x;
      cv.raw(
        `<path d="M${f2(a1.x)},${f2(a1.y)} A${r},${r} 0 0 ${cross > 0 ? 1 : 0} ${f2(a2.x)},${f2(a2.y)}" fill="none" stroke="${INK}" stroke-width="2"/>`,
      );
    }
    if (an.label) {
      const bis = norm(add(eu, ev));
      cv.label(add(o, mul(bis, 36)), an.label, {
        size: NUM_SIZE + 2,
        prefer: bis,
        dists: [2, 8, 14],
      });
    }
  }
  const named = [
    ...[...(pl.triangle?.names ?? []), ...(pl.regular?.names ?? [])].map((n) => ({
      name: n,
      hideLabel: false,
      of: undefined,
    })),
    ...pl.points,
  ];
  for (const p of named) {
    const at = S(pts.get(p.name)!);
    if (!vertices.has(p.name)) cv.dot(at);
  }
  for (const p of named) {
    if (p.hideLabel) continue;
    const at = S(pts.get(p.name)!);
    let prefer = sub(at, center);
    if (Math.hypot(prefer.x, prefer.y) < 6) prefer = { x: 1, y: -1 };
    cv.label(at, p.name, { prefer });
  }
  return cv.render();
}

const norm = (p: P): P => {
  const l = Math.hypot(p.x, p.y) || 1;
  return { x: p.x / l, y: p.y / l };
};

// ---------------- stereometriya ----------------

type V3 = { x: number; y: number; z: number };
const s3 = (a: V3, b: V3): V3 => ({ x: a.x - b.x, y: a.y - b.y, z: a.z - b.z });
const cr = (a: V3, b: V3): V3 => ({
  x: a.y * b.z - a.z * b.y,
  y: a.z * b.x - a.x * b.z,
  z: a.x * b.y - a.y * b.x,
});
const dt = (a: V3, b: V3) => a.x * b.x + a.y * b.y + a.z * b.z;
const avg3 = (ps: V3[]) => ({
  x: ps.reduce((s, p) => s + p.x, 0) / ps.length,
  y: ps.reduce((s, p) => s + p.y, 0) / ps.length,
  z: ps.reduce((s, p) => s + p.z, 0) / ps.length,
});

/** Kabinet proyeksiya: chuqurlik (z, orqaga) `deg` burchak (odatda 45°) va 0.5 masshtab */
const K = 0.5;
const oblique = (deg: number) => {
  const c = Math.cos((deg * Math.PI) / 180);
  const sn = Math.sin((deg * Math.PI) / 180);
  return {
    proj: (p: V3): P => ({ x: p.x + K * p.z * c, y: p.y + K * p.z * sn }),
    /** Ko'rish yo'nalishi: proyeksiyada bir nuqtaga tushadigan to'g'ri chiziq yo'nalishi (orqaga) */
    view: { x: -K * c, y: -K * sn, z: 1 } as V3,
  };
};
/** Sinab ko'riladigan burchaklar: 45° — darslikdagidek; nuqta begona chiziqqa tushsa keyingisi */
const OBLIQUE_ANGLES = [45, 30, 60, 38, 52, 22];
/** Silindr/konus: asos aylanasi ellips (ry = 0.35 r) */
const TILT = 0.35;
const projTilt = (p: V3): P => ({ x: p.x, y: p.y + TILT * p.z });

type Face = { ids: string[]; visible: boolean; n: V3; p0: V3 };

/** 3D model: uchlar, yoqlar (tashqi normal, ko'rinishi), qirralar */
export function solidModel(sd: DiagramSolid, deg = 45) {
  const VIEW = oblique(deg).view;
  const pts = new Map<string, V3>();
  const faces: Face[] = [];
  const edges: [string, string][] = [];
  const round = sd.type === "cylinder" || sd.type === "cone";
  const h = sd.height;
  const face = (ids: string[]): Face => ({
    ids,
    visible: false,
    n: { x: 0, y: 0, z: 0 },
    p0: { x: 0, y: 0, z: 0 },
  });

  if (!round) {
    if (sd.base.length < 3) throw new DiagramError("base");
    const base = sd.base.map((b) => b.name);
    if (new Set(base).size !== base.length) throw new DiagramError("base names");
    sd.base.forEach((b) => pts.set(b.name, { x: b.x, y: 0, z: b.z }));
    const sides: string[][] = [];
    if (sd.type === "prism") {
      const top =
        sd.top?.length === base.length
          ? sd.top
          : base.map((n) => (/\d$/.test(n) ? `${n}'` : `${n}1`));
      sd.base.forEach((b, i) => pts.set(top[i]!, { x: b.x, y: h, z: b.z }));
      for (let i = 0; i < base.length; i++) {
        const j = (i + 1) % base.length;
        sides.push([base[i]!, base[j]!, top[j]!, top[i]!]);
      }
      faces.push(...[base, top, ...sides].map(face));
    } else {
      const c = avg3(base.map((n) => pts.get(n)!));
      const apexName = sd.apex?.name ?? "S";
      pts.set(apexName, { x: sd.apex?.x ?? c.x, y: h, z: sd.apex?.z ?? c.z });
      for (let i = 0; i < base.length; i++)
        sides.push([base[i]!, base[(i + 1) % base.length]!, apexName]);
      faces.push(...[base, ...sides].map(face));
    }
    // tashqi normal (jism markazidan uzoqqa) va ko'rinish: normal ko'rish yo'nalishiga qarshi
    const centroid = avg3([...pts.values()]);
    for (const f of faces) {
      const [a, b, c] = f.ids.map((n) => pts.get(n)!) as [V3, V3, V3];
      let n = cr(s3(b, a), s3(c, a));
      if (dt(n, s3(a, centroid)) < 0) n = { x: -n.x, y: -n.y, z: -n.z };
      f.n = n;
      f.p0 = a;
      f.visible = dt(n, VIEW) < -1e-9;
    }
    const seen = new Set<string>();
    for (const f of faces)
      f.ids.forEach((a, i) => {
        const b = f.ids[(i + 1) % f.ids.length]!;
        const key = [a, b].sort().join("|");
        if (!seen.has(key)) {
          seen.add(key);
          edges.push([a, b]);
        }
      });
  } else if (!(sd.radius && sd.radius > 0)) throw new DiagramError("radius");

  // qo'shimcha nuqtalar: koordinata yoki yasash
  const pending = [...sd.points];
  for (let pass = 0; pass < 5 && pending.length; pass++)
    for (let i = 0; i < pending.length; i++) {
      const p = pending[i]!;
      let v: V3 | null = null;
      if (!p.of && p.x !== undefined && p.y !== undefined && p.z !== undefined)
        v = { x: p.x, y: p.y, z: p.z };
      else if (p.of && p.refs?.every((r) => pts.has(r))) {
        const R = p.refs.map((r) => pts.get(r)!);
        const t = p.t ?? 0.5;
        v =
          p.of === "midpoint" && R.length >= 2
            ? avg3(R.slice(0, 2))
            : p.of === "center"
              ? avg3(R)
              : p.of === "along" && R.length >= 2
                ? {
                    x: R[0]!.x + (R[1]!.x - R[0]!.x) * t,
                    y: R[0]!.y + (R[1]!.y - R[0]!.y) * t,
                    z: R[0]!.z + (R[1]!.z - R[0]!.z) * t,
                  }
                : null;
      }
      if (v) {
        pts.set(p.name, v);
        pending.splice(i--, 1);
      }
    }
  if (pending.length) throw new DiagramError("unresolved 3d");
  return { pts, faces, edges, round };
}

/** Nuqta yoqda yotadimi (tekislikda va qavariq ko'pburchak ichida) */
function onFace(p: V3, f: Face, pts: Map<string, V3>) {
  const nl = Math.hypot(f.n.x, f.n.y, f.n.z) || 1;
  if (Math.abs(dt(f.n, s3(p, f.p0))) / nl > 1e-6) return false;
  const vs = f.ids.map((n) => pts.get(n)!);
  let sign = 0;
  for (let i = 0; i < vs.length; i++) {
    const a = vs[i]!;
    const b = vs[(i + 1) % vs.length]!;
    const c = dt(cr(s3(b, a), s3(p, a)), f.n);
    if (Math.abs(c) < 1e-9) continue;
    if (sign === 0) sign = Math.sign(c);
    else if (Math.sign(c) !== sign) return false;
  }
  return true;
}

/** Kesma ko'rinadimi: ikkala uchi bitta ko'rinadigan yoqda yotsa — tutash, aks holda punktir */
export function segmentVisible(a: V3, b: V3, faces: Face[], pts: Map<string, V3>) {
  return faces.some((f) => f.visible && onFace(a, f, pts) && onFace(b, f, pts));
}

/**
 * Proyeksiyada "yolg'on" tutashuvlar soni: nuqta o'ziga tegishli bo'lmagan kesmaga tushsa yoki
 * ikki nuqta ustma-ust bo'lsa (masalan, kubda 45° da A, D, B₁, C₁ bitta chiziqda yotadi).
 */
function degeneracy(sd: DiagramSolid, deg: number) {
  const { pts, edges } = solidModel(sd, deg);
  const { proj } = oblique(deg);
  const P = new Map([...pts].map(([n, v]) => [n, proj(v)]));
  const all = [...P.values()];
  const span =
    Math.max(
      Math.max(...all.map((p) => p.x)) - Math.min(...all.map((p) => p.x)),
      Math.max(...all.map((p) => p.y)) - Math.min(...all.map((p) => p.y)),
    ) || 1;
  const tol = 0.035 * span;
  const lines: [string, string][] = [
    ...edges,
    ...sd.segments.map((x) => [x.from, x.to] as [string, string]),
  ];
  let bad = 0;
  const names = [...P.keys()];
  for (let i = 0; i < names.length; i++)
    for (let j = i + 1; j < names.length; j++) {
      const a = P.get(names[i]!)!;
      const b = P.get(names[j]!)!;
      if (Math.hypot(a.x - b.x, a.y - b.y) < tol) bad += 2;
    }
  for (const [u, v] of lines) {
    const a = P.get(u);
    const b = P.get(v);
    if (!a || !b) continue;
    const L2 = (b.x - a.x) ** 2 + (b.y - a.y) ** 2;
    if (L2 < 1e-12) continue;
    for (const [n, p] of P) {
      if (n === u || n === v) continue;
      // 3D da shu kesmada yotsa (o'rta nuqta va h.k.) — bu to'g'ri, yolg'on emas
      const A3 = pts.get(u)!;
      const B3 = pts.get(v)!;
      const Q3 = pts.get(n)!;
      const d3 = cr(s3(B3, A3), s3(Q3, A3));
      if (Math.hypot(d3.x, d3.y, d3.z) < 1e-9) continue;
      const t = ((p.x - a.x) * (b.x - a.x) + (p.y - a.y) * (b.y - a.y)) / L2;
      if (t <= 0.02 || t >= 0.98) continue;
      const qx = a.x + t * (b.x - a.x);
      const qy = a.y + t * (b.y - a.y);
      if (Math.hypot(p.x - qx, p.y - qy) < tol) bad++;
    }
  }
  return bad;
}

/** Ko'pyoqli uchun eng "toza" proyeksiya burchagi */
export function pickObliqueAngle(sd: DiagramSolid) {
  let best = OBLIQUE_ANGLES[0]!;
  let bestBad = Infinity;
  for (const deg of OBLIQUE_ANGLES) {
    const bad = degeneracy(sd, deg);
    if (bad === 0) return deg;
    if (bad < bestBad) {
      bestBad = bad;
      best = deg;
    }
  }
  return best;
}

function renderSolid(sd: DiagramSolid): string {
  const round = sd.type === "cylinder" || sd.type === "cone";
  const deg = round ? 45 : pickObliqueAngle(sd);
  const { pts, faces, edges } = solidModel(sd, deg);
  const proj = round ? projTilt : oblique(deg).proj;
  type Seg = { a: P; b: P; dash: boolean; label?: string };
  const segs: Seg[] = [];
  const ellipses: { c: P; rx: number; ry: number; backDashed: boolean }[] = [];
  const r = sd.radius ?? 0;
  const h = sd.height;

  if (!round) {
    for (const [a, b] of edges) {
      const vis = faces.some((f) => f.visible && f.ids.includes(a) && f.ids.includes(b));
      segs.push({ a: proj(pts.get(a)!), b: proj(pts.get(b)!), dash: !vis });
    }
  } else {
    ellipses.push({ c: proj({ x: 0, y: 0, z: 0 }), rx: r, ry: r * TILT, backDashed: true });
    if (sd.type === "cylinder") {
      ellipses.push({ c: proj({ x: 0, y: h, z: 0 }), rx: r, ry: r * TILT, backDashed: false });
      segs.push({ a: proj({ x: -r, y: 0, z: 0 }), b: proj({ x: -r, y: h, z: 0 }), dash: false });
      segs.push({ a: proj({ x: r, y: 0, z: 0 }), b: proj({ x: r, y: h, z: 0 }), dash: false });
    } else {
      // konus siluet: uch (0, h) dan asos ellipsiga urinmalar — urinish nuqtasi y = ry²/h, x = ±r·√(1 − (ry/h)²)
      const ry = r * TILT;
      const yt = (ry * ry) / h;
      const xt = r * Math.sqrt(Math.max(0, 1 - (ry / h) ** 2));
      for (const sgn of [-1, 1])
        segs.push({ a: { x: sgn * xt, y: yt }, b: proj({ x: 0, y: h, z: 0 }), dash: false });
    }
  }

  for (const s of sd.segments) {
    const a = pts.get(s.from);
    const b = pts.get(s.to);
    if (!a || !b) throw new DiagramError(`no point ${s.from}${s.to}`);
    let dash: boolean;
    if (!round) dash = !segmentVisible(a, b, faces, pts);
    else if (s.dashed !== undefined) dash = s.dashed;
    else {
      const onTop = (p: V3) =>
        sd.type === "cylinder" && Math.abs(p.y - h) < 1e-6 && Math.hypot(p.x, p.z) <= r + 1e-6;
      const front = (p: V3) =>
        Math.abs(Math.hypot(p.x, p.z) - (sd.type === "cone" ? r * (1 - p.y / h) : r)) < 1e-6 &&
        p.z <= 1e-6;
      dash = !((onTop(a) && onTop(b)) || (front(a) && front(b)));
    }
    segs.push({ a: proj(a), b: proj(b), dash, label: s.label });
  }

  const xs: number[] = [];
  const ys: number[] = [];
  for (const p of pts.values()) {
    xs.push(proj(p).x);
    ys.push(proj(p).y);
  }
  for (const e of ellipses) {
    xs.push(e.c.x - e.rx, e.c.x + e.rx);
    ys.push(e.c.y - e.ry, e.c.y + e.ry);
  }
  for (const s of segs) {
    xs.push(s.a.x, s.b.x);
    ys.push(s.a.y, s.b.y);
  }
  const { k, w, h: H, S } = fit(xs, ys, W * 1.0, 64);
  const cv = new Canvas(w, H);

  // avval punktir (orqada), keyin tutash
  for (const s of segs.filter((x) => x.dash)) cv.line(S(s.a), S(s.b), { w: 2.2, dash: true });
  for (const e of ellipses) {
    const c = S(e.c);
    const rx = e.rx * k;
    const ry = e.ry * k;
    cv.raw(
      `<path d="M${f2(c.x - rx)},${f2(c.y)} A${f2(rx)},${f2(ry)} 0 0 0 ${f2(c.x + rx)},${f2(c.y)}" fill="none" stroke="${INK}" stroke-width="2.6"/>`,
    );
    cv.raw(
      `<path d="M${f2(c.x - rx)},${f2(c.y)} A${f2(rx)},${f2(ry)} 0 0 1 ${f2(c.x + rx)},${f2(c.y)}" fill="none" stroke="${INK}" stroke-width="${e.backDashed ? 2.2 : 2.6}"${e.backDashed ? ` stroke-dasharray="9 7"` : ""}/>`,
    );
    cv.ellipseObs(c, rx, ry);
  }
  for (const s of segs.filter((x) => !x.dash)) cv.line(S(s.a), S(s.b), { w: 2.8 });

  const all = [...pts.values()].map((p) => S(proj(p)));
  const center = mul(all.reduce(add, { x: 0, y: 0 }), 1 / Math.max(1, all.length));
  const lengthLabel = (A: P, B: P, t: string) => {
    const mid = mul(add(A, B), 0.5);
    const nrm = { x: -(B.y - A.y), y: B.x - A.x };
    const away = sub(mid, center);
    cv.label(alongAnchors(A, B), t, {
      size: NUM_SIZE + 3,
      prefer: nrm.x * away.x + nrm.y * away.y >= 0 ? nrm : mul(nrm, -1),
      dists: [6, 12, 20],
    });
  };
  for (const s of segs) if (s.label) lengthLabel(S(s.a), S(s.b), s.label);
  for (const el of sd.edgeLabels) {
    const a = pts.get(el.from);
    const b = pts.get(el.to);
    if (a && b) lengthLabel(S(proj(a)), S(proj(b)), el.label);
  }
  // nuqta nomlari: uchlar (belgisiz) va qo'shimcha nuqtalar (belgi bilan)
  const vertexNames = new Set(edges.flat());
  for (const p of sd.points) if (!vertexNames.has(p.name)) cv.dot(S(proj(pts.get(p.name)!)));
  for (const [n, p] of pts) {
    const at = S(proj(p));
    let prefer = sub(at, center);
    if (Math.hypot(prefer.x, prefer.y) < 8) prefer = { x: 1, y: 1 };
    cv.label(at, n, { prefer });
  }
  return cv.render();
}

// ---------------- kirish ----------------

/** Tavsif → SVG matni (xato bo'lsa DiagramError) */
export function renderSpec(spec: DiagramSpec): string {
  if (spec.kind === "graph" && spec.graph) return renderGraph(spec.graph);
  if (spec.kind === "plane" && spec.plane) return renderPlane(spec.plane);
  if (spec.kind === "solid" && spec.solid) return renderSolid(spec.solid);
  throw new DiagramError(`kind ${spec.kind}`);
}
