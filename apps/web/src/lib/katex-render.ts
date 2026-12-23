import katex from "katex";

/**
 * LaTeX → HTML (KaTeX). Xavfsiz sozlamalar: trust har doim rad (\href, \url, \includegraphics,
 * \html* o'chiq), hajm/kengayish chegaralari (DoS'ga qarshi).
 * Xato formula (sintaksis, noma'lum buyruq, ruxsatsiz buyruq): null — chaqiruvchi sokin zaxira
 * ko'rinishni chiqaradi (qizil matn yo'q, sahifa buzilmaydi). Buning uchun KaTeX xatoni
 * istisno sifatida beradi va u shu yerda ushlanadi — tashqariga hech qachon chiqmaydi.
 * Natija baribir DOMPurify'dan o'tkaziladi (math-content.tsx).
 */
const MACROS: Record<string, string> = {
  // O'zbek/rus maktab belgilari
  "\\tg": "\\operatorname{tg}",
  "\\ctg": "\\operatorname{ctg}",
  "\\arctg": "\\operatorname{arctg}",
  "\\arcctg": "\\operatorname{arcctg}",
  "\\cosec": "\\operatorname{cosec}",
};

const cache = new Map<string, string | null>();
const CACHE_MAX = 800;

export function renderTex(tex: string, display: boolean): string | null {
  const key = `${display ? "D" : "I"}${tex}`;
  const hit = cache.get(key);
  if (hit !== undefined) return hit;
  let html: string | null;
  if (!tex.trim() || tex.length > 3000) html = null;
  else
    try {
      let untrusted = false;
      html = katex.renderToString(tex, {
        displayMode: display,
        throwOnError: true,
        errorColor: "inherit",
        trust: () => {
          untrusted = true;
          return false;
        },
        strict: "ignore",
        maxSize: 20,
        maxExpand: 300,
        output: "htmlAndMathml",
        macros: { ...MACROS },
      });
      if (untrusted || html.includes("katex-error")) html = null;
    } catch {
      html = null;
    }
  if (cache.size >= CACHE_MAX) cache.delete(cache.keys().next().value!);
  cache.set(key, html);
  return html;
}
