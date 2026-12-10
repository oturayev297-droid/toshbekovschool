"use client";

import { useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { s } from "./landing-styles";

/** Tab ko'rinib turibdimi (document.hidden emas). Serverda — ko'rinadi deb olinadi */
function subscribeVisibility(cb: () => void) {
  document.addEventListener("visibilitychange", cb);
  return () => document.removeEventListener("visibilitychange", cb);
}
function usePageVisible() {
  return useSyncExternalStore(
    subscribeVisibility,
    () => !document.hidden,
    () => true,
  );
}

/** prefers-reduced-motion: reduce yoqilganmi. Serverda — yo'q */
const REDUCED = "(prefers-reduced-motion: reduce)";
function subscribeReduced(cb: () => void) {
  const mq = window.matchMedia(REDUCED);
  mq.addEventListener("change", cb);
  return () => mq.removeEventListener("change", cb);
}
function useReducedMotion() {
  return useSyncExternalStore(
    subscribeReduced,
    () => window.matchMedia(REDUCED).matches,
    () => false,
  );
}

/** Landing ildizi: tab yashirin bo'lsa ichidagi CSS animatsiyalar to'xtaydi (data-paused) */
export function MotionRoot({ children }: { children: ReactNode }) {
  const visible = usePageVisible();
  return (
    <div className={s.root} data-paused={visible ? undefined : "true"}>
      {children}
    </div>
  );
}

/** Keyingi gap indeksi (aylanma) */
export function nextQuoteIndex(index: number, count: number) {
  return count > 0 ? (index + 1) % count : 0;
}

/** Almashinuv oralig'i (ms). CSS'da eski gap 0.6 s da yo'qoladi, yangisi 0.6 s kechikib chiqadi */
export const QUOTE_INTERVAL_MS = 6500;

/**
 * Motivatsion gaplar. Hammasi bitta grid katakda turadi (balandlik o'zgarmaydi — CLS 0),
 * faqat opacity almashadi: eski gap to'liq yo'qolgach yangisi chiqadi (ustma-ust ko'rinmaydi).
 * Reduced-motion'da birinchi gap statik; tab yashirin bo'lsa almashinuv to'xtaydi.
 */
export function MotivationRotator({ quotes, label }: { quotes: readonly string[]; label: string }) {
  const [index, setIndex] = useState(0);
  const visible = usePageVisible();
  const reduced = useReducedMotion();

  useEffect(() => {
    if (reduced || !visible || quotes.length < 2) return;
    const id = window.setInterval(
      () => setIndex((i) => nextQuoteIndex(i, quotes.length)),
      QUOTE_INTERVAL_MS,
    );
    return () => window.clearInterval(id);
  }, [reduced, visible, quotes.length]);

  const active = reduced ? 0 : index;
  return (
    <div className={s.quotes} role="group" aria-label={label}>
      {quotes.map((q, i) => (
        <p
          key={q}
          className={s.quote}
          data-active={i === active ? "true" : "false"}
          aria-hidden={i === active ? undefined : "true"}
        >
          {q}
        </p>
      ))}
    </div>
  );
}

/**
 * Ro'yxat ekranga kirganda ikonkalar bir marta "chiziladi" (IntersectionObserver).
 * Serverda data-reveal yo'q — JS ishlamasa ham ikonkalar ko'rinadi.
 */
export function RevealList({ className, children }: { className?: string; children: ReactNode }) {
  const ref = useRef<HTMLUListElement>(null);
  const [state, setState] = useState<"pending" | "done" | undefined>(undefined);

  useEffect(() => {
    const el = ref.current;
    if (!el || typeof IntersectionObserver === "undefined") return;
    setState("pending");
    const io = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          setState("done");
          io.disconnect();
        }
      },
      { threshold: 0.2 },
    );
    io.observe(el);
    return () => io.disconnect();
  }, []);

  return (
    <ul ref={ref} className={className} data-reveal={state}>
      {children}
    </ul>
  );
}
