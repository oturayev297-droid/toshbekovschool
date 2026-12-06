"use client";

import { type ChangeEvent, type FormEvent, useEffect, useMemo, useState } from "react";
import { Loader2, Send, Upload, Wallet, X } from "lucide-react";
import {
  type PaymentClaimItem,
  RECEIPT_MAX_BYTES,
  RECEIPT_TYPES,
  type ReceiptType,
  shiftMonth,
  type StudentFinance,
} from "@toshbekov/shared";
import { FieldError, LoadState, useMutation } from "@/components/api/api-state";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Input, Label, Select } from "@/components/ui/form";
import { Modal } from "@/components/ui/modal";
import { t } from "@/i18n";
import { api, useApi } from "@/lib/api";
import { formatSom } from "@/lib/format";
import { claimVariant } from "./claims-review";
import { PaymentDetailsView, ReceiptButton } from "./payment-details";

const p = t.payFlow;
const monthLabel = (m: string) => `${m.slice(5, 7)}.${m.slice(0, 4)}`;
const dateLabel = (iso: string) => iso.slice(0, 10).split("-").reverse().join(".");
const tashkentToday = () => new Date(Date.now() + 5 * 3600 * 1000).toISOString().slice(0, 10);
const MAX_SIDE = 2000;

type Prepared = { mime: ReceiptType; data: string; name: string; size: number };

const toBase64 = (blob: Blob) =>
  new Promise<string>((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result).split(",")[1] ?? "");
    r.onerror = () => reject(r.error);
    r.readAsDataURL(blob);
  });

/**
 * Chek rasmini tayyorlash: faqat JPG/PNG/WEBP; 2 MB dan katta yoki juda katta o'lchamli bo'lsa —
 * brauzerning o'zida JPEG ga kichraytiriladi (server baribir haqiqiy turini va hajmini tekshiradi).
 */
async function prepareReceipt(file: File): Promise<Prepared> {
  if (!(RECEIPT_TYPES as readonly string[]).includes(file.type)) throw new Error(p.receiptBadType);
  const bitmap = await createImageBitmap(file).catch(() => null);
  if (!bitmap) throw new Error(p.receiptBadType);
  const big = Math.max(bitmap.width, bitmap.height) > MAX_SIDE;
  if (file.size <= RECEIPT_MAX_BYTES && !big) {
    bitmap.close();
    return {
      mime: file.type as ReceiptType,
      data: await toBase64(file),
      name: file.name,
      size: file.size,
    };
  }
  const scale = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  canvas.getContext("2d")?.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  for (const quality of [0.85, 0.7, 0.55]) {
    const blob = await new Promise<Blob | null>((res) => canvas.toBlob(res, "image/jpeg", quality));
    if (blob && blob.size <= RECEIPT_MAX_BYTES)
      return { mime: "image/jpeg", data: await toBase64(blob), name: file.name, size: blob.size };
  }
  throw new Error(p.receiptTooBig);
}

