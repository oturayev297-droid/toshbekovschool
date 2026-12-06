"use client";

import { type FormEvent, useEffect, useState } from "react";
import { Copy, CreditCard, Loader2, Receipt, Save } from "lucide-react";
import type { PaymentDetailsResponse } from "@toshbekov/shared";
import { FieldError, LoadState, useMutation } from "@/components/api/api-state";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Input, Label } from "@/components/ui/form";
import { Modal } from "@/components/ui/modal";
import { useToast } from "@/components/ui/toast";
import { t } from "@/i18n";
import { api, apiBlob, ApiRequestError, useApi } from "@/lib/api";

const p = t.payFlow;
export const cardGroups = (n: string) => n.replace(/(\d{4})(?=\d)/g, "$1 ");
const when = (iso: string) => iso.slice(0, 10).split("-").reverse().join(".");

/** Chek rasmi: sessiya bilan yuklab, oynada ko'rsatadi (havola sifatida tarqalmaydi) */
export function ReceiptButton({ claimId }: { claimId: string }) {
  const [open, setOpen] = useState(false);
  const [url, setUrl] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    if (!open) return;
    let alive = true;
    let made: string | null = null;
    setUrl(null);
    setError(null);
    apiBlob(`/api/payment-claims/${claimId}/receipt`)
      .then((b) => {
        made = URL.createObjectURL(b);
        if (alive) setUrl(made);
      })
      .catch((e) => alive && setError(e instanceof ApiRequestError ? e.message : t.api.unknown));
    return () => {
      alive = false;
      if (made) URL.revokeObjectURL(made);
    };
  }, [open, claimId]);
  return (
    <>
      <Button size="sm" variant="outline" onClick={() => setOpen(true)}>
        <Receipt /> {p.viewReceipt}
      </Button>
      <Modal open={open} onOpenChange={setOpen} title={p.receiptTitle}>
        {error ? (
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
        ) : url ? (
          // blob: URL — Next Image qo'llamaydi, oddiy img
          <img
            src={url}
            alt={p.receiptTitle}
            className="mx-auto max-h-[70vh] w-auto rounded-md border"
          />
        ) : (
          <p className="flex items-center gap-2 text-sm text-muted-foreground">
            <Loader2 className="size-4 animate-spin" /> {p.receiptLoading}
          </p>
        )}
      </Modal>
    </>
  );
}

function CopyRow({ label, value, mono }: { label: string; value: string; mono?: boolean }) {
  const { push } = useToast();
  return (
    <div className="flex items-center gap-3 rounded-md bg-surface-soft/50 px-3 py-2.5">
      <div className="min-w-0 flex-1">
        <p className="text-xs text-muted-foreground">{label}</p>
        <p
          className={
            mono ? "font-mono text-base font-bold break-all text-primary" : "font-semibold"
          }
        >
          {value}
        </p>
      </div>
      <Button
        variant="ghost"
        size="icon"
        aria-label={`${p.copy}: ${label}`}
        onClick={async () => {
          const ok = await navigator.clipboard
            ?.writeText(value.replace(/\s/g, mono ? "" : " "))
            .then(() => true)
            .catch(() => false);
          push(ok ? { kind: "success", title: p.copied } : { kind: "error", title: t.api.unknown });
        }}
      >
        <Copy />
      </Button>
    </div>
  );
}

