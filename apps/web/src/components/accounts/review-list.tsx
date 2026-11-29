"use client";

import { type FormEvent, useState } from "react";
import { Check, KeyRound, RotateCcw, UserPlus, X } from "lucide-react";
import type { StudentReviewItem, StudentStatus, TempCredentials } from "@toshbekov/shared";
import { FieldError, LoadState, useMutation } from "@/components/api/api-state";
import { CredentialsModal } from "@/components/students/credentials-modal";
import { StudentForm } from "@/components/students/student-editor";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Label } from "@/components/ui/form";
import { Modal } from "@/components/ui/modal";
import { t } from "@/i18n";
import { api, useApi } from "@/lib/api";
import { formatSom } from "@/lib/format";
import { cn } from "@/lib/utils";

const ac = t.accounts;

const statusVariant: Record<StudentStatus, "warning" | "success" | "danger"> = {
  kutilmoqda: "warning",
  faol: "success",
  rad_etilgan: "danger",
};

const when = (iso: string) => {
  const d = new Date(Date.parse(iso) + 5 * 3600 * 1000);
  const p = (n: number) => String(n).padStart(2, "0");
  return `${p(d.getUTCDate())}.${p(d.getUTCMonth() + 1)}.${d.getUTCFullYear()} ${p(d.getUTCHours())}:${p(d.getUTCMinutes())}`;
};

/**
 * O'quvchilarni ko'rib chiqish:
 * - director: "Tasdiq kutilmoqda" navbati — har birini alohida tasdiqlash yoki rad etish (sabab majburiy);
 * - zavuch: o'zi kiritganlar holati, yangi o'quvchi qo'shish, rad etilganni qayta yuborish, login berish.
 * Har qaror API'da audit logga yoziladi.
 */
