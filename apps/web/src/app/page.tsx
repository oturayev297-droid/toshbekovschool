import type { CSSProperties } from "react";
import {
  BookOpenCheck,
  Bot,
  CalendarCheck,
  GraduationCap,
  Moon,
  Users,
  Wallet,
  type LucideIcon,
} from "lucide-react";
import { Logo } from "@/components/brand/logo";
import { Blobs, Books } from "@/components/landing/decor";
import { LandingAuthNote, LandingCta } from "@/components/landing/landing-auth";
import { LANDING_CSS, s } from "@/components/landing/landing-styles";
import { MotionRoot, MotivationRotator, RevealList } from "@/components/landing/motion";
import { t } from "@/i18n";

const l = t.landing;
const FEATURE_ICONS: LucideIcon[] = [BookOpenCheck, Users, Bot, Moon];
const HERO_ICONS: LucideIcon[] = [CalendarCheck, GraduationCap, Wallet, Bot];
const MINI_POS = [s.m1, s.m2, s.m3, s.m4];
/** Mini-kartalarning suzish davomiyligi (s) va burchagi (deg) */
const HERO_MOTION = [
  { d: 9, r: -4 },
  { d: 11, r: 3 },
  { d: 10, r: 2 },
  { d: 12, r: -3 },
];

/**
 * Landing (ildiz sahifa) — "Aurora Glass". Server komponent: client qismlar faqat «Kirish»
 * (sessiyaga qarab), gap almashinuvi, ikonka reveal va tab yashirinligida pauza.
 * Ochiq ro'yxatdan o'tish yo'q — hisobni maktab ochadi.
 */
export default function LandingPage() {
  return (
    <MotionRoot>
      {/* Uslublar inline: alohida CSS so'rovi yo'q (React 19 <head> ga ko'taradi) */}
      <style href="lp-landing" precedence="default">
        {LANDING_CSS}
      </style>
      <header className={s.header}>
        <div className={s.headerInner}>
          <Logo size={36} tone="light" />
          <LandingCta size="sm" />
        </div>
      </header>

      <main>
        <section className={s.hero} aria-labelledby="lp-title">
          <Blobs />
          <div className={s.heroInner}>
            <div>
              <p className={s.eyebrow}>{l.brand}</p>
              <h1 id="lp-title" className={s.title}>
                {l.tagline}
              </h1>
              <p className={s.lead}>{l.lead}</p>
              <div className={s.ctaRow}>
                <LandingCta />
              </div>
              <LandingAuthNote />
            </div>

            <div className={s.visual}>
              <Books />
              <ul className={s.minis} aria-label={l.heroCardsLabel}>
                {l.heroCards.map((c, i) => {
                  const Icon = HERO_ICONS[i] ?? Bot;
                  const m = HERO_MOTION[i] ?? { d: 10, r: 0 };
                  return (
                    <li
                      key={c.title}
                      className={`${s.mini} ${MINI_POS[i] ?? ""}`}
                      style={{ "--d": `${m.d}s`, "--r": `${m.r}deg` } as CSSProperties}
                    >
                      <span className={s.miniIcon}>
                        <Icon aria-hidden="true" />
                      </span>
                      <span>
                        <span className={s.miniTitle}>{c.title}</span>
                        <span className={s.miniText}>{c.text}</span>
                      </span>
                    </li>
                  );
                })}
              </ul>
            </div>
          </div>

          <MotivationRotator quotes={l.quotes} label={l.quotesLabel} />
        </section>

        <section className={s.features} aria-labelledby="lp-features">
          <h2 id="lp-features" className={s.featuresTitle}>
            {l.featuresTitle}
          </h2>
          <RevealList className={s.grid}>
            {l.features.map((f, i) => {
              const Icon = FEATURE_ICONS[i] ?? BookOpenCheck;
              return (
                <li key={f.title} className={s.card}>
                  <span className={s.cardIcon}>
                    <Icon aria-hidden="true" />
                  </span>
                  <h3 className={s.cardTitle}>{f.title}</h3>
                  <p className={s.cardText}>{f.text}</p>
                </li>
              );
            })}
          </RevealList>
        </section>
      </main>

      <footer className={s.footer}>
        <div className={s.footerInner}>
          <Logo size={24} tone="light" />
          <span>{l.footer(new Date().getFullYear())}</span>
        </div>
      </footer>
    </MotionRoot>
  );
}