/** Ota-ona: maktab rekvizitlari (nusxa olish tugmalari bilan) */
export function PaymentDetailsView() {
  const q = useApi<PaymentDetailsResponse>("/api/finance/payment-details");
  const d = q.data?.details;
  return (
    <Card>
      <CardHeader title={p.detailsTitle} description={d ? p.detailsParentHint : undefined} />
      <CardContent>
        <LoadState
          loading={q.loading}
          error={q.error}
          empty={false}
          emptyTitle=""
          onRetry={q.reload}
        >
          {!d ? (
            <p className="text-sm text-muted-foreground">{p.detailsEmpty}</p>
          ) : (
            <div className="space-y-2">
              <CopyRow label={p.cardNumber} value={cardGroups(d.cardNumber)} mono />
              <div className="grid gap-2 sm:grid-cols-2">
                <CopyRow label={p.cardHolder} value={d.cardHolder} />
                <CopyRow label={p.bank} value={d.bank} />
              </div>
              {d.accountNumber && <CopyRow label={p.accountNumber} value={d.accountNumber} mono />}
              {d.note && <p className="text-sm text-muted-foreground">{d.note}</p>}
            </div>
          )}
        </LoadState>
      </CardContent>
    </Card>
  );
}

/** Direktor/buxgalter: rekvizitlarni tahrirlash (audit yoziladi) */
export function PaymentDetailsEditor() {
  const q = useApi<PaymentDetailsResponse>("/api/finance/payment-details");
  const { run, busy, fieldErrors } = useMutation();
  const [f, setF] = useState({
    cardNumber: "",
    cardHolder: "",
    bank: "",
    accountNumber: "",
    note: "",
  });
  useEffect(() => {
    const d = q.data?.details;
    if (d)
      setF({
        cardNumber: cardGroups(d.cardNumber),
        cardHolder: d.cardHolder,
        bank: d.bank,
        accountNumber: d.accountNumber ?? "",
        note: d.note ?? "",
      });
  }, [q.data]);
  const set = (k: keyof typeof f, v: string) => setF((x) => ({ ...x, [k]: v }));
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const r = await run(
      () => api<PaymentDetailsResponse>("/api/finance/payment-details", { method: "PUT", body: f }),
      p.detailsSaved,
    );
    if (r.ok) void q.reload();
  };
  const fields: [keyof typeof f, string, string, string?][] = [
    ["cardNumber", "pd-card", p.cardNumber, "numeric"],
    ["cardHolder", "pd-holder", p.cardHolder],
    ["bank", "pd-bank", p.bank],
    ["accountNumber", "pd-account", p.accountNumber, "numeric"],
  ];
  return (
    <Card>
      <CardHeader
        title={p.detailsTitle}
        description={
          q.data?.updatedAt
            ? `${p.detailsHint} ${p.updated(when(q.data.updatedAt))}`
            : p.detailsHint
        }
      />
      <CardContent>
        <LoadState
          loading={q.loading}
          error={q.error}
          empty={false}
          emptyTitle=""
          onRetry={q.reload}
        >
          {q.data && !q.data.details && (
            <p className="mb-3 flex items-center gap-2 text-sm text-warning">
              <CreditCard className="size-4" aria-hidden /> {p.detailsEmptyStaff}
            </p>
          )}
          <form onSubmit={submit} className="grid gap-4 sm:grid-cols-2" noValidate>
            {fields.map(([k, id, label, mode]) => (
              <div key={k}>
                <Label htmlFor={id} className="block">
                  {label}
                </Label>
                <Input
                  id={id}
                  className="mt-1"
                  inputMode={mode as "numeric" | undefined}
                  value={f[k]}
                  onChange={(e) => set(k, e.target.value)}
                  autoComplete="off"
                />
                <FieldError msg={fieldErrors[k]} />
              </div>
            ))}
            <div className="sm:col-span-2">
              <Label htmlFor="pd-note" className="block">
                {p.note}
              </Label>
              <Input
                id="pd-note"
                className="mt-1"
                placeholder={p.notePh}
                maxLength={300}
                value={f.note}
                onChange={(e) => set("note", e.target.value)}
              />
              <FieldError msg={fieldErrors.note} />
            </div>
            <div className="sm:col-span-2">
              <Button type="submit" disabled={busy}>
                {busy ? <Loader2 className="animate-spin" /> : <Save />} {p.saveDetails}
              </Button>
            </div>
          </form>
        </LoadState>
      </CardContent>
    </Card>
  );
}
