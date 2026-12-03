import { Fragment, type ReactNode } from "react";

/**
 * AI javobidagi oddiy markdown: **qalin**, *kursiv* / _kursiv_, "* " yoki "- " bilan boshlangan
 * qator — "• " ro'yxat belgisi. HTML sifatida emas, React elementlari bilan chiqadi (xavfsiz).
 * Qolgan belgilar o'zgarishsiz; qator uzilishlari ota elementdagi `whitespace-pre-wrap` bilan.
 */
const INLINE =
  /\*\*(.+?)\*\*|(?<![\w*])\*(?!\s)(.+?)(?<!\s)\*(?![\w*])|(?<![\w_])_(?!\s)(.+?)(?<!\s)_(?![\w_])/g;

function inline(line: string, key: string): ReactNode[] {
  const out: ReactNode[] = [];
  let last = 0;
  let i = 0;
  for (const m of line.matchAll(INLINE)) {
    if (m.index > last) out.push(line.slice(last, m.index));
    if (m[1] !== undefined) out.push(<strong key={`${key}-${i++}`}>{m[1]}</strong>);
    else out.push(<em key={`${key}-${i++}`}>{m[2] ?? m[3]}</em>);
    last = m.index + m[0].length;
  }
  if (last < line.length) out.push(line.slice(last));
  return out;
}

export function richTextParts(text: string): ReactNode[] {
  return text.split("\n").map((raw, n) => {
    const bullet = /^(\s*)[*-]\s+/.exec(raw);
    const line = bullet ? `${bullet[1]}• ${raw.slice(bullet[0].length)}` : raw;
    return (
      <Fragment key={n}>
        {n > 0 && "\n"}
        {inline(line, String(n))}
      </Fragment>
    );
  });
}

export function RichText({ text }: { text: string }) {
  return <>{richTextParts(text)}</>;
}
