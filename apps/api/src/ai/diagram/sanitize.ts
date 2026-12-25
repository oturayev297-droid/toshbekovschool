/**
 * SVG ni QAT'IY tozalash (ruxsat ro'yxati). AI yozgan SVG ham, server yasagani ham shu yerdan o'tadi.
 * - Teglar: svg, g, path, line, circle, ellipse, polygon, polyline, rect, text, tspan, defs, marker,
 *   clipPath. Qolganlari (script, style, image, use, foreignObject, a, ...) — ichidagisi bilan tashlanadi.
 * - Atributlar: faqat geometriya va bezak ro'yxati. on*, href, xlink:href, style — yo'q.
 * - Qiymatlar: `url(#id)` (ichki havola) dan boshqa url(), javascript:, `<`, `&` belgilari — yo'q.
 * - DOCTYPE, ENTITY, CDATA, processing instruction — butun SVG rad etiladi.
 * Natija — qayta yozilgan (serialize) SVG matni yoki null.
 */

const TAGS = new Set([
  "svg",
  "g",
  "path",
  "line",
  "circle",
  "ellipse",
  "polygon",
  "polyline",
  "rect",
  "text",
  "tspan",
  "defs",
  "marker",
  "clipPath",
]);

const ATTRS = new Set([
  "xmlns",
  "width",
  "height",
  "viewBox",
  "preserveAspectRatio",
  "id",
  "x",
  "y",
  "x1",
  "y1",
  "x2",
  "y2",
  "cx",
  "cy",
  "r",
  "rx",
  "ry",
  "d",
  "points",
  "dx",
  "dy",
  "transform",
  "fill",
  "fill-opacity",
  "fill-rule",
  "stroke",
  "stroke-width",
  "stroke-opacity",
  "stroke-dasharray",
  "stroke-dashoffset",
  "stroke-linecap",
  "stroke-linejoin",
  "stroke-miterlimit",
  "opacity",
  "clip-path",
  "clipPathUnits",
  "marker-start",
  "marker-mid",
  "marker-end",
  "markerWidth",
  "markerHeight",
  "markerUnits",
  "refX",
  "refY",
  "orient",
  "font-size",
  "font-style",
  "font-weight",
  "font-family",
  "text-anchor",
  "dominant-baseline",
  "letter-spacing",
]);

/** Shriftlar — faqat serverdagi DejaVu (boshqa nom ham DejaVu ga almashtiriladi) */
const FONTS = new Set(["DejaVu Serif", "DejaVu Sans"]);

const MAX_ELEMENTS = 5000;
const MAX_DEPTH = 24;

type El = { tag: string; attrs: [string, string][]; children: (El | string)[] };

