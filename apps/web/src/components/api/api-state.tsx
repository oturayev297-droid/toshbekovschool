"use client";

import { type ReactNode, useState } from "react";
import { AlertCircle, Inbox, Loader2, RotateCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useToast } from "@/components/ui/toast";
import { t } from "@/i18n";
import { ApiRequestError } from "@/lib/api";

type FieldErrors = Record<string, string>;

/** API amali: muvaffaqiyatda toast, xatoda toast + maydon xatolari */
export function useMutation() {
  const { push } = useToast();
  const [busy, setBusy] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  /** Natija: ok — muvaffaqiyat (204 bo'sh javob ham), data — javob tanasi, error — API xatosi */
  const run = async <T,>(
    fn: () => Promise<T>,
    ok: string,
  ): Promise<{ ok: boolean; data?: T; error?: ApiRequestError }> => {
    setBusy(true);
    setFieldErrors({});
    try {
      const r = await fn();
      // Bo'sh matn — muvaffaqiyat toast'i chiqmaydi (masalan testni ochishda)
      if (ok) push({ kind: "success", title: ok });
      return { ok: true, data: r };
    } catch (e) {
      const err =
        e instanceof ApiRequestError ? e : new ApiRequestError("INTERNAL", t.api.unknown, 0);
      if (err.details) setFieldErrors(err.details);
      push({ kind: "error", title: err.message });
      return { ok: false, error: err };
    } finally {
      setBusy(false);
    }
  };
  /** Shart ichida ishlatish uchun: muvaffaqiyat bo'lsa true */
  const act = async <T,>(fn: () => Promise<T>, ok: string) => (await run(fn, ok)).ok;
  return { run, act, busy, fieldErrors, setFieldErrors };
}

/** Yuklanish / xato / bo'sh holat (umumiy: Sozlamalar, O'quvchilar, Jadval, Davomat) */
export function LoadState({
  loading,
  error,
  empty,
  emptyTitle,
  emptyHint,
  onRetry,
  children,
}: {
  loading: boolean;
  error: ApiRequestError | null;
  empty: boolean;
  emptyTitle: string;
  emptyHint?: string;
  onRetry: () => void;
  children: ReactNode;
}) {
  if (loading)
    return (
      <div
        role="status"
        className="flex items-center gap-2 px-5 py-8 text-sm text-muted-foreground"
      >
        <Loader2 className="size-4 animate-spin" aria-hidden /> {t.api.loading}
      </div>
    );
  if (error)
    return (
      <div role="alert" className="flex flex-col items-start gap-3 px-5 py-6">
        <p className="flex items-center gap-2 text-sm font-semibold text-destructive">
          <AlertCircle className="size-4" aria-hidden /> {t.api.loadError}
        </p>
        <p className="text-sm text-muted-foreground">{error.message}</p>
        <Button variant="outline" size="sm" onClick={onRetry}>
          <RotateCw /> {t.api.retry}
        </Button>
      </div>
    );
  if (empty)
    return (
      <div className="flex flex-col items-center gap-2 px-5 py-10 text-center">
        <Inbox className="size-8 text-muted-foreground" aria-hidden />
        <p className="font-semibold">{emptyTitle}</p>
        {emptyHint && <p className="max-w-sm text-sm text-muted-foreground">{emptyHint}</p>}
      </div>
    );
  return <>{children}</>;
}

export function FieldError({ msg }: { msg?: string }) {
  return msg ? <p className="mt-1 text-xs text-destructive">{msg}</p> : null;
}
