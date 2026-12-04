"use client";

import { useState } from "react";
import { AlertTriangle, FileBarChart, Send, Sparkles } from "lucide-react";
import {
  REPORT_KINDS,
  type ReportKind,
  type ReportRecipients,
  type SchoolReport,
  type TelegramCode,
} from "@toshbekov/shared";
import { LoadState, useMutation } from "@/components/api/api-state";
import { PageHeader } from "@/components/layout/page-header";
import {
  formatUntil,
  openTelegramWindow,
  TelegramCodeModal,
} from "@/components/telegram/telegram-link-modal";
import { TelegramUnlinkButton } from "@/components/telegram/telegram-unlink-button";
import { Badge } from "@/components/ui/badge";
import { ConfirmSend } from "@/components/ui/confirm-send";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { t } from "@/i18n";
import { api, ApiRequestError, useApi } from "@/lib/api";
import { formatSom } from "@/lib/format";
import { RichText } from "@/components/ai/rich-text";
import { cn } from "@/lib/utils";

const r = t.reportsLive;
const sevVariant = { yuqori: "danger", orta: "warning", past: "info" } as const;

function Metric({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-md bg-muted/50 p-3">
      <p className="text-xs text-muted-foreground">{label}</p>
      <p className="mt-0.5 font-bold tabular-nums">{value}</p>
    </div>
  );
}

function ReportCard({ report }: { report: SchoolReport }) {
  const m = report.metrics;
  return (
    <Card>
      <CardHeader
        title={`${r.kinds[report.kind]} · ${r.period(m.from, m.to)}`}
        description={r.sentTo(report.sentTo)}
      />
      <CardContent className="space-y-4">
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 xl:grid-cols-4">
          <Metric label={r.m.students} value={`${m.students} (+${m.newStudents})`} />
          <Metric
            label={r.m.attendance}
            value={m.attendance.presentPct === null ? "—" : `${m.attendance.presentPct}%`}
          />
          <Metric label={r.m.absent} value={String(m.attendance.absent)} />
          <Metric label={r.m.collected} value={formatSom(m.finance.collected)} />
          <Metric label={r.m.salaries} value={formatSom(m.finance.salaries)} />
          <Metric label={r.m.debt} value={`${formatSom(m.finance.debt)} (${m.finance.debtors})`} />
          <Metric label={r.m.tests} value={`${m.tests.attempts} · ${m.tests.average ?? "—"}%`} />
          <Metric label={r.m.notSlept} value={String(m.dorm.notSlept)} />
          <Metric label={r.m.mentor} value={String(m.ai.mentorMessages)} />
        </div>
        <div>
          <p className="text-xs font-semibold text-muted-foreground">{r.anomalies}</p>
          {report.anomalies.length === 0 ? (
            <p className="mt-1 text-sm text-muted-foreground">{r.noAnomalies}</p>
          ) : (
            <ul className="mt-1 space-y-1.5">
              {report.anomalies.map((a, i) => (
                <li key={i} className="flex items-start gap-2 text-sm">
                  <AlertTriangle
                    className={cn(
                      "mt-0.5 size-4 shrink-0",
                      a.severity === "yuqori" ? "text-destructive" : "text-warning",
                    )}
                    aria-hidden
                  />
                  <span>{a.text}</span>
                  <Badge variant={sevVariant[a.severity]} className="ml-auto">
                    {t.status.alert[a.severity]}
                  </Badge>
                </li>
              ))}
            </ul>
          )}
        </div>
        {report.summary && (
          <div className="rounded-md bg-surface-soft/50 p-3">
            <p className="flex items-center gap-1.5 text-xs font-semibold">
              <Sparkles className="size-3.5" aria-hidden /> {r.summary}
            </p>
            <p className="mt-1 text-sm whitespace-pre-wrap">
              <RichText text={report.summary} />
            </p>
          </div>
        )}
      </CardContent>
    </Card>
  );
}

