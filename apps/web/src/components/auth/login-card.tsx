"use client";

import { type FormEvent, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { AlertCircle, Eye, EyeOff, Info, Loader2 } from "lucide-react";
import type { AuthUser } from "@toshbekov/shared";
import { Logo } from "@/components/brand/logo";
import { Button } from "@/components/ui/button";
import { Input, Label } from "@/components/ui/form";
import { ROLE_HOME, type CabinetRole } from "@/config/nav";
import { t } from "@/i18n";
import { api, ApiRequestError } from "@/lib/api";
import { DEV_ROLE_SWITCH, loadSession, useSession } from "@/lib/role";

const a = t.auth;
const API = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:4000";

/** Google "G" belgisi (Google brend qoidalariga ko'ra "Google bilan kirish" tugmasida) */
function GoogleMark() {
  return (
    <svg viewBox="0 0 48 48" className="size-5" aria-hidden>
      <path
        fill="#FFC107"
        d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z"
      />
      <path
        fill="#FF3D00"
        d="m6.3 14.7 6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z"
      />
      <path
        fill="#4CAF50"
        d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-7.9l-6.5 5C9.5 39.6 16.2 44 24 44z"
      />
      <path
        fill="#1976D2"
        d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z"
      />
    </svg>
  );
}

const homeOf = (u: AuthUser) =>
  u.mustChangePassword ? "/parol" : (ROLE_HOME[u.role as CabinetRole] ?? "/");

/**
 * Kirish sahifasi (Google uslubida): toza karta, logo, "Google bilan davom etish";
 * zaxira — telefon/login va parol. Ochiq ro'yxatdan o'tish yo'q.
 */
export function LoginCard() {
  const router = useRouter();
  const params = useSearchParams();
  const session = useSession();
  const [login, setLogin] = useState("");
  const [password, setPassword] = useState("");
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});

  // Google'dan xato bilan qaytgan bo'lsa
  useEffect(() => {
    const code = params.get("error") as keyof typeof a.errors | null;
    if (code && a.errors[code]) setError(a.errors[code]);
  }, [params]);
  // Allaqachon kirgan bo'lsa — o'z kabinetiga
  useEffect(() => {
    if (session.user) router.replace(homeOf(session.user));
  }, [session.user, router]);

  const googleOn = !!session.config?.google;

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    setFieldErrors({});
    try {
      const r = await api<{ user: AuthUser }>("/api/auth/login", {
        method: "POST",
        body: { login, password },
      });
      await loadSession(true);
      router.replace(homeOf(r.user));
    } catch (err) {
      const e2 = err instanceof ApiRequestError ? err : null;
      setError(e2?.message ?? t.api.unknown);
      if (e2?.details) setFieldErrors(e2.details);
      setBusy(false);
    }
  };

  return (
    <main className="grid min-h-dvh place-items-center bg-surface-soft/30 px-4 py-10">
      <div className="w-full max-w-[420px]">
        <div className="rounded-2xl border bg-card px-6 py-8 shadow-sm sm:px-10 sm:py-10">
          <div className="flex justify-center">
            <Logo size={44} />
          </div>
          <h1 className="mt-6 text-center text-2xl font-semibold text-foreground">{a.title}</h1>
          <p className="mt-1.5 text-center text-sm text-muted-foreground">{a.subtitle}</p>

          {error && (
            <p
              role="alert"
              className="mt-6 flex items-start gap-2 rounded-lg border border-destructive/30 bg-destructive-soft/40 px-3 py-2.5 text-sm text-destructive"
            >
              <AlertCircle className="mt-0.5 size-4 shrink-0" aria-hidden /> {error}
            </p>
          )}

          <Button
            type="button"
            variant="outline"
            className="mt-6 h-11 w-full gap-3 rounded-full text-sm font-semibold"
            disabled={!googleOn}
            aria-describedby={googleOn ? undefined : "google-off"}
            onClick={() => {
              window.location.href = `${API}/api/auth/google/start`;
            }}
          >
            <GoogleMark /> {a.google}
          </Button>
          {!googleOn && session.loaded && (
            <p
              id="google-off"
              className="mt-2 flex items-start gap-1.5 text-xs text-muted-foreground"
            >
              <Info className="mt-0.5 size-3.5 shrink-0" aria-hidden /> {a.googleOff}
            </p>
          )}

          <div className="my-6 flex items-center gap-3 text-xs text-muted-foreground">
            <span className="h-px flex-1 bg-border" /> {a.or}{" "}
            <span className="h-px flex-1 bg-border" />
          </div>

          <form onSubmit={submit} className="space-y-4" noValidate>
            <div>
              <Label htmlFor="login" className="block">
                {a.login}
              </Label>
              <Input
                id="login"
                className="mt-1.5 h-11"
                autoComplete="username"
                inputMode="text"
                placeholder={a.loginPh}
                value={login}
                onChange={(e) => setLogin(e.target.value)}
              />
              {fieldErrors.login && (
                <p className="mt-1 text-xs text-destructive">{fieldErrors.login}</p>
              )}
            </div>
            <div>
              <Label htmlFor="password" className="block">
                {a.password}
              </Label>
              <div className="relative mt-1.5">
                <Input
                  id="password"
                  type={show ? "text" : "password"}
                  className="h-11 pr-11"
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                />
                <button
                  type="button"
                  onClick={() => setShow((v) => !v)}
                  aria-label={show ? a.hide : a.show}
                  className="absolute top-1/2 right-1.5 grid size-8 -translate-y-1/2 place-items-center rounded-md text-muted-foreground hover:bg-secondary"
                >
                  {show ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
                </button>
              </div>
              {fieldErrors.password && (
                <p className="mt-1 text-xs text-destructive">{fieldErrors.password}</p>
              )}
            </div>
            <Button type="submit" className="h-11 w-full rounded-full" disabled={busy}>
              {busy && <Loader2 className="animate-spin" />} {a.submit}
            </Button>
          </form>
          <p className="mt-6 text-center text-xs text-muted-foreground">{a.forgot}</p>
        </div>
        <p className="mt-4 text-center text-xs text-muted-foreground">{a.noSignup}</p>
        {DEV_ROLE_SWITCH && (
          <p className="mt-3 text-center text-xs text-muted-foreground">
            {a.devHint}{" "}
            <Link href="/direktor" className="font-semibold text-accent hover:underline">
              {a.devContinue}
            </Link>
          </p>
        )}
      </div>
    </main>
  );
}
