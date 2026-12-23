/**
 * Savol matni belgilash tili (kichik, xavfsiz): HTML qabul qilinmaydi — matn React orqali
 * chiqariladi, faqat KaTeX natijasi (DOMPurify'dan o'tib) HTML sifatida qo'yiladi.
 *
 * - `$...$` — qator ichidagi formula, `$$...$$` — alohida qatordagi formula (bir necha qator bo'lishi mumkin)
 * - `\$` — oddiy dollar belgisi
 * - `**qalin**`
 * - jadval: `| a | b |` qatorlari, ikkinchi qator `|---|---|` (ixtiyoriy)
 * - chizma: `![alt](img:<uuid>#<en>x<bo'yi>)` — faqat bizning rasm jadvalidan (tashqi manzil yo'q)
 */

export type Inline =
  | { kind: "text"; text: string }
  | { kind: "bold"; children: Inline[] }
  | { kind: "math"; tex: string; display?: boolean }
  | { kind: "image"; id: string; alt: string; width: number; height: number };

export type Block =
  | { kind: "para"; lines: Inline[][] }
  | { kind: "math"; tex: string }
  | { kind: "image"; id: string; alt: string; width: number; height: number }
  | { kind: "table"; head: Inline[][] | null; rows: Inline[][][] };

const UUID = "[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}";
const IMAGE_AT = new RegExp(`^!\\[([^\\]\\n]{0,200})\\]\\(img:(${UUID})#(\\d{1,4})x(\\d{1,4})\\)`);
const IMAGE_LINE = new RegExp(`^\\s*${IMAGE_AT.source.slice(1)}\\s*$`);

/**
 * Qator ichidagi `$` formulasi yopilgan joyni topadi (Pandoc qoidasi): ochuvchi `$` dan keyin
 * bo'shliq emas, yopuvchi `$` dan oldin bo'shliq emas va keyin raqam emas. Topilmasa -1.
 */
function closingDollar(s: string, from: number): number {
  if (from >= s.length || /\s/.test(s[from]!)) return -1;
  for (let j = from; j < s.length; j++) {
    const c = s[j]!;
    if (c === "\\") {
      j++;
      continue;
    }
    if (c === "\n") return -1;
    if (c === "$") {
      if (j === from || /\s/.test(s[j - 1]!) || /\d/.test(s[j + 1] ?? "")) return -1;
      return j;
    }
  }
  return -1;
}

export function parseInline(s: string): Inline[] {
  const out: Inline[] = [];
  let buf = "";
  const flush = () => {
    if (buf) out.push({ kind: "text", text: buf });
    buf = "";
  };
  let i = 0;
  while (i < s.length) {
    const c = s[i]!;
    if (c === "\\" && s[i + 1] === "$") {
      buf += "$";
      i += 2;
      continue;
    }
    if (c === "$" && s[i + 1] === "$") {
      const end = s.indexOf("$$", i + 2);
      if (end > i + 2) {
        flush();
        out.push({ kind: "math", tex: s.slice(i + 2, end).trim(), display: true });
        i = end + 2;
        continue;
      }
    }
    if (c === "$") {
      const end = closingDollar(s, i + 1);
      if (end > 0) {
        flush();
        out.push({ kind: "math", tex: s.slice(i + 1, end) });
        i = end + 1;
        continue;
      }
    }
    if (c === "*" && s[i + 1] === "*") {
      const end = s.indexOf("**", i + 2);
      if (end > i + 2) {
        flush();
        out.push({ kind: "bold", children: parseInline(s.slice(i + 2, end)) });
        i = end + 2;
        continue;
      }
    }
    if (c === "!" && s[i + 1] === "[") {
      const m = IMAGE_AT.exec(s.slice(i));
      if (m) {
        flush();
        out.push(imageOf(m));
        i += m[0].length;
        continue;
      }
    }
    buf += c;
    i++;
  }
  flush();
  return out;
}

const imageOf = (m: RegExpExecArray) => ({
  kind: "image" as const,
  alt: m[1]!.trim(),
  id: m[2]!,
  width: Number(m[3]),
  height: Number(m[4]),
});

/** Jadval qatorini kataklarga bo'lish: `$...$` ichidagi `|` bo'luvchi emas (|x| kabi) */
function splitRow(line: string): string[] {
  let s = line.trim();
  if (s.startsWith("|")) s = s.slice(1);
  if (s.endsWith("|") && !s.endsWith("\\|")) s = s.slice(0, -1);
  const cells: string[] = [];
  let cur = "";
  let inMath = false;
  for (let i = 0; i < s.length; i++) {
    const c = s[i]!;
    if (c === "\\" && i + 1 < s.length) {
      cur += c + s[i + 1];
      i++;
      continue;
    }
    if (c === "$") inMath = !inMath;
    if (c === "|" && !inMath) {
      cells.push(cur.trim());
      cur = "";
      continue;
    }
    cur += c;
  }
  cells.push(cur.trim());
  return cells;
}

const isTableLine = (l: string) => /^\s*\|.*\|\s*$/.test(l);
const isSeparator = (l: string) => /^\s*\|?(\s*:?-{3,}:?\s*\|)+\s*:?-{0,}:?\s*\|?\s*$/.test(l);

export function parseMarkup(src: string): Block[] {
  const lines = src.replace(/\r\n?/g, "\n").split("\n");
  const blocks: Block[] = [];
  let para: string[] = [];
  const flushPara = () => {
    if (para.length) blocks.push({ kind: "para", lines: para.map(parseInline) });
    para = [];
  };
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]!;
    const trimmed = line.trim();
    if (!trimmed) {
      flushPara();
      continue;
    }
    // $$ bilan boshlanib, shu yoki keyingi qatorlarda $$ bilan yopiladigan blok formula
    if (trimmed.startsWith("$$")) {
      const rest = [trimmed.slice(2)];
      let j = i;
      let closed = rest[0]!.includes("$$");
      while (!closed && j + 1 < lines.length) {
        j++;
        rest.push(lines[j]!);
        closed = lines[j]!.includes("$$");
      }
      const joined = rest.join("\n");
      const end = joined.indexOf("$$");
      if (closed && end >= 0 && !joined.slice(end + 2).trim()) {
        flushPara();
        blocks.push({ kind: "math", tex: joined.slice(0, end).trim() });
        i = j;
        continue;
      }
    }
    const img = IMAGE_LINE.exec(line);
    if (img) {
      flushPara();
      blocks.push(imageOf(img));
      continue;
    }
    if (isTableLine(line)) {
      flushPara();
      const rows: string[] = [];
      while (i < lines.length && isTableLine(lines[i]!)) rows.push(lines[i++]!);
      i--;
      const hasHead = rows.length > 1 && isSeparator(rows[1]!);
      const body = rows
        .filter((_, k) => !(hasHead && k === 1))
        .map((r) => splitRow(r).map(parseInline));
      blocks.push({
        kind: "table",
        head: hasHead ? body[0]! : null,
        rows: hasHead ? body.slice(1) : body,
      });
      continue;
    }
    para.push(line);
  }
  flushPara();
  return blocks;
}

/** Matnda formula/jadval/chizma bormi (oldindan ko'rish kerakmi) */
export const hasMarkup = (s: string) => /\$|^\s*\||!\[|\*\*/m.test(s);
