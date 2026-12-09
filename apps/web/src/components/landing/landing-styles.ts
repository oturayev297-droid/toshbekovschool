/**
 * Bosh sahifa "Aurora Glass" uslublari — faqat "/" uchun. Sahifa ularni inline <style> qilib
 * beradi (alohida render-blocking CSS so'rovi yo'q — LCP tezroq). Klasslar "lp-" prefiksli,
 * boshqa sahifalarda bu <style> umuman chiqmaydi. Ranglar faqat brend tokenlaridan (color-mix).
 */

/** Klass nomlari */
export const s = {
  root: "lp-root",
  header: "lp-header",
  headerInner: "lp-headerInner",
  cta: "lp-cta",
  ctaSm: "lp-ctaSm",
  ctaIcon: "lp-ctaIcon",
  hero: "lp-hero",
  blobs: "lp-blobs",
  blob: "lp-blob",
  blobViolet: "lp-blobViolet",
  blobBlue: "lp-blobBlue",
  blobTeal: "lp-blobTeal",
  heroInner: "lp-heroInner",
  eyebrow: "lp-eyebrow",
  title: "lp-title",
  lead: "lp-lead",
  ctaRow: "lp-ctaRow",
  note: "lp-note",
  visual: "lp-visual",
  minis: "lp-minis",
  mini: "lp-mini",
  miniIcon: "lp-miniIcon",
  miniTitle: "lp-miniTitle",
  miniText: "lp-miniText",
  m1: "lp-m1",
  m2: "lp-m2",
  m3: "lp-m3",
  m4: "lp-m4",
  book: "lp-book",
  b1: "lp-b1",
  b2: "lp-b2",
  b3: "lp-b3",
  b4: "lp-b4",
  quotes: "lp-quotes",
  quote: "lp-quote",
  features: "lp-features",
  featuresTitle: "lp-featuresTitle",
  grid: "lp-grid",
  card: "lp-card",
  cardIcon: "lp-cardIcon",
  cardTitle: "lp-cardTitle",
  cardText: "lp-cardText",
  footer: "lp-footer",
  footerInner: "lp-footerInner",
} as const;

