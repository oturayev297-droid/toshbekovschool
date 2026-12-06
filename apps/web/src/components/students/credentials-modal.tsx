"use client";

import { Copy, KeyRound } from "lucide-react";
import type { TempCredentials } from "@toshbekov/shared";
import { Button } from "@/components/ui/button";
import { Modal } from "@/components/ui/modal";
import { useToast } from "@/components/ui/toast";
import { t } from "@/i18n";

const ac = t.accounts;

/**
 * Bir martalik login/parol — faqat shu oynada bir marta ko'rsatiladi (bazada faqat xeshi).
 * Foydalanuvchi birinchi kirishda parolni almashtiradi.
 */
export function CredentialsModal({
  value,
  name,
  onClose,
  notes,
}: {
  value: TempCredentials | null;
  name: string;
  onClose: () => void;
  /** Qo'shimcha izohlar (masalan bog'langan farzandlar) */
  notes?: string[];
}) {
  const { push } = useToast();
  const copy = async (text: string) => {
    await navigator.clipboard?.writeText(text).catch(() => undefined);
    push({ kind: "success", title: ac.copied });
  };
  return (
    <Modal
      open={!!value}
      onOpenChange={(o) => !o && onClose()}
      title={`${ac.credTitle} — ${name}`}
      description={ac.credHint}
    >
      {value && (
        <dl className="space-y-3">
          {(
            [
              [ac.credLogin, value.login],
              [ac.credPassword, value.password],
            ] as const
          ).map(([label, v]) => (
            <div
              key={label}
              className="flex items-center gap-3 rounded-md bg-surface-soft/50 px-3 py-2.5"
            >
              <KeyRound className="size-4 shrink-0 text-accent" aria-hidden />
              <div className="min-w-0 flex-1">
                <dt className="text-xs text-muted-foreground">{label}</dt>
                <dd className="font-mono text-lg font-bold break-all text-primary">{v}</dd>
              </div>
              <Button
                variant="ghost"
                size="icon"
                aria-label={`${ac.copy}: ${label}`}
                onClick={() => copy(v)}
              >
                <Copy />
              </Button>
            </div>
          ))}
        </dl>
      )}
      {value && notes?.length ? (
        <div className="mt-3 space-y-1.5">
          {notes.map((n) => (
            <p key={n} className="text-sm text-muted-foreground">
              {n}
            </p>
          ))}
        </div>
      ) : null}
    </Modal>
  );
}