export function ReportsPage() {
  const [kind, setKind] = useState<ReportKind>("kunlik");
  const q = useApi<{ items: SchoolReport[] }>(`/api/reports?kind=${kind}`);
  const tg = useApi<{ linked: boolean }>("/api/reports/telegram-status");
  const [code, setCode] = useState<TelegramCode | null>(null);
  const m = useMutation();
  const items = q.data?.items ?? [];
  // Tasdiq oynasi: hisobot tuzilgach Telegramga ulangan direktorlarga ketadi
  const [ask, setAsk] = useState(false);
  const [recipients, setRecipients] = useState<ReportRecipients | null>(null);
  const [recipientsError, setRecipientsError] = useState<string | null>(null);

  async function openAsk() {
    setAsk(true);
    setRecipients(null);
    setRecipientsError(null);
    try {
      setRecipients(await api<ReportRecipients>("/api/reports/recipients"));
    } catch (e) {
      setRecipientsError(e instanceof ApiRequestError ? e.message : t.api.unknown);
    }
  }

  async function generate() {
    const ok = await m.act(
      () => api("/api/reports/generate", { method: "POST", body: { kind } }),
      r.generated,
    );
    setAsk(false);
    if (ok) void q.reload();
  }

  return (
    <>
      <PageHeader
        title={r.title}
        description={r.description}
        actions={
          <Button disabled={m.busy} onClick={() => void openAsk()}>
            <FileBarChart /> {r.generate(r.kinds[kind])}
          </Button>
        }
      />
      <ConfirmSend
        open={ask}
        onOpenChange={setAsk}
        title={r.confirmTitle(r.kinds[kind])}
        summary={r.confirmSummary}
        recipients={recipients && { count: recipients.directors, label: r.directorsUnit }}
        loading={ask && !recipients && !recipientsError}
        error={recipientsError}
        busy={m.busy}
        confirmLabel={r.confirmGenerate}
        onConfirm={() => void generate()}
        allowNone
        noneText={r.confirmNone}
      />
      <Card className="mb-4">
        <CardContent className="flex flex-wrap items-center justify-between gap-3 pt-5">
          <div>
            <p className="text-sm font-semibold">{r.telegram.title}</p>
            <p className="text-xs text-muted-foreground">
              {tg.data?.linked
                ? r.telegram.linked
                : code
                  ? r.telegram.code(code.code)
                  : r.telegram.notLinked}
            </p>
          </div>
          {tg.data?.linked && (
            <TelegramUnlinkButton
              endpoint="/api/auth/telegram/unlink"
              name={r.telegram.directorName}
              onDone={() => void tg.reload()}
            />
          )}
          {!tg.data?.linked && (
            <Button
              variant="outline"
              size="sm"
              disabled={m.busy}
              onClick={async () => {
                // Telegram oynasi bosish paytida ochiladi (brauzer bloklamasligi uchun)
                const win = openTelegramWindow();
                const res = await m.run(
                  () =>
                    api<TelegramCode>("/api/reports/telegram-code", {
                      method: "POST",
                      body: {},
                    }),
                  r.telegram.getCode,
                );
                win.go(res.ok && res.data ? res.data.link : null);
                if (res.ok && res.data) setCode(res.data);
              }}
            >
              <Send /> {r.telegram.getCode}
            </Button>
          )}
        </CardContent>
      </Card>
      <TelegramCodeModal
        code={code}
        name={r.telegram.directorName}
        hint={code ? r.telegram.directorHint(formatUntil(code.expiresAt)) : undefined}
        onClose={() => {
          setCode(null);
          void tg.reload();
        }}
      />
      <div className="mb-4 flex flex-wrap gap-2" role="tablist" aria-label={r.title}>
        {REPORT_KINDS.map((k) => (
          <Button
            key={k}
            role="tab"
            aria-selected={k === kind}
            size="sm"
            variant={k === kind ? "default" : "outline"}
            onClick={() => setKind(k)}
          >
            {r.kinds[k]}
          </Button>
        ))}
      </div>
      <LoadState
        loading={q.loading}
        error={q.error}
        empty={items.length === 0}
        emptyTitle={r.empty}
        emptyHint={r.emptyHint}
        onRetry={q.reload}
      >
        <div className="space-y-4">
          {items.map((x) => (
            <ReportCard key={x.id} report={x} />
          ))}
        </div>
      </LoadState>
    </>
  );
}
