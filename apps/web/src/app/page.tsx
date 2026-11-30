"use client";

import { useEffect } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { BookOpenCheck, Bot, LogIn, Moon, Users } from "lucide-react";
import { Logo } from "@/components/brand/logo";
import { Button } from "@/components/ui/button";
import { ROLE_HOME } from "@/config/nav";
import { t } from "@/i18n";
import { useRole, useSession } from "@/lib/role";

const l = t.landing;
const ICONS = [BookOpenCheck, Users, Bot, Moon];

/**
 * Landing (ildiz sahifa): har kim avval maktab sahifasini ko'radi — logotip, qisqa tanishtiruv,
 * «Kirish». Tizimga kirgan bo'lsa — «Kabinetimga o'tish». Ochiq ro'yxatdan o'tish yo'q:
 * hisobni maktab ochadi. Parolni almashtirish majburiy bo'lsa — to'g'ridan-to'g'ri /parol.
 */
export default function LandingPage() {
  const role = useRole();
  const { user } = useSession();
  const router = useRouter();

  useEffect(() => {
    if (user?.mustChangePassword) router.replace("/parol");
  }, [user, router]);

  // Kirgan foydalanuvchi (yoki dev rol) — kabinetga; aks holda — kirish sahifasiga
  const target = role ? ROLE_HOME[role] : "/login";
  const loggedIn = !!user && !!role;

  return (
    <div className="flex min-h-dvh flex-col bg-background">
      <header className="border-b bg-card">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-4 py-3 sm:px-6">
          <Logo size={36} />
          <Button asChild size="sm" variant={loggedIn ? "outline" : "default"}>
            <Link href={target}>
              <LogIn /> {loggedIn ? l.toCabinet : l.login}
            </Link>
          </Button>
        </div>
      </header>

      <main className="flex-1">
        <section className="bg-primary text-primary-foreground">
          <div className="mx-auto grid max-w-6xl items-center gap-10 px-4 py-14 sm:px-6 md:grid-cols-[1.2fr_1fr] md:py-20">
            <div>
              <p className="text-sm font-semibold tracking-wide text-accent-soft uppercase">
                ToshbekovSchool
              </p>
              <h1 className="mt-3 text-3xl leading-tight font-bold sm:text-4xl md:text-5xl">
                {l.tagline}
              </h1>
              <p className="mt-4 max-w-xl text-base text-primary-foreground/80 sm:text-lg">
                {l.lead}
              </p>
              <div className="mt-8 flex flex-wrap items-center gap-3">
                <Button asChild size="lg" variant="secondary">
                  <Link href={target}>
                    <LogIn /> {loggedIn ? l.toCabinet : l.login}
                  </Link>
                </Button>
                {loggedIn && user && (
                  <span className="text-sm text-primary-foreground/80">
                    {l.loggedAs(user.fullName)}
                  </span>
                )}
              </div>
              {!loggedIn && (
                <p className="mt-4 max-w-md text-sm text-primary-foreground/70">{l.accountsNote}</p>
              )}
            </div>
            <div className="flex justify-center md:justify-end">
              <div className="rounded-2xl bg-white p-8 shadow-lg sm:p-10">
                <Logo size={140} withText={false} />
              </div>
            </div>
          </div>
        </section>

        <section className="mx-auto max-w-6xl px-4 py-12 sm:px-6 md:py-16">
          <h2 className="text-xl font-bold text-primary sm:text-2xl">{l.featuresTitle}</h2>
          <ul className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {l.features.map((f, i) => {
              const Icon = ICONS[i] ?? BookOpenCheck;
              return (
                <li key={f.title} className="rounded-xl border bg-card p-5">
                  <span className="grid size-10 place-items-center rounded-lg bg-surface-soft text-primary">
                    <Icon className="size-5" aria-hidden />
                  </span>
                  <h3 className="mt-3 font-semibold">{f.title}</h3>
                  <p className="mt-1 text-sm text-muted-foreground">{f.text}</p>
                </li>
              );
            })}
          </ul>
        </section>
      </main>

      <footer className="border-t bg-card">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-4 py-5 text-sm text-muted-foreground sm:px-6">
          <Logo size={24} />
          <span>{l.footer(new Date().getFullYear())}</span>
        </div>
      </footer>
    </div>
  );
}
