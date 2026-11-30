"use client";

import { type FormEvent, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { KeyRound, Loader2 } from "lucide-react";
import { Logo } from "@/components/brand/logo";
import { Button } from "@/components/ui/button";
import { Input, Label } from "@/components/ui/form";
import { useToast } from "@/components/ui/toast";
import { ROLE_HOME, type CabinetRole } from "@/config/nav";
import { t } from "@/i18n";
import { api, ApiRequestError } from "@/lib/api";
import { loadSession, useSession } from "@/lib/role";

const a = t.auth;

/** Parolni almashtirish: bir martalik paroldan keyin majburiy, keyin ham ixtiyoriy */
export function ChangePassword() {
  const router = useRouter();
  const session = useSession();
  const { push } = useToast();
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [repeat, setRepeat] = useState("");
  const [busy, setBusy] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});

  useEffect(() => {
    if (session.loaded && !session.user) router.replace("/login");
  }, [session, router]);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (next !== repeat) {
      setErrors({ repeat: a.mismatch });
      return;
    }
    setBusy(true);
    setErrors({});
    try {
      await api("/api/auth/change-password", {
        method: "POST",
        body: { currentPassword: current, newPassword: next },
      });
      push({ kind: "success", title: a.changed });
      await loadSession(true);
      const role = session.user?.role as CabinetRole | undefined;
      router.replace((role && ROLE_HOME[role]) ?? "/");
    } catch (err) {
      const e2 = err instanceof ApiRequestError ? err : null;
      setErrors(e2?.details ?? {});
      push({ kind: "error", title: e2?.message ?? t.api.unknown });
      setBusy(false);
    }
  };

  const forced = !!session.user?.mustChangePassword;
  return (
    <main className="grid min-h-dvh place-items-center bg-surface-soft/30 px-4 py-10">
      <div className="w-full max-w-[420px] rounded-2xl border bg-card px-6 py-8 shadow-sm sm:px-10 sm:py-10">
        <div className="flex justify-center">
          <Logo size={40} />
        </div>
        <span className="mx-auto mt-6 grid size-12 place-items-center rounded-full bg-accent-soft text-accent">
          <KeyRound className="size-5" aria-hidden />
        </span>
        <h1 className="mt-4 text-center text-xl font-semibold">
          {forced ? a.changeTitle : a.changeVoluntary}
        </h1>
        {forced && (
          <p className="mt-1.5 text-center text-sm text-muted-foreground">{a.changeHint}</p>
        )}
        <form onSubmit={submit} className="mt-6 space-y-4" noValidate>
          {(
            [
              ["cur", a.current, current, setCurrent, "currentPassword", "current-password"],
              ["new", a.newPassword, next, setNext, "newPassword", "new-password"],
              ["rep", a.repeat, repeat, setRepeat, "repeat", "new-password"],
            ] as const
          ).map(([id, label, value, set, key, ac]) => (
            <div key={id}>
              <Label htmlFor={`pw-${id}`} className="block">
                {label}
              </Label>
              <Input
                id={`pw-${id}`}
                type="password"
                autoComplete={ac}
                className="mt-1.5 h-11"
                value={value}
                onChange={(e) => set(e.target.value)}
              />
              {key === "newPassword" && !errors[key] && (
                <p className="mt-1 text-xs text-muted-foreground">{a.newHint}</p>
              )}
              {errors[key] && <p className="mt-1 text-xs text-destructive">{errors[key]}</p>}
            </div>
          ))}
          <Button type="submit" className="h-11 w-full rounded-full" disabled={busy}>
            {busy && <Loader2 className="animate-spin" />} {a.changeSubmit}
          </Button>
        </form>
      </div>
    </main>
  );
}
