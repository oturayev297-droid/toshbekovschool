import type { CSSProperties } from "react";
import { s } from "./landing-styles";

/**
 * Dekor: fon "dog'lari" va yupqa chiziqli kitob/daftar shakllari (o'zimiz chizgan, hech bir
 * personaj yoki brendga o'xshamaydi). Hammasi aria-hidden, animatsiya faqat transform.
 */

/** viewBox 0 0 64 64, faqat kontur (fill: none) */
const SHAPES = {
  open: (
    <>
      <path d="M32 18c-6-4-14-5.2-24-4.2v34c10-1 18 .2 24 4.2 6-4 14-5.2 24-4.2v-34c-10-1-18 .2-24 4.2z" />
      <path d="M32 18v34" />
      <path d="M14 24c4.6-.3 8.4.3 12 1.7M14 31c4.6-.3 8.4.3 12 1.7M14 38c4.6-.3 8.4.3 12 1.7M38 25.7c3.6-1.4 7.4-2 12-1.7M38 32.7c3.6-1.4 7.4-2 12-1.7M38 39.7c3.6-1.4 7.4-2 12-1.7" />
    </>
  ),
  notebook: (
    <>
      <rect x="17" y="8" width="35" height="48" rx="4" />
      <path d="M12 15h9M12 23h9M12 31h9M12 39h9M12 47h9" />
      <path d="M27 20h17M27 28h17M27 36h11" />
    </>
  ),
  closed: (
    <>
      <path d="M14 12a4 4 0 0 1 4-4h30v40H18a4 4 0 0 0-4 4z" />
      <path d="M14 52a4 4 0 0 0 4 4h30v-8" />
      <path d="M26 8v20l5-4 5 4V8" />
    </>
  ),
  stack: (
    <>
      <rect x="9" y="42" width="46" height="12" rx="2" />
      <rect x="13" y="29" width="40" height="12" rx="2" transform="rotate(-5 33 35)" />
      <rect x="11" y="16" width="42" height="12" rx="2" />
      <path d="M17 42v12M20 16v12M45 16v12" />
    </>
  ),
} as const;

type Book = { shape: keyof typeof SHAPES; cls: string; d: number; delay: number };

/** 4 ta kitob: mobilda faqat 1–2-si, planshetda 1–3, desktopda hammasi (CSS'da) */
export const BOOKS: readonly Book[] = [
  { shape: "open", cls: s.b1, d: 26, delay: -4 },
  { shape: "notebook", cls: s.b2, d: 32, delay: -12 },
  { shape: "closed", cls: s.b3, d: 29, delay: -7 },
  { shape: "stack", cls: s.b4, d: 35, delay: -18 },
];

export function Books() {
  return (
    <>
      {BOOKS.map((b) => (
        <svg
          key={b.shape}
          className={`${s.book} ${b.cls}`}
          style={{ "--d": `${b.d}s`, "--delay": `${b.delay}s` } as CSSProperties}
          viewBox="0 0 64 64"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.6"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
          focusable="false"
        >
          {SHAPES[b.shape]}
        </svg>
      ))}
    </>
  );
}

/** 3 ta yumshoq gradient dog' (binafsha, ko'k, feruza); mobilda 2 ta */
export function Blobs() {
  return (
    <div className={s.blobs} aria-hidden="true">
      <span className={`${s.blob} ${s.blobViolet}`} />
      <span className={`${s.blob} ${s.blobBlue}`} />
      <span className={`${s.blob} ${s.blobTeal}`} />
    </div>
  );
}
