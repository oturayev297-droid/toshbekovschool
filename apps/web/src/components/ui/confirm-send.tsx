"use client";

import type { ReactNode } from "react";
import { AlertTriangle, Loader2, Send } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Modal } from "@/components/ui/modal";
import { t } from "@/i18n";

const c = t.confirmSend;

/**
 * Ommaviy Telegram yuborishdan oldingi tasdiq: kimga va nechta kishiga ketishi, "qaytarib bo'lmaydi"
 * ogohlantirishi, bekor qilish. Oluvchi 0 bo'lsa — yuborish tugmasi o'chiq (sababi yoziladi).
 */
export function ConfirmSend({
  open,
  onOpenChange,
  title,
  summary,
  recipients,
  notLinked,
  loading,
  error,
  busy,
  confirmLabel,
  onConfirm,
  allowNone = false,
  noneText,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  /** Nima yuboriladi (masalan "30.11 — 06.12 haftalik menyu") */
  summary: ReactNode;
  /** Telegramga ulangan va xabar oladiganlar (masalan "12 ta ota-ona") */
  recipients: { count: number; label: string } | null;
  /** Ulanmagani uchun xabar olmaydiganlar soni */
  notLinked?: number;
  loading: boolean;
  error?: string | null;
  busy: boolean;
  confirmLabel: string;
  onConfirm: () => void;
  /** Oluvchi 0 bo'lsa ham davom etish mumkin (masalan hisobot baribir tuziladi) */
  allowNone?: boolean;
  noneText?: string;
}) {
  const none = !!recipients && recipients.count === 0;
  return (
    <Modal open={open} onOpenChange={(v) => !busy && onOpenChange(v)} title={title}>
      <div className="space-y-4 text-sm">
        <p>{summary}</p>
        {loading ? (
          <p className="flex items-center gap-2 text-muted-foreground">
            <Loader2 className="size-4 animate-spin" /> {c.counting}
          </p>
        ) : error ? (
          <p role="alert" className="text-destructive">
            {error}
          </p>
        ) : recipients ? (
          <dl className="grid grid-cols-[1fr_auto] gap-x-4 gap-y-1.5 rounded-md bg-secondary px-4 py-3">
            <dt>{c.willGet}</dt>
            <dd className="text-right font-semibold tabular-nums">
              {recipients.count} {recipients.label}
            </dd>
            {notLinked !== undefined && notLinked > 0 && (
              <>
                <dt className="text-muted-foreground">{c.notLinked}</dt>
                <dd className="text-right tabular-nums text-muted-foreground">{notLinked}</dd>
              </>
            )}
          </dl>
        ) : null}
        {none ? (
          <p className="text-muted-foreground">{noneText ?? c.nobody}</p>
        ) : (
          <p className="flex items-start gap-2 rounded-md border border-warning/40 bg-warning-soft px-3 py-2 text-warning">
            <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden />
            <span>{c.irreversible}</span>
          </p>
        )}
        <div className="flex flex-wrap justify-end gap-2 pt-1">
          <Button variant="outline" disabled={busy} onClick={() => onOpenChange(false)}>
            {c.cancel}
          </Button>
          <Button
            disabled={busy || loading || !!error || !recipients || (none && !allowNone)}
            onClick={onConfirm}
          >
            {busy ? <Loader2 className="animate-spin" /> : <Send />} {confirmLabel}
          </Button>
        </div>
      </div>
    </Modal>
  );
}