const decode = (s: string) =>
  s
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#(\d{1,6});/g, (_, n) => safeChar(Number(n)))
    .replace(/&#x([0-9a-f]{1,6});/gi, (_, n) => safeChar(parseInt(n, 16)))
    .replace(/&amp;/g, "&");
const safeChar = (c: number) =>
  c >= 0x20 && c <= 0x10ffff && !(c >= 0xd800 && c <= 0xdfff) ? String.fromCodePoint(c) : "";
const enc = (s: string) =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

function cleanValue(name: string, raw: string): string | null {
  const v = decode(raw).trim();
  if (v.length > 20_000) return null;
  // eslint-disable-next-line no-control-regex
  if (/[<>\u0000-\u0008\u000B\u000C\u000E-\u001F]/.test(v)) return null;
  if (/javascript:|vbscript:|data:|expression\s*\(|@import/i.test(v)) return null;
  const urls = v.match(/url\s*\(([^)]*)\)/gi);
  if (urls && !urls.every((u) => /^url\(\s*#[A-Za-z][\w-]{0,40}\s*\)$/.test(u))) return null;
  if (name === "font-family") {
    const fam = v.replace(/['"]/g, "").split(",")[0]!.trim();
    return FONTS.has(fam)
      ? fam
      : /serif/i.test(fam) && !/sans/i.test(fam)
        ? "DejaVu Serif"
        : "DejaVu Sans";
  }
  if (name === "id" && !/^[A-Za-z][\w-]{0,40}$/.test(v)) return null;
  return v;
}

/** Kichik, qat'iy XML tahlilchisi (faqat SVG kichik to'plami uchun) */
function parse(src: string): El | null {
  const s = src
    .replace(/^\uFEFF/, "")
    .replace(/<\?xml[^>]*\?>/, "")
    .trim();
  if (/<!DOCTYPE|<!ENTITY|<!\[CDATA\[|<\?/i.test(s)) return null;
  const root: El = { tag: "#root", attrs: [], children: [] };
  const stack: El[] = [root];
  /** Ruxsat etilmagan teg ichida: ichidagisi butunlay tashlanadi */
  let skipDepth = 0;
  let count = 0;
  let i = 0;
  while (i < s.length) {
    if (s.startsWith("<!--", i)) {
      const end = s.indexOf("-->", i + 4);
      if (end < 0) return null;
      i = end + 3;
      continue;
    }
    if (s[i] === "<") {
      const close = s[i + 1] === "/";
      const m = /^<\/?([A-Za-z][\w:.-]*)/.exec(s.slice(i));
      if (!m) return null;
      const tagName = m[1]!;
      // teg oxiri (qo'shtirnoq ichidagi `>` hisobga olinadi)
      let j = i + m[0].length;
      let q: string | null = null;
      for (; j < s.length; j++) {
        const c = s[j]!;
        if (q) {
          if (c === q) q = null;
        } else if (c === '"' || c === "'") q = c;
        else if (c === ">") break;
      }
      if (j >= s.length) return null;
      const inner = s.slice(i + m[0].length, j);
      i = j + 1;
      if (close) {
        if (skipDepth) {
          skipDepth--;
          continue;
        }
        const top = stack.pop();
        if (!top || top.tag !== tagName || stack.length === 0) return null;
        continue;
      }
      const selfClose = /\/\s*$/.test(inner);
      if (skipDepth || !TAGS.has(tagName)) {
        if (!selfClose) skipDepth++;
        continue;
      }
      if (++count > MAX_ELEMENTS || stack.length > MAX_DEPTH) return null;
      const attrs: [string, string][] = [];
      const re = /([A-Za-z_:][\w:.-]*)\s*=\s*("([^"]*)"|'([^']*)')/g;
      let a: RegExpExecArray | null;
      while ((a = re.exec(inner))) {
        const name = a[1]!;
        if (name === "style") {
          // style="fill:none; stroke:#000" → ruxsat etilgan xossalar alohida atribut bo'ladi
          for (const decl of decode(a[3] ?? a[4] ?? "").split(";")) {
            const k = decl.slice(0, decl.indexOf(":")).trim();
            const raw = decl.slice(decl.indexOf(":") + 1);
            if (!k || !ATTRS.has(k) || attrs.some(([x]) => x === k)) continue;
            const v = cleanValue(k, enc(raw));
            if (v !== null) attrs.push([k, v]);
          }
          continue;
        }
        if (!ATTRS.has(name)) continue;
        const v = cleanValue(name, a[3] ?? a[4] ?? "");
        if (v !== null) attrs.push([name, v]);
      }
      const el: El = { tag: tagName, attrs, children: [] };
      stack[stack.length - 1]!.children.push(el);
      if (!selfClose) stack.push(el);
      continue;
    }
    const next = s.indexOf("<", i);
    const raw = s.slice(i, next < 0 ? s.length : next);
    i = next < 0 ? s.length : next;
    if (skipDepth) continue;
    const parent = stack[stack.length - 1]!;
    // matn faqat text/tspan ichida
    if ((parent.tag === "text" || parent.tag === "tspan") && raw.trim())
      parent.children.push(decode(raw).replace(/\s+/g, " ").slice(0, 200));
  }
  if (stack.length !== 1 || skipDepth) return null;
  const svg = root.children.find((c): c is El => typeof c !== "string");
  return svg && svg.tag === "svg" && root.children.length === 1 ? svg : null;
}

function serialize(el: El): string {
  const attrs = el.attrs.map(([k, v]) => ` ${k}="${enc(v)}"`).join("");
  if (!el.children.length) return `<${el.tag}${attrs}/>`;
  const body = el.children.map((c) => (typeof c === "string" ? enc(c) : serialize(c))).join("");
  return `<${el.tag}${attrs}>${body}</${el.tag}>`;
}

/** O'lchami (px) — renderlash uchun kerak; viewBox yoki width/height dan */
export function svgSize(svg: string): { w: number; h: number } | null {
  const vb = /viewBox="\s*[-\d.]+[\s,]+[-\d.]+[\s,]+([\d.]+)[\s,]+([\d.]+)\s*"/.exec(svg);
  if (vb) return { w: Number(vb[1]), h: Number(vb[2]) };
  const w = /\swidth="([\d.]+)"/.exec(svg);
  const h = /\sheight="([\d.]+)"/.exec(svg);
  return w && h ? { w: Number(w[1]), h: Number(h[1]) } : null;
}

export function sanitizeSvg(src: string): string | null {
  if (!src || src.length > 200_000) return null;
  const tree = parse(src);
  if (!tree) return null;
  if (!tree.attrs.some(([k]) => k === "xmlns"))
    tree.attrs.unshift(["xmlns", "http://www.w3.org/2000/svg"]);
  const out = serialize(tree);
  const size = svgSize(out);
  if (!size || !(size.w > 0 && size.h > 0) || size.w > 10_000 || size.h > 10_000) return null;
  return out;
}