export const LANDING_CSS = `
/*
 * Bosh sahifa "Aurora Glass" — faqat "/" uchun (CSS module, boshqa sahifalarga ta'sir qilmaydi).
 * Ranglar faqat brend tokenlaridan (tokens.css) color-mix() orqali. Animatsiya faqat
 * transform/opacity (ikonka "chizilishi" — bir martalik stroke-dashoffset).
 */

.lp-root {
  /* to'q ko'k asos: primary + ozgina accent, qoraytirilgan */
  --lp-bg: color-mix(
    in oklab,
    color-mix(in oklab, var(--brand-primary) 80%, var(--brand-accent)) 78%,
    black
  );
  --lp-glass: linear-gradient(
    150deg,
    color-mix(in srgb, white 13%, transparent),
    color-mix(in srgb, white 4%, transparent)
  );
  --lp-line: color-mix(in srgb, white 16%, transparent);
  --lp-fallback: color-mix(in oklab, var(--lp-bg) 90%, transparent);
  --lp-grad-text: linear-gradient(
    100deg,
    white 10%,
    var(--brand-accent-soft) 55%,
    var(--brand-surface-soft) 95%
  );
  --lp-header-h: 4rem;

  min-height: 100dvh;
  display: flex;
  flex-direction: column;
  background: var(--lp-bg);
  color: white;
  overflow-x: clip;
}

.lp-root > main {
  flex: 1;
}

/* ---------- Navbar ---------- */
.lp-header {
  position: sticky;
  top: 0;
  z-index: 30;
  height: var(--lp-header-h);
  background: color-mix(in srgb, white 6%, transparent);
  border-bottom: 1px solid color-mix(in srgb, white 12%, transparent);
  backdrop-filter: blur(16px) saturate(140%);
  -webkit-backdrop-filter: blur(16px) saturate(140%);
}

.lp-headerInner {
  max-width: 72rem;
  height: 100%;
  margin: 0 auto;
  padding: 0 1rem;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 1rem;
}

/* ---------- Kirish tugmasi ---------- */
.lp-cta {
  position: relative;
  isolation: isolate;
  display: inline-flex;
  align-items: center;
  gap: 0.5rem;
  padding: 0.85rem 1.6rem;
  border-radius: 999px;
  font-weight: 700;
  color: white;
  text-decoration: none;
  background: linear-gradient(
    135deg,
    var(--brand-accent),
    color-mix(in oklab, var(--brand-accent) 62%, var(--brand-primary))
  );
  box-shadow: inset 0 1px 0 color-mix(in srgb, white 22%, transparent);
  transition: transform 0.25s ease;
}

/* hover porlash: alohida qatlam, faqat opacity o'zgaradi */
.lp-cta::after {
  content: "";
  position: absolute;
  inset: -6px;
  z-index: -1;
  border-radius: inherit;
  background: radial-gradient(
    closest-side,
    color-mix(in srgb, var(--brand-accent) 75%, transparent),
    transparent
  );
  filter: blur(10px);
  opacity: 0;
  transition: opacity 0.3s ease;
}

.lp-cta:hover {
  transform: translateY(-1px);
}

.lp-cta:hover::after,
.lp-cta:focus-visible::after {
  opacity: 1;
}

.lp-cta:focus-visible {
  outline: 3px solid var(--brand-accent-soft);
  outline-offset: 3px;
}

.lp-ctaSm {
  padding: 0.5rem 1.05rem;
  font-size: 0.875rem;
}

.lp-ctaIcon {
  width: 1rem;
  height: 1rem;
}

/* ---------- Hero ---------- */
.lp-hero {
  position: relative;
  isolation: isolate;
  overflow: hidden;
  /* navbar ostidan boshlanadi — dog'lar shaffof navbar orqasida ko'rinadi */
  margin-top: calc(var(--lp-header-h) * -1);
  padding-top: var(--lp-header-h);
}

.lp-blobs {
  position: absolute;
  inset: 0;
  z-index: -1;
  pointer-events: none;
}

/* hero pastida dog'lar keskin kesilmasin — statik gradient bilan asta so'nadi (mask'siz, arzon) */
.lp-blobs::after {
  content: "";
  position: absolute;
  inset: auto 0 0;
  height: 35%;
  background: linear-gradient(to bottom, transparent, var(--lp-bg));
}

.lp-blob {
  position: absolute;
  width: 46rem;
  aspect-ratio: 1;
  border-radius: 50%;
  /* "blur" — radial gradientning o'zi: filter: blur() siz, har kadrda qayta chizilmaydi */
  opacity: 0.6;
  animation: lp-drift var(--d) ease-in-out var(--delay, 0s) infinite alternate;
}

.lp-blobViolet {
  --d: 38s;
  --dx: 9rem;
  --dy: 5rem;
  top: -16rem;
  left: -12rem;
  background: radial-gradient(
    closest-side,
    color-mix(in srgb, var(--brand-accent) 95%, transparent),
    color-mix(in srgb, var(--brand-accent) 35%, transparent) 45%,
    transparent
  );
}

.lp-blobBlue {
  --d: 46s;
  --dx: -8rem;
  --dy: 7rem;
  --delay: -10s;
  top: -4rem;
  right: -16rem;
  background: radial-gradient(
    closest-side,
    color-mix(in oklab, var(--brand-surface-soft) 45%, var(--brand-primary)),
    color-mix(
        in srgb,
        color-mix(in oklab, var(--brand-surface-soft) 45%, var(--brand-primary)) 35%,
        transparent
      )
      45%,
    transparent
  );
}

.lp-blobTeal {
  --d: 32s;
  --dx: 6rem;
  --dy: -5rem;
  --delay: -6s;
  bottom: -22rem;
  left: 30%;
  opacity: 0.35;
  background: radial-gradient(
    closest-side,
    color-mix(in oklab, var(--brand-surface-soft) 55%, var(--success)),
    color-mix(
        in srgb,
        color-mix(in oklab, var(--brand-surface-soft) 55%, var(--success)) 35%,
        transparent
      )
      45%,
    transparent
  );
}

@keyframes lp-drift {
  from {
    transform: translate3d(0, 0, 0) scale(1);
  }
  to {
    transform: translate3d(var(--dx), var(--dy), 0) scale(1.08);
  }
}

.lp-heroInner {
  max-width: 72rem;
  margin: 0 auto;
  padding: 2.75rem 1rem 1.5rem;
  display: grid;
  gap: 2rem;
}

.lp-eyebrow {
  font-size: 0.8125rem;
  font-weight: 700;
  letter-spacing: 0.14em;
  text-transform: uppercase;
  color: var(--brand-accent-soft);
}

.lp-title {
  margin-top: 0.75rem;
  max-width: 40rem;
  font-size: clamp(2rem, 1.15rem + 3.6vw, 3.75rem);
  line-height: 1.08;
  font-weight: 800;
  letter-spacing: -0.02em;
  text-wrap: balance;
  color: white;
  background: var(--lp-grad-text);
  -webkit-background-clip: text;
  background-clip: text;
  -webkit-text-fill-color: transparent;
}

.lp-lead {
  margin-top: 1.25rem;
  max-width: 36rem;
  font-size: 1.0625rem;
  line-height: 1.6;
  color: color-mix(in srgb, white 84%, transparent);
}

.lp-ctaRow {
  margin-top: 2rem;
  display: flex;
  flex-wrap: wrap;
  gap: 1rem;
}

.lp-note {
  margin-top: 1rem;
  max-width: 28rem;
  font-size: 0.875rem;
  line-height: 1.5;
  color: color-mix(in srgb, white 74%, transparent);
}

/* ---------- O'ng tomon: mini-kartalar va kitoblar ---------- */
.lp-visual {
  position: relative;
  height: 15rem;
}

.lp-minis {
  position: absolute;
  inset: 0;
}

.lp-mini {
  position: absolute;
  display: flex;
  align-items: center;
  gap: 0.75rem;
  width: min(13.5rem, 54%);
  padding: 0.7rem 0.9rem;
  border-radius: 1rem;
  background: var(--lp-glass);
  border: 1px solid var(--lp-line);
  box-shadow: 0 18px 40px -18px color-mix(in srgb, black 60%, transparent);
  transform: rotate(var(--r));
  animation: lp-bob var(--d) ease-in-out infinite alternate;
  will-change: transform;
}

@keyframes lp-bob {
  from {
    transform: translateY(0) rotate(var(--r));
  }
  to {
    transform: translateY(-14px) rotate(calc(var(--r) * -0.5));
  }
}

.lp-miniIcon {
  flex: none;
  display: grid;
  place-items: center;
  width: 2.25rem;
  height: 2.25rem;
  border-radius: 0.7rem;
  background: linear-gradient(
    135deg,
    var(--brand-accent),
    color-mix(in oklab, var(--brand-accent) 55%, var(--brand-primary))
  );
}

.lp-miniIcon svg {
  width: 1.15rem;
  height: 1.15rem;
}

.lp-miniTitle {
  display: block;
  font-size: 0.9375rem;
  font-weight: 700;
  line-height: 1.25;
}

.lp-miniText {
  display: block;
  font-size: 0.8125rem;
  line-height: 1.3;
  color: color-mix(in srgb, white 78%, transparent);
}

/* mobil: 2 ta karta */
.lp-m1 {
  left: 0;
  top: 4%;
}
.lp-m2 {
  right: 0;
  top: 52%;
}
.lp-m3,
.lp-m4 {
  display: none;
}

/* kitoblar: yupqa kontur, aniq ko'rinadi, matn orqasiga tushmaydi (faqat .visual ichida) */
.lp-book {
  position: absolute;
  height: auto;
  aspect-ratio: 1;
  color: var(--brand-accent-soft);
  opacity: 0.6;
  animation: lp-float var(--d) ease-in-out var(--delay) infinite alternate;
  will-change: transform;
}

.lp-b1 {
  width: 5.5rem;
  right: 4%;
  top: -2%;
}
.lp-b2 {
  width: 4.75rem;
  left: 6%;
  top: 44%;
  color: var(--brand-surface-soft);
}
.lp-b3 {
  display: none;
  color: var(--brand-surface-soft);
  opacity: 0.55;
}
.lp-b4 {
  display: none;
  opacity: 0.5;
}

@keyframes lp-float {
  from {
    transform: translate3d(0, 0, 0) rotate(-3deg);
  }
  to {
    transform: translate3d(6px, -16px, 0) rotate(4deg);
  }
}

/* ---------- Motivatsion gap ---------- */
.lp-quotes {
  display: grid;
  max-width: 72rem;
  margin: 0 auto;
  padding: 0.5rem 1rem 3rem;
}

/* hammasi bitta katakda: balandlik eng uzun gapga teng, layout sakramaydi */
.lp-quote {
  grid-area: 1 / 1;
  align-self: center;
  max-width: 44rem;
  font-size: clamp(1.375rem, 1rem + 1.9vw, 2.25rem);
  line-height: 1.25;
  font-weight: 800;
  letter-spacing: -0.01em;
  text-wrap: balance;
  background: var(--lp-grad-text);
  -webkit-background-clip: text;
  background-clip: text;
  -webkit-text-fill-color: transparent;
  opacity: 0;
  /* eski gap darhol yo'qola boshlaydi... */
  transition: opacity 0.6s ease;
}

.lp-quote[data-active="true"] {
  opacity: 1;
  /* ...yangisi esa u to'liq yo'qolgach chiqadi — ustma-ust ko'rinmaydi */
  transition-delay: 0.6s;
}

/* ---------- Funksiya kartalari ---------- */
.lp-features {
  position: relative;
  max-width: 72rem;
  margin: 0 auto;
  padding: 1rem 1rem 4rem;
}

.lp-featuresTitle {
  font-size: 1.5rem;
  font-weight: 800;
  letter-spacing: -0.01em;
}

.lp-grid {
  margin-top: 1.5rem;
  display: grid;
  gap: 1rem;
}

.lp-card {
  position: relative;
  isolation: isolate;
  overflow: hidden;
  padding: 1.5rem;
  border-radius: 1.25rem;
  background: var(--lp-glass);
  border: 1px solid var(--lp-line);
  backdrop-filter: blur(16px);
  -webkit-backdrop-filter: blur(16px);
  transition: transform 0.3s ease;
}

/* hover porlash — faqat opacity */
.lp-card::after {
  content: "";
  position: absolute;
  inset: 0;
  z-index: -1;
  background: radial-gradient(
    120% 80% at 50% 0%,
    color-mix(in srgb, var(--brand-accent) 38%, transparent),
    transparent 70%
  );
  opacity: 0;
  transition: opacity 0.3s ease;
}

.lp-card:hover {
  transform: translateY(-4px);
}

.lp-card:hover::after {
  opacity: 1;
}

.lp-cardIcon {
  display: grid;
  place-items: center;
  width: 3rem;
  height: 3rem;
  border-radius: 0.9rem;
  color: white;
  background: color-mix(in srgb, var(--brand-accent) 40%, transparent);
  border: 1px solid var(--lp-line);
}

.lp-cardIcon svg {
  width: 1.4rem;
  height: 1.4rem;
}

/* ikonka ekranga kirganda bir marta "chiziladi" */
.lp-cardIcon svg > * {
  stroke-dasharray: 100;
  stroke-dashoffset: 0;
  transition: stroke-dashoffset 1.4s ease;
}

.lp-grid[data-reveal="pending"] .lp-cardIcon svg > * {
  stroke-dashoffset: 100;
  transition: none;
}

.lp-cardTitle {
  margin-top: 1rem;
  font-size: 1.0625rem;
  font-weight: 700;
}

.lp-cardText {
  margin-top: 0.4rem;
  font-size: 0.9375rem;
  line-height: 1.55;
  color: color-mix(in srgb, white 80%, transparent);
}

/* ---------- Footer ---------- */
.lp-footer {
  border-top: 1px solid color-mix(in srgb, white 10%, transparent);
  background: color-mix(in srgb, white 4%, transparent);
  backdrop-filter: blur(10px);
  -webkit-backdrop-filter: blur(10px);
}

.lp-footerInner {
  max-width: 72rem;
  margin: 0 auto;
  padding: 1.25rem 1rem;
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 0.75rem;
  font-size: 0.875rem;
  color: color-mix(in srgb, white 72%, transparent);
}

/* ---------- Telefon (<640px): ixcham mini-kartalar ---------- */
@media (max-width: 639px) {
  .lp-mini {
    width: 62%;
    padding: 0.6rem 0.75rem;
    gap: 0.6rem;
  }
  .lp-miniIcon {
    width: 2rem;
    height: 2rem;
  }
  /* shrift almashganda (swap) qatorlar soni o'zgarsa ham layout siljimaydi */
  .lp-title {
    min-height: 3lh;
  }
}

/* ---------- Planshet (>=640px) ---------- */
@media (min-width: 640px) {
  .lp-headerInner,
  .lp-heroInner,
  .lp-quotes,
  .lp-features,
  .lp-footerInner {
    padding-left: 1.5rem;
    padding-right: 1.5rem;
  }
  .lp-heroInner {
    padding-top: 4rem;
    gap: 2.5rem;
  }
  .lp-lead {
    font-size: 1.125rem;
  }
  .lp-visual {
    height: 20rem;
  }
  .lp-grid {
    grid-template-columns: repeat(2, 1fr);
  }
  .lp-featuresTitle {
    font-size: 1.75rem;
  }
  .lp-m1 {
    left: 2%;
    top: 4%;
  }
  .lp-m2 {
    right: 2%;
    top: 10%;
  }
  .lp-m3,
  .lp-m4 {
    display: flex;
  }
  .lp-m3 {
    left: 18%;
    top: 56%;
  }
  .lp-m4 {
    right: 14%;
    top: 68%;
  }
  .lp-b1 {
    width: 7rem;
    left: 40%;
    right: auto;
    top: 2%;
  }
  .lp-b2 {
    width: 5rem;
    left: 2%;
    top: 40%;
  }
  .lp-b3 {
    display: block;
    width: 5.5rem;
    right: 1%;
    top: 46%;
  }
}

/*
 * ---------- MOBIL YENGIL REJIM (<=768px) ----------
 * backdrop-filter yo'q (to'q yarim-shaffof fon), 1 ta statik radial dog' (hero foni),
 * mini-kartalar va kitoblar 2 tadan, statik. Gap almashinuvi va ikonka chizilishi qoladi.
 * Kompyuter ko'rinishi (>=1024px) bunga tegmaydi.
 */
@media (max-width: 768px) {
  .lp-hero {
    background: radial-gradient(
      28rem 24rem at 0% 0%,
      color-mix(in srgb, var(--brand-accent) 55%, transparent),
      transparent 70%
    );
  }
  .lp-blobs {
    display: none;
  }
  .lp-header {
    background: color-mix(in oklab, var(--lp-bg) 90%, transparent);
    backdrop-filter: none;
    -webkit-backdrop-filter: none;
  }
  .lp-card,
  .lp-footer {
    background: color-mix(in srgb, white 6%, transparent);
    backdrop-filter: none;
    -webkit-backdrop-filter: none;
  }
  .lp-mini {
    background: color-mix(in srgb, white 9%, transparent);
    box-shadow: none;
    animation: none;
    will-change: auto;
  }
  .lp-book {
    animation: none;
    will-change: auto;
  }
  /* hover porlashlari sensorli ekranda kerak emas — qatlam ham chizilmaydi */
  .lp-cta::after,
  .lp-card::after {
    display: none;
  }
  .lp-visual {
    height: 15rem;
  }
  .lp-m1 {
    left: 0;
    top: 4%;
  }
  .lp-m2 {
    right: 0;
    top: 52%;
  }
  .lp-m3,
  .lp-m4,
  .lp-b3,
  .lp-b4 {
    display: none;
  }
  .lp-b1 {
    width: 5.5rem;
    left: auto;
    right: 4%;
    top: -2%;
  }
  .lp-b2 {
    width: 4.75rem;
    left: 6%;
    top: 44%;
  }
}

/* ---------- Desktop (>=1024px): 2 ustun, 4 ta karta bir qatorda ---------- */
@media (min-width: 1024px) {
  .lp-heroInner {
    grid-template-columns: 1.15fr 1fr;
    align-items: center;
    gap: 3rem;
    padding-top: 5.5rem;
    padding-bottom: 2rem;
  }
  .lp-visual {
    height: 29rem;
  }
  .lp-quotes {
    padding-bottom: 4rem;
  }
  .lp-grid {
    grid-template-columns: repeat(4, 1fr);
  }
  .lp-m1 {
    left: 2%;
    top: 6%;
  }
  .lp-m2 {
    right: 0;
    top: 30%;
  }
  .lp-m3 {
    left: 6%;
    top: 58%;
  }
  .lp-m4 {
    right: 4%;
    top: 82%;
  }
  .lp-b1 {
    width: 8.5rem;
    left: auto;
    right: 4%;
    top: -3%;
  }
  .lp-b2 {
    width: 6.5rem;
    left: 3%;
    top: 26%;
  }
  .lp-b3 {
    width: 6.5rem;
    right: 10%;
    top: 50%;
  }
  .lp-b4 {
    display: block;
    width: 7rem;
    left: 10%;
    top: 76%;
  }
  /* suzuvchi glass faqat katta ekranda (mobil GPU'ni ayash) */
  .lp-mini {
    backdrop-filter: blur(14px);
    -webkit-backdrop-filter: blur(14px);
  }
}

/* ---------- backdrop-filter yo'q: to'q yarim-shaffof fallback ---------- */
@supports not ((backdrop-filter: blur(1px)) or (-webkit-backdrop-filter: blur(1px))) {
  .lp-header,
  .lp-mini,
  .lp-card,
  .lp-footer {
    background: var(--lp-fallback);
  }
}

/* ---------- Tab yashirin: animatsiyalar to'xtaydi ---------- */
.lp-root[data-paused="true"] .lp-blob,
.lp-root[data-paused="true"] .lp-book,
.lp-root[data-paused="true"] .lp-mini {
  animation-play-state: paused;
}

/* ---------- prefers-reduced-motion: barcha animatsiya o'chadi ---------- */
@media (prefers-reduced-motion: reduce) {
  .lp-blob,
  .lp-book,
  .lp-mini {
    animation: none !important;
    will-change: auto;
  }
  .lp-quote,
  .lp-cta,
  .lp-cta::after,
  .lp-card,
  .lp-card::after,
  .lp-cardIcon svg > * {
    transition: none !important;
  }
  .lp-grid[data-reveal="pending"] .lp-cardIcon svg > * {
    stroke-dashoffset: 0;
  }
  .lp-cta:hover,
  .lp-card:hover {
    transform: none;
  }
}
`;
