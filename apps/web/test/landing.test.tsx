import { readFileSync } from "node:fs";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: () => {}, push: () => {} }),
  usePathname: () => "/",
}));

const { t } = await import("@/i18n");
const { default: LandingPage } = await import("@/app/page");
const { MotivationRotator, nextQuoteIndex, QUOTE_INTERVAL_MS } =
  await import("@/components/landing/motion");
const { BOOKS } = await import("@/components/landing/decor");

const l = t.landing;
const css = readFileSync(
  new URL("../src/components/landing/landing.module.css", import.meta.url),
  "utf8",
);
/** React SSR apostrofni &#x27; qilib chiqaradi */
const esc = (s: string) => s.replace(/'/g, "&#x27;");

/** CSS ichidan bitta blokni (qavslari bilan) qirqib oladi */
function block(start: string) {
  const i = css.indexOf(start);
  expect(i, start).toBeGreaterThanOrEqual(0);
  let depth = 0;
  for (let j = css.indexOf("{", i); j < css.length; j++) {
    if (css[j] === "{") depth++;
    if (css[j] === "}" && --depth === 0) return css.slice(i, j + 1);
  }
  throw new Error("blok yopilmagan: " + start);
}

describe("i18n kalitlari", () => {
  it("landing matnlari to'liq", () => {
    for (const k of [
      "brand",
      "tagline",
      "lead",
      "login",
      "toCabinet",
      "accountsNote",
      "featuresTitle",
      "quotesLabel",
      "heroCardsLabel",
    ] as const) {
      expect(typeof l[k] === "string" && l[k].length > 0, k).toBe(true);
    }
    expect(l.tagline).toContain("bitta maktabda");
    expect(l.quotes).toHaveLength(4);
    expect(l.features).toHaveLength(4);
    expect(l.heroCards.map((c) => c.title)).toEqual([
      "Davomat",
      "Baholar",
      "To'lovlar",
      "AI mentor",
    ]);
  });

  it("mini-kartalar va gaplarda to'qima raqam yo'q", () => {
    for (const c of l.heroCards) expect(c.title + c.text).not.toMatch(/\d/);
    for (const q of l.quotes) expect(q).not.toMatch(/\d/);
  });
});

describe("sahifa render", () => {
  const html = renderToStaticMarkup(<LandingPage />);

  it("asosiy matnlar i18n'dan chiqadi", () => {
    expect(html).toContain(esc(l.tagline));
    expect(html).toContain(esc(l.lead));
    for (const c of l.heroCards) expect(html).toContain(esc(c.title));
    for (const f of l.features) expect(html).toContain(esc(f.title));
  });

  it("Kirish faqat navbar va heroda (pastda takror yo'q)", () => {
    expect(html.match(/href="\/login"/g)).toHaveLength(2);
    const footer = html.slice(html.indexOf("<footer"));
    expect(footer).not.toContain("/login");
  });

  it("semantik tuzilma va dekor aria-hidden", () => {
    expect(html.match(/<h1/g)).toHaveLength(1);
    expect(html).toContain("<header");
    expect(html).toContain("<main");
    expect(html).toContain("<footer");
    const svgs = html.match(/<svg[^>]*>/g) ?? [];
    expect(svgs.length).toBeGreaterThan(8);
    for (const svg of svgs) expect(svg).toContain('aria-hidden="true"');
  });

  it("4 ta kitob va 3 ta dog'", () => {
    expect(BOOKS).toHaveLength(4);
    expect(html.match(/class="blob /g)).toHaveLength(3);
  });
});

describe("gap almashinuvi", () => {
  it("indeks aylanadi", () => {
    const seen = [0];
    for (let i = 0; i < 4; i++) seen.push(nextQuoteIndex(seen.at(-1)!, 4));
    expect(seen).toEqual([0, 1, 2, 3, 0]);
    expect(nextQuoteIndex(0, 0)).toBe(0);
    expect(QUOTE_INTERVAL_MS).toBeGreaterThanOrEqual(6000);
    expect(QUOTE_INTERVAL_MS).toBeLessThanOrEqual(7000);
  });

  it("boshida faqat birinchi gap faol, qolganlari aria-hidden", () => {
    const html = renderToStaticMarkup(
      <MotivationRotator quotes={l.quotes} label={l.quotesLabel} />,
    );
    const ps = html.match(/<p[^>]*>/g) ?? [];
    expect(ps).toHaveLength(4);
    expect(ps[0]).toContain('data-active="true"');
    expect(ps[0]).not.toContain("aria-hidden");
    for (const p of ps.slice(1)) {
      expect(p).toContain('data-active="false"');
      expect(p).toContain('aria-hidden="true"');
    }
  });

  it("ustma-ust ko'rinmaydi: yangi gap eskisi yo'qolgach chiqadi, bitta grid katakda", () => {
    const base = block(".quote {");
    const active = block('.quote[data-active="true"] {');
    expect(base).toContain("grid-area: 1 / 1");
    const dur = Number(/transition: opacity ([\d.]+)s/.exec(base)?.[1]);
    const delay = Number(/transition-delay: ([\d.]+)s/.exec(active)?.[1]);
    expect(delay).toBeGreaterThanOrEqual(dur);
  });
});

describe("harakat va performans qoidalari", () => {
  it("reduced-motion: barcha animatsiya o'chadi", () => {
    const rm = block("@media (prefers-reduced-motion: reduce)");
    for (const c of [".blob", ".book", ".mini"]) expect(rm).toContain(c);
    expect(rm).toContain("animation: none !important");
    for (const c of [".quote", ".card", ".cardIcon svg > *"]) expect(rm).toContain(c);
    expect(rm).toContain("transition: none !important");
  });

  it("tab yashirin bo'lsa animatsiya pauza", () => {
    expect(css).toMatch(/\.root\[data-paused="true"\] \.blob/);
    expect(css).toContain("animation-play-state: paused");
  });

  it("keyframes faqat transform", () => {
    const frames = css.match(/@keyframes[\s\S]*?\n}/g) ?? [];
    expect(frames.length).toBe(3);
    for (const f of frames) {
      const props = [...f.matchAll(/^\s+([a-z-]+):/gm)].map((m) => m[1]);
      for (const p of props) expect(["transform", "opacity"]).toContain(p);
    }
  });

  it("mobil: 2 ta dog', 2 ta kitob, 2 ta mini-karta", () => {
    const mobile = block("@media (max-width: 639px)");
    expect(mobile).toMatch(/\.blobTeal \{\s+display: none/);
    expect(block(".m3,\n.m4 {")).toContain("display: none");
    expect(block(".b3 {")).toContain("display: none");
    expect(block(".b4 {")).toContain("display: none");
  });

  it("rang kodlari qattiq yozilmagan (faqat tokenlar)", () => {
    expect(css).not.toMatch(/#[0-9a-f]{3,8}\b/i);
  });

  it("backdrop-filter fallback bor", () => {
    expect(css).toContain("@supports not ((backdrop-filter: blur(1px))");
  });
});
