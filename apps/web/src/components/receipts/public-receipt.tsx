"use client";

import { useEffect, useState } from "react";
import { CheckCircle2, SearchX, XCircle } from "lucide-react";
import { type PublicReceipt, RECEIPT_TOKEN_RE } from "@toshbekov/shared";
import { Logo } from "@/components/brand/logo";
import { Card } from "@/components/ui/card";
import { API_BASE } from "@/config/api";
import { t } from "@/i18n";
import { formatSom } from "@/lib/format";
import { cn } from "@/lib/utils";

const v = t.receipts.verify;
type State =
  | { kind: "loading" }
  | { kind: "ok"; data: PublicReceipt }
  | { kind: "notFound" }
  | { kind: "tooMany" }
  | { kind: "error" };

/**
 * Ommaviy QR tekshiruvi: faqat raqam, sana, summa, maktab va holat (shaxsiy ma'lumot yo'q).
 * Sessiya/cookie yuborilmaydi (credentials: "omit").
 */
export function PublicReceiptCheck({ token }: { token: string }) {
  const [s, setS] = useState<State>({ kind: "loading" });
  useEffect(() => {
    if (!RECEIPT_TOKEN_RE.test(token)) return setS({ kind: "notFound" });
    let alive = true;
    fetch(`${API_BASE}/api/public/receipts/${encodeURIComponent(token)}`, {
      credentials: "omit",
      cache: "no-store",
    })
      .then(async (res) => {
        if (!alive) return;
        if (res.ok) setS({ kind: "ok", data: (await res.json()) as PublicReceipt });
        else if (res.status === 404) setS({ kind: "notFound" });
        else if (res.status === 429) setS({ kind: "tooMany" });
        else setS({ kind: "error" });
      })
      .catch(() => alive && setS({ kind: "error" }));
    return () => {
      alive = false;
    };
  }, [token]);

  const valid = s.kind === "ok" && s.data.status === "haqiqiy";
  const Icon = s.kind === "ok" ? (valid ? CheckCircle2 : XCircle) : SearchX;

  return (
    <main className="grid min-h-dvh place-items-center bg-surface-soft/40 px-4 py-10">
      <Card className="w-full max-w-sm p-6 text-center">
        <div className="flex justify-center">
          <Logo size={40} />
        </div>
        <h1 className="mt-4 text-base font-semibold text-muted-foreground">{v.title}</h1>
        {s.kind === "loading" ? (
          <p className="mt-6 text-sm text-muted-foreground" aria-live="polite">
            {t.api.loading}
          </p>
        ) : (
          <>
            <Icon
              aria-hidden
              className={cn(
                "mx-auto mt-5 size-14",
                s.kind === "ok"
                  ? valid
                    ? "text-success"
                    : "text-destructive"
                  : "text-muted-foreground",
              )}
            />
            <p
              role="status"
              className={cn(
                "mt-3 text-lg font-bold",
                s.kind === "ok" && (valid ? "text-success" : "text-destructive"),
              )}
            >
              {s.kind === "ok"
                ? valid
                  ? v.valid
                  : v.cancelled
                : s.kind === "notFound"
                  ? v.notFound
                  : s.kind === "tooMany"
                    ? v.tooMany
                    : t.api.unknown}
            </p>
            <p className="mt-1 text-sm text-muted-foreground">
              {s.kind === "ok"
                ? valid
                  ? v.validHint
                  : v.cancelledHint
                : s.kind === "notFound"
                  ? v.notFoundHint
                  : ""}
            </p>
            {s.kind === "ok" && (
              <dl className="mt-5 divide-y rounded-md border text-left text-sm">
                {(
                  [
                    [t.receipts.number, s.data.number],
                    [t.receipts.date, s.data.date.split("-").reverse().join(".")],
                    [t.receipts.amount, formatSom(s.data.amount)],
                    [v.school, s.data.schoolName],
                  ] as const
                ).map(([k, val]) => (
                  <div key={k} className="flex justify-between gap-3 px-3 py-2">
                    <dt className="text-muted-foreground">{k}</dt>
                    <dd className="font-semibold tabular-nums">{val}</dd>
                  </div>
                ))}
              </dl>
            )}
          </>
        )}
        <p className="mt-6 text-xs text-muted-foreground">{v.privacy}</p>
        <p className="mt-1 text-xs text-muted-foreground">{t.receipts.notFiscal}</p>
      </Card>
    </main>
  );
}