/** Ota-ona → To'lov: rekvizitlar, «To'lov qildim» va yuborilgan xabarlar holati */
export function ParentPaymentFlow({
  studentId,
  fullName,
}: {
  studentId: string;
  fullName: string;
}) {
  const fin = useApi<StudentFinance>(`/api/students/${studentId}/finance`);
  const claims = useApi<{ items: PaymentClaimItem[] }>(
    `/api/payment-claims?studentId=${studentId}`,
  );
  const [open, setOpen] = useState(false);

  return (
    <div className="space-y-4">
      <PaymentDetailsView />
      <Button onClick={() => setOpen(true)} disabled={!fin.data}>
        <Wallet /> {p.iPaid}
      </Button>
      <Card>
        <CardHeader title={p.myClaims} />
        <CardContent>
          <LoadState
            loading={claims.loading && !claims.data}
            error={claims.error}
            empty={claims.data?.items.length === 0}
            emptyTitle={p.noClaims}
            onRetry={claims.reload}
          >
            <ul className="divide-y">
              {claims.data?.items.map((c) => (
                <li key={c.id} className="flex flex-wrap items-center gap-3 py-2.5">
                  <div className="min-w-0 flex-1 basis-48">
                    <p className="text-sm">
                      <span className="font-semibold tabular-nums">{formatSom(c.amount)}</span>
                      <span className="text-muted-foreground"> · {monthLabel(c.month)}</span>
                    </p>
                    <p className="text-xs text-muted-foreground">{p.paidOn(dateLabel(c.paidOn))}</p>
                    {c.rejectReason && (
                      <p className="text-xs text-destructive">
                        {p.rejectedBecause(c.rejectReason)}
                      </p>
                    )}
                  </div>
                  <Badge variant={claimVariant[c.status]}>{p.status[c.status]}</Badge>
                  {c.hasReceipt && <ReceiptButton claimId={c.id} />}
                </li>
              ))}
            </ul>
          </LoadState>
        </CardContent>
      </Card>
      {fin.data && (
        <ClaimModal
          open={open}
          onOpenChange={setOpen}
          studentId={studentId}
          fullName={fullName}
          finance={fin.data}
          onSent={() => {
            setOpen(false);
            void claims.reload();
          }}
        />
      )}
    </div>
  );
}

