"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import QRCode from "qrcode";
import { ArrowLeft, Download, FileText, Printer } from "lucide-react";
import type { ReceiptView as Receipt } from "@toshbekov/shared";
import { LoadState } from "@/components/api/api-state";
import { Logo } from "@/components/brand/logo";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { useToast } from "@/components/ui/toast";
import { t } from "@/i18n";
import { apiBlob, useApi } from "@/lib/api";
import { formatSom } from "@/lib/format";
import type { CabinetRole } from "@/config/nav";

const r = t.receipts;

/** Kvitansiya sahifasi manzili — rolga qarab (kabinet ichida) */
export function receiptHref(role: CabinetRole | null | undefined, id: string): string | null {
  if (role === "direktor") return `/direktor/moliya/kvitansiya/${id}`;
  if (role === "admin") return `/buxgalter/kvitansiya/${id}`;
  if (role === "otaona") return `/ota-ona/kvitansiya/${id}`;
  return null;
}

/** Jadval qatoridagi "Kvitansiya" tugmasi */
export function ReceiptLink({ href, label }: { href: string | null; label?: string }) {
  if (!href) return null;
  return (
    <Button asChild variant="ghost" size="sm">
      <Link href={href} aria-label={label ? `${r.action}: ${label}` : r.action}>
        <FileText /> <span className="hidden sm:inline">{r.action}</span>
      </Link>
    </Button>
  );
}

const dateLabel = (iso: string) => {
  const d = new Date(new Date(iso).getTime() + 5 * 3600 * 1000).toISOString();
  return d.slice(0, 10).split("-").reverse().join(".");
};
const monthLabel = (m: string) => `${m.slice(5, 7)}.${m.slice(0, 4)}`;

/** Kvitansiya: ko'rish, chop etish (brauzer), PDF (server, o'zbekcha shrift bilan) */
export function ReceiptPage({ id, backHref }: { id: string; backHref: string }) {
  const q = useApi<Receipt>(`/api/receipts/${id}`);
  const [qr, setQr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const { push } = useToast();
  const v = q.data;

  useEffect(() => {
    if (!v) return;
    let alive = true;
    void QRCode.toDataURL(v.verifyUrl, { margin: 1, width: 200, errorCorrectionLevel: "M" }).then(
      (u) => alive && setQr(u),
    );
    return () => {
      alive = false;
    };
  }, [v]);

  const downloadPdf = async () => {
    if (!v) return;
    setBusy(true);
    try {
      const blob = await apiBlob(`/api/receipts/${id}/pdf`);
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `kvitansiya-${v.number}.pdf`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 10_000);
    } catch (e) {
      push({ kind: "error", title: e instanceof Error ? e.message : t.api.unknown });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="mx-auto max-w-xl">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2 print:hidden">
        <Button asChild variant="ghost" size="sm">
          <Link href={backHref}>
            <ArrowLeft /> {r.back}
          </Link>
        </Button>
        {v && (
          <div className="flex gap-2">
            <Button variant="outline" size="sm" onClick={() => window.print()}>
              <Printer /> {r.print}
            </Button>
            <Button size="sm" disabled={busy} onClick={downloadPdf}>
              <Download /> {r.pdf}
            </Button>
          </div>
        )}
      </div>
      <LoadState loading={q.loading} error={q.error} empty={false} emptyTitle="" onRetry={q.reload}>
        {v && (
          <Card className="receipt-print p-5 sm:p-7 print:border-0 print:shadow-none">
            <div className="flex items-center gap-3 border-b-2 border-primary pb-3">
              <Logo size={36} />
            </div>
            <div className="mt-4 text-center">
              <h1 className="text-lg font-bold text-primary uppercase">{r.title}</h1>
              <p className="text-xs text-muted-foreground">{r.subtitle}</p>
            </div>
            {v.status === "bekor_qilingan" && (
              <div
                role="alert"
                className="mt-4 rounded-md border border-destructive bg-destructive-soft p-3 text-center text-destructive"
              >
                <p className="font-bold uppercase">{r.status.bekor_qilingan}</p>
                <p className="text-xs">{r.cancelledNote(v.cancelReason)}</p>
              </div>
            )}
            <dl className="mt-4 divide-y text-sm">
              {(
                [
                  [r.number, <span className="font-bold">{v.number}</span>],
                  [r.date, dateLabel(v.paidAt)],
                  [r.student, v.studentName],
                  [r.className, v.className ?? "—"],
                  [r.month, monthLabel(v.month)],
                  [r.subjects, v.subjects],
                  [
                    r.amount,
                    <span className="text-base font-bold tabular-nums">{formatSom(v.amount)}</span>,
                  ],
                  [r.method, t.financeApi.methods[v.method]],
                  [r.receivedBy, v.receivedBy ?? "—"],
                  [r.issuedAt, dateLabel(v.issuedAt)],
                ] as const
              ).map(([k, val]) => (
                <div
                  key={k}
                  className="grid grid-cols-[8.5rem_1fr] gap-2 py-2 sm:grid-cols-[10rem_1fr]"
                >
                  <dt className="text-muted-foreground">{k}</dt>
                  <dd className="min-w-0 break-words">{val}</dd>
                </div>
              ))}
            </dl>
            <div className="mt-4 flex items-end justify-between gap-4">
              <div className="min-w-0 text-xs text-muted-foreground">
                <p>{r.qrHint}</p>
                <p className="mt-2 font-semibold">{r.notFiscal}</p>
                <Badge className="mt-2" variant={v.status === "haqiqiy" ? "success" : "danger"}>
                  {r.status[v.status]}
                </Badge>
              </div>
              {qr && <img src={qr} alt={t.receipts.verify.title} className="size-28 shrink-0" />}
            </div>
          </Card>
        )}
      </LoadState>
    </div>
  );
}