export function ReviewList({ mode }: { mode: "director" | "zavuch" }) {
  const [tab, setTab] = useState<StudentStatus>("kutilmoqda");
  const q = useApi<{ items: StudentReviewItem[] }>(`/api/students/review?status=${tab}`);
  const counts = useApi<{ pending: number; rejected: number }>("/api/students/review/count");
  const { run, act, busy, fieldErrors, setFieldErrors } = useMutation();
  const [rejecting, setRejecting] = useState<StudentReviewItem | null>(null);
  const [reason, setReason] = useState("");
  const [adding, setAdding] = useState(false);
  const [cred, setCred] = useState<{ value: TempCredentials; name: string } | null>(null);

  const refresh = () => {
    void q.reload();
    void counts.reload();
    window.dispatchEvent(new Event("review-change"));
  };

  const reject = async (e: FormEvent) => {
    e.preventDefault();
    if (!rejecting) return;
    if (
      await act(
        () => api(`/api/students/${rejecting.id}/reject`, { method: "POST", body: { reason } }),
        ac.rejected,
      )
    ) {
      setRejecting(null);
      refresh();
    }
  };

  const tabs: { key: StudentStatus; label: string; count?: number }[] = [
    { key: "kutilmoqda", label: ac.tabPending, count: counts.data?.pending },
    { key: "rad_etilgan", label: ac.tabRejected, count: counts.data?.rejected },
    { key: "faol", label: ac.tabApproved },
  ];
  const emptyTitle =
    tab === "kutilmoqda"
      ? ac.emptyPending
      : tab === "rad_etilgan"
        ? ac.emptyRejected
        : ac.emptyApproved;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <div
          role="tablist"
          aria-label={ac.reviewTitle}
          className="flex gap-1 rounded-md bg-muted p-1"
        >
          {tabs.map((x) => (
            <button
              key={x.key}
              role="tab"
              type="button"
              aria-selected={tab === x.key}
              onClick={() => setTab(x.key)}
              className={cn(
                "inline-flex items-center gap-1.5 rounded px-3 py-1.5 text-sm",
                tab === x.key
                  ? "bg-card font-semibold shadow-sm"
                  : "text-muted-foreground hover:text-foreground",
              )}
            >
              {x.label}
              {!!x.count && (
                <span className="rounded-full bg-accent px-1.5 text-[11px] font-bold text-white tabular-nums">
                  {x.count}
                </span>
              )}
            </button>
          ))}
        </div>
        {mode === "zavuch" && (
          <Button className="ml-auto" onClick={() => setAdding(true)}>
            <UserPlus /> {ac.add}
          </Button>
        )}
      </div>

      <LoadState
        loading={q.loading && !q.data}
        error={q.error}
        empty={q.data?.items.length === 0}
        emptyTitle={emptyTitle}
        onRetry={q.reload}
      >
        <ul className="space-y-3" aria-busy={q.loading}>
          {q.data?.items.map((st) => (
            <li key={st.id}>
              <Card>
                <CardContent className="flex flex-wrap items-start gap-4 pt-5">
                  <div className="min-w-0 flex-1 basis-64 space-y-1.5">
                    <p className="flex flex-wrap items-center gap-2">
                      <span className="text-base font-semibold">{st.fullName}</span>
                      <Badge variant={statusVariant[st.status]}>{ac.status[st.status]}</Badge>
                    </p>
                    <p className="text-sm text-muted-foreground">
                      {st.className ?? "—"}
                      {st.age !== null && ` · ${ac.age(st.age)}`}
                      {st.birthDate && ` (${st.birthDate.split("-").reverse().join(".")})`}
                    </p>
                    <p className="text-sm">
                      {st.subjects.map((x) => x.name).join(" + ")}
                      <span className="text-muted-foreground"> · {formatSom(st.monthlyFee)}</span>
                    </p>
                    {st.parents.map((p) => (
                      <p key={p.phone} className="text-xs text-muted-foreground">
                        {ac.parent}: {p.fullName} · {p.phone}
                        {p.email && ` · ${p.email}`}
                      </p>
                    ))}
                    {st.rejectReason && st.status === "rad_etilgan" && (
                      <p className="rounded-md border border-destructive/30 bg-destructive-soft/40 px-2.5 py-1.5 text-xs text-destructive">
                        {ac.rejectReason(st.rejectReason)}
                      </p>
                    )}
                    <p className="text-xs text-muted-foreground">
                      {st.createdBy && ac.createdBy(st.createdBy, when(st.createdAt))}
                      {st.reviewedBy &&
                        st.reviewedAt &&
                        ` · ${ac.reviewedBy(st.reviewedBy, when(st.reviewedAt))}`}
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    {mode === "director" && st.status === "kutilmoqda" && (
                      <>
                        <Button
                          disabled={busy}
                          aria-label={`${ac.approve}: ${st.fullName}`}
                          onClick={async () => {
                            if (
                              await act(
                                () =>
                                  api(`/api/students/${st.id}/approve`, {
                                    method: "POST",
                                    body: {},
                                  }),
                                ac.approved,
                              )
                            )
                              refresh();
                          }}
                        >
                          <Check /> {ac.approve}
                        </Button>
                        <Button
                          variant="outline"
                          disabled={busy}
                          aria-label={`${ac.reject}: ${st.fullName}`}
                          onClick={() => {
                            setReason("");
                            setFieldErrors({});
                            setRejecting(st);
                          }}
                        >
                          <X className="text-destructive" /> {ac.reject}
                        </Button>
                      </>
                    )}
                    {mode === "zavuch" && st.status === "rad_etilgan" && (
                      <Button
                        variant="outline"
                        disabled={busy}
                        aria-label={`${ac.resubmit}: ${st.fullName}`}
                        onClick={async () => {
                          if (
                            await act(
                              () =>
                                api(`/api/students/${st.id}/resubmit`, {
                                  method: "POST",
                                  body: {},
                                }),
                              ac.resubmitted,
                            )
                          )
                            refresh();
                        }}
                      >
                        <RotateCcw /> {ac.resubmit}
                      </Button>
                    )}
                    {mode === "zavuch" && st.status === "faol" && (
                      <Button
                        variant="outline"
                        disabled={busy}
                        aria-label={`${ac.giveLogin}: ${st.fullName}`}
                        onClick={async () => {
                          const r = await run(
                            () =>
                              api<TempCredentials>(`/api/students/${st.id}/credentials`, {
                                method: "POST",
                                body: {},
                              }),
                            ac.credTitle,
                          );
                          if (r.ok && r.data) setCred({ value: r.data, name: st.fullName });
                        }}
                      >
                        <KeyRound /> {ac.giveLogin}
                      </Button>
                    )}
                  </div>
                </CardContent>
              </Card>
            </li>
          ))}
        </ul>
      </LoadState>

      <Modal
        open={!!rejecting}
        onOpenChange={(o) => !o && setRejecting(null)}
        title={rejecting ? ac.rejectTitle(rejecting.fullName) : ""}
      >
        <form onSubmit={reject} className="space-y-4" noValidate>
          <div>
            <Label htmlFor="reject-reason" className="block">
              {ac.reason}
            </Label>
            <textarea
              id="reject-reason"
              rows={3}
              value={reason}
              placeholder={ac.reasonPh}
              onChange={(e) => setReason(e.target.value)}
              className="mt-1 w-full rounded-md border border-input bg-card px-3 py-2 text-sm focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/25 focus-visible:outline-none"
            />
            <FieldError msg={fieldErrors.reason} />
          </div>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setRejecting(null)}>
              {t.studentsApi.cancel}
            </Button>
            <Button type="submit" variant="destructive" disabled={busy}>
              {ac.reject}
            </Button>
          </div>
        </form>
      </Modal>

      {mode === "zavuch" && (
        <StudentForm
          open={adding}
          onOpenChange={setAdding}
          onSaved={() => {
            setTab("kutilmoqda");
            refresh();
          }}
        />
      )}
      <CredentialsModal
        value={cred?.value ?? null}
        name={cred?.name ?? ""}
        onClose={() => setCred(null)}
      />
    </div>
  );
}