function ClaimModal({
  open,
  onOpenChange,
  studentId,
  fullName,
  finance,
  onSent,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  studentId: string;
  fullName: string;
  finance: StudentFinance;
  onSent: () => void;
}) {
  const { run, busy, fieldErrors, setFieldErrors } = useMutation();
  const today = tashkentToday();
  // Oylar: qoldig'i bor oylar + joriy va keyingi oy (oldindan to'lash uchun)
  const options = useMemo(() => {
    const cur = today.slice(0, 7);
    const rest = new Map(finance.months.map((m) => [m.month, Math.max(0, m.planned - m.paid)]));
    const list = [
      ...new Set([
        ...finance.months.filter((m) => m.planned > m.paid).map((m) => m.month),
        cur,
        shiftMonth(cur, 1),
      ]),
    ]
      .filter((m) => m >= shiftMonth(cur, -12))
      .sort();
    return list.map((m) => ({ month: m, rest: rest.get(m) ?? finance.monthlyFee }));
  }, [finance, today]);
  const [month, setMonth] = useState("");
  const [amount, setAmount] = useState("");
  const [paidOn, setPaidOn] = useState(today);
  const [note, setNote] = useState("");
  const [receipt, setReceipt] = useState<Prepared | null>(null);
  const [fileError, setFileError] = useState<string | null>(null);
  const [preparing, setPreparing] = useState(false);

  useEffect(() => {
    if (!open) return;
    const first = options.find((o) => o.rest > 0) ?? options[0];
    setMonth(first?.month ?? "");
    setAmount(first?.rest ? String(first.rest) : "");
    setPaidOn(today);
    setNote("");
    setReceipt(null);
    setFileError(null);
    setFieldErrors({});
  }, [open, options, today, setFieldErrors]);

  const pickMonth = (m: string) => {
    setMonth(m);
    const o = options.find((x) => x.month === m);
    if (o?.rest) setAmount(String(o.rest));
  };
  const pickFile = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setFileError(null);
    setPreparing(true);
    try {
      setReceipt(await prepareReceipt(file));
    } catch (err) {
      setReceipt(null);
      setFileError(err instanceof Error ? err.message : p.receiptBadType);
    } finally {
      setPreparing(false);
    }
  };
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const n = Number(amount.replace(/\s/g, ""));
    const r = await run(
      () =>
        api<PaymentClaimItem>("/api/payment-claims", {
          method: "POST",
          body: {
            studentId,
            month,
            amount: Number.isFinite(n) && amount.trim() !== "" ? n : undefined,
            paidOn,
            note,
            ...(receipt ? { receipt: { mime: receipt.mime, data: receipt.data } } : {}),
          },
        }),
      p.claimSent,
    );
    if (r.ok) onSent();
  };

  return (
    <Modal
      open={open}
      onOpenChange={(o) => !busy && onOpenChange(o)}
      title={p.claimTitle}
      description={p.claimHint}
    >
      <form onSubmit={submit} className="space-y-4" noValidate>
        <p className="text-sm">
          <span className="text-muted-foreground">{p.claimChild}: </span>
          <span className="font-semibold">{fullName}</span>
        </p>
        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <Label htmlFor="cl-month" className="block">
              {p.claimMonth}
            </Label>
            <Select
              id="cl-month"
              className="mt-1"
              value={month}
              onChange={(e) => pickMonth(e.target.value)}
            >
              {options.map((o) => (
                <option key={o.month} value={o.month}>
                  {monthLabel(o.month)}
                  {o.rest > 0 ? ` — ${formatSom(o.rest)}` : ""}
                </option>
              ))}
            </Select>
            <FieldError msg={fieldErrors.month} />
          </div>
          <div>
            <Label htmlFor="cl-amount" className="block">
              {p.claimAmount}
            </Label>
            <Input
              id="cl-amount"
              className="mt-1"
              inputMode="numeric"
              value={amount}
              onChange={(e) => setAmount(e.target.value.replace(/[^\d\s]/g, ""))}
            />
            <FieldError msg={fieldErrors.amount} />
          </div>
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <Label htmlFor="cl-date" className="block">
              {p.claimDate}
            </Label>
            <Input
              id="cl-date"
              type="date"
              className="mt-1"
              max={today}
              value={paidOn}
              onChange={(e) => setPaidOn(e.target.value)}
            />
            <FieldError msg={fieldErrors.paidOn} />
          </div>
          <div>
            <Label htmlFor="cl-note" className="block">
              {p.claimNote}
            </Label>
            <Input
              id="cl-note"
              className="mt-1"
              maxLength={200}
              placeholder={p.claimNotePh}
              value={note}
              onChange={(e) => setNote(e.target.value)}
            />
            <FieldError msg={fieldErrors.note} />
          </div>
        </div>
        <div>
          <Label htmlFor="cl-receipt" className="block">
            {p.receipt}
          </Label>
          {receipt ? (
            <div className="mt-1 flex items-center gap-2 rounded-md border px-3 py-2 text-sm">
              <span className="min-w-0 flex-1 truncate">
                {p.receiptChosen(receipt.name, Math.ceil(receipt.size / 1024))}
              </span>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                aria-label={p.receiptRemove}
                onClick={() => setReceipt(null)}
              >
                <X />
              </Button>
            </div>
          ) : (
            <label
              htmlFor="cl-receipt"
              className="mt-1 flex cursor-pointer items-center gap-2 rounded-md border border-dashed px-3 py-2.5 text-sm text-muted-foreground hover:bg-muted/50"
            >
              {preparing ? (
                <Loader2 className="size-4 animate-spin" />
              ) : (
                <Upload className="size-4" />
              )}
              {preparing ? p.receiptProcessing : p.receiptHint}
            </label>
          )}
          <input
            id="cl-receipt"
            type="file"
            accept={RECEIPT_TYPES.join(",")}
            className="sr-only"
            onChange={(e) => void pickFile(e)}
          />
          <FieldError msg={fileError ?? fieldErrors.receipt} />
        </div>
        <div className="flex justify-end gap-2 pt-1">
          <Button
            type="button"
            variant="outline"
            disabled={busy}
            onClick={() => onOpenChange(false)}
          >
            {p.cancel}
          </Button>
          <Button type="submit" disabled={busy || preparing}>
            {busy ? <Loader2 className="animate-spin" /> : <Send />} {p.claimSend}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
