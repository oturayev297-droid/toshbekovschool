"use client";

import { useState } from "react";
import { Check, Loader2, X } from "lucide-react";
import type { ClaimStatus, PaymentClaimItem } from "@toshbekov/shared";
import { FieldError, LoadState, useMutation } from "@/components/api/api-state";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Label } from "@/components/ui/form";
import { Modal } from "@/components/ui/modal";
import { t } from "@/i18n";
import { api, useApi } from "@/lib/api";
import { formatSom } from "@/lib/format";
import { ReceiptButton } from "./payment-details";

const p = t.payFlow;
const monthLabel = (m: string) => `${m.slice(5, 7)}.${m.slice(0, 4)}`;
const dateLabel = (iso: string) => iso.slice(0, 10).split("-").reverse().join(".");
export const claimVariant = {
  kutilmoqda: "warning",
  tasdiqlandi: "success",
  rad_etildi: "danger",
  bekor_qilindi: "default",
} as const;

/** Direktor/buxgalter: ota-onalar yuborgan to'lovlarni tasdiqlash yoki sababi bilan rad etish */
export function ClaimsReview({ onChanged }: { onChanged?: () => void }) {
  const [status, setStatus] = useState<ClaimStatus>("kutilmoqda");
  const q = useApi<{ items: PaymentClaimItem[] }>(`/api/payment-claims?status=${status}`);
  const { run, busy, fieldErrors, setFieldErrors } = useMutation();
  const [approving, setApproving] = useState<PaymentClaimItem | null>(null);
  const [rejecting, setRejecting] = useState<PaymentClaimItem | null>(null);
  const [reason, setReason] = useState("");

  const done = () => {
    void q.reload();
    onChanged?.();
  };
  const approve = async () => {
    if (!approving) return;
    const r = await run(
      () => api(`/api/payment-claims/${approving.id}/approve`, { method: "POST", body: {} }),
      p.approved,
    );
    setApproving(null);
    if (r.ok || r.error?.code === "CONFLICT") done();
  };
  const reject = async () => {
    if (!rejecting) return;
    const r = await run(
      () => api(`/api/payment-claims/${rejecting.id}/reject`, { method: "POST", body: { reason } }),
      p.rejected,
    );
    if (r.ok || r.error?.code === "CONFLICT") {
      setRejecting(null);
      done();
    }
  };
  const items = q.data?.items ?? [];

  return (
    <Card>
      <CardHeader title={p.reviewTitle} description={p.reviewHint} />
      <div className="px-5 pb-3">
        <div
          role="radiogroup"
          aria-label={p.reviewTitle}
          className="inline-flex flex-wrap gap-1 rounded-md bg-muted p-1"
        >
          {(["kutilmoqda", "tasdiqlandi", "rad_etildi", "bekor_qilindi"] as const).map((v) => (
            <button
              key={v}
              type="button"
              role="radio"
              aria-checked={status === v}
              onClick={() => setStatus(v)}
              className={
                status === v
                  ? "rounded bg-card px-3 py-1.5 text-sm font-semibold shadow-sm"
                  : "rounded px-3 py-1.5 text-sm text-muted-foreground hover:text-foreground"
              }
            >
              {p.filter[v]}
            </button>
          ))}
        </div>
      </div>
      <CardContent className="px-0 pb-2">
        <LoadState
          loading={q.loading && !q.data}
          error={q.error}
          empty={items.length === 0}
          emptyTitle={status === "kutilmoqda" ? p.noPending : p.noDone}
          onRetry={q.reload}
        >
          <ul className="divide-y">
            {items.map((c) => (
              <li key={c.id} className="flex flex-wrap items-start gap-3 px-5 py-3.5">
                <div className="min-w-0 flex-1 basis-64 space-y-0.5">
                  <p className="font-semibold">
                    {c.studentName}
                    {c.className && (
                      <span className="font-normal text-muted-foreground"> · {c.className}</span>
                    )}
                  </p>
                  <p className="text-sm">
                    <span className="font-bold tabular-nums">{formatSom(c.amount)}</span>
                    <span className="text-muted-foreground"> · {monthLabel(c.month)}</span>
                  </p>
                  <p className="text-xs text-muted-foreground">
                    {p.from(c.parentName)} · {p.paidOn(dateLabel(c.paidOn))}
                  </p>
                  {c.note && <p className="text-xs text-muted-foreground">«{c.note}»</p>}
                  {c.rejectReason && (
                    <p className="text-xs text-destructive">{p.rejectedBecause(c.rejectReason)}</p>
                  )}
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  {c.status !== "kutilmoqda" && (
                    <Badge variant={claimVariant[c.status]}>{p.status[c.status]}</Badge>
                  )}
                  {c.hasReceipt && <ReceiptButton claimId={c.id} />}
                  {c.status === "kutilmoqda" && (
                    <>
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={busy}
                        aria-label={`${p.reject}: ${c.studentName}`}
                        onClick={() => {
                          setReason("");
                          setFieldErrors({});
                          setRejecting(c);
                        }}
                      >
                        <X className="text-destructive" /> {p.reject}
                      </Button>
                      <Button
                        size="sm"
                        disabled={busy}
                        aria-label={`${p.approve}: ${c.studentName}`}
                        onClick={() => setApproving(c)}
                      >
                        <Check /> {p.approve}
                      </Button>
                    </>
                  )}
                </div>
              </li>
            ))}
          </ul>
        </LoadState>
      </CardContent>

      <Modal
        open={!!approving}
        onOpenChange={(o) => !o && !busy && setApproving(null)}
        title={p.approveTitle}
        description={
          approving
            ? p.approveText(
                approving.studentName,
                monthLabel(approving.month),
                formatSom(approving.amount),
              )
            : undefined
        }
      >
        <div className="flex justify-end gap-2">
          <Button variant="outline" disabled={busy} onClick={() => setApproving(null)}>
            {p.cancel}
          </Button>
          <Button disabled={busy} onClick={() => void approve()}>
            {busy ? <Loader2 className="animate-spin" /> : <Check />} {p.approveConfirm}
          </Button>
        </div>
      </Modal>

      <Modal
        open={!!rejecting}
        onOpenChange={(o) => !o && !busy && setRejecting(null)}
        title={p.rejectTitle}
        description={
          rejecting
            ? `${rejecting.studentName} · ${monthLabel(rejecting.month)} · ${formatSom(rejecting.amount)}`
            : undefined
        }
      >
        <div className="space-y-3">
          <div>
            <Label htmlFor="cl-reason" className="block">
              {p.rejectReason}
            </Label>
            <textarea
              id="cl-reason"
              rows={3}
              maxLength={300}
              value={reason}
              placeholder={p.rejectReasonPh}
              onChange={(e) => setReason(e.target.value)}
              className="mt-1 w-full rounded-md border bg-background px-3 py-2 text-sm shadow-xs outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"
            />
            <FieldError msg={fieldErrors.reason} />
          </div>
          <div className="flex justify-end gap-2">
            <Button variant="outline" disabled={busy} onClick={() => setRejecting(null)}>
              {p.cancel}
            </Button>
            <Button variant="destructive" disabled={busy} onClick={() => void reject()}>
              {busy ? <Loader2 className="animate-spin" /> : <X />} {p.rejectConfirm}
            </Button>
          </div>
        </div>
      </Modal>
    </Card>
  );
}
