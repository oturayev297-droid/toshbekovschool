"use client";

import { useMemo, useState } from "react";
import { ArrowLeft, Loader2, Sparkles } from "lucide-react";
import type { AnalysisOverviewItem, StudentAnalysisReport } from "@toshbekov/shared";
import { LoadState, useMutation } from "@/components/api/api-state";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { SearchInput } from "@/components/ui/form";
import { t } from "@/i18n";
import { api, useApi } from "@/lib/api";

const a = t.analysisLive;
const dateLabel = (iso: string) => iso.slice(0, 10).split("-").reverse().join(".");
const levelVariant = {
  boshlangich: "danger",
  orta: "warning",
  yaxshi: "info",
  alo: "success",
} as const;

function List({ title, items }: { title: string; items?: string[] }) {
  if (!items?.length) return null;
  return (
    <div>
      <p className="text-xs font-semibold text-muted-foreground">{title}</p>
      <ul className="mt-1 list-disc space-y-0.5 pl-5 text-sm">
        {items.map((x, i) => (
          <li key={i}>{x}</li>
        ))}
      </ul>
    </div>
  );
}

/** Tahlil ko'rinishi: xodimlar uchun to'liq, ota-ona/o'quvchi uchun muloyim qism */
export function AnalysisView({ report }: { report: StudentAnalysisReport }) {
  const x = report.analysis;
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <Badge variant={levelVariant[x.level]}>
          {a.level}: {a.levels[x.level]}
        </Badge>
        <span className="text-xs text-muted-foreground">
          {a.generated(dateLabel(report.createdAt))}
        </span>
      </div>
      <p className="text-sm">{x.summary}</p>
      {report.audience === "family" && x.parentMessage && (
        <p className="rounded-md bg-surface-soft/50 p-3 text-sm">{x.parentMessage}</p>
      )}
      <div className="grid gap-4 md:grid-cols-2">
        <List title={a.strengths} items={x.strengths} />
        <List title={a.weaknesses} items={x.weaknesses} />
        <List title={a.mistakes} items={x.mistakes} />
        {x.practice?.length ? (
          <List title={a.practice} items={x.practice.map((p) => `${p.topic}: ${p.task}`)} />
        ) : null}
      </div>
      {x.behavior && (
        <div>
          <p className="text-xs font-semibold text-muted-foreground">{a.behavior}</p>
          <p className="mt-1 text-sm">{x.behavior}</p>
        </div>
      )}
      {(x.iqEstimate || x.goal) && (
        <div className="grid gap-4 md:grid-cols-2">
          {x.iqEstimate && (
            <div className="rounded-md border p-3">
              <p className="text-xs font-semibold text-muted-foreground">{a.iq}</p>
              <p className="text-xl font-bold tabular-nums">{x.iqEstimate.value}</p>
              <p className="text-xs text-muted-foreground">
                {a.estimate}. {x.iqEstimate.note}
              </p>
            </div>
          )}
          {x.goal && (
            <div className="rounded-md border p-3">
              <p className="text-xs font-semibold text-muted-foreground">{a.goal}</p>
              <p className="mt-1 text-sm">{x.goal}</p>
            </div>
          )}
        </div>
      )}
      {x.weeklyPlan?.length ? (
        <div>
          <p className="text-xs font-semibold text-muted-foreground">{a.plan}</p>
          <ul className="mt-1 divide-y rounded-md border text-sm">
            {x.weeklyPlan.map((d, i) => (
              <li key={i} className="flex gap-3 px-3 py-2">
                <span className="w-24 shrink-0 font-medium">{d.day}</span>
                <span>{d.task}</span>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
      {report.audience === "staff" && x.parentMessage && (
        <div>
          <p className="text-xs font-semibold text-muted-foreground">{a.parentMessage}</p>
          <p className="mt-1 text-sm">{x.parentMessage}</p>
        </div>
      )}
    </div>
  );
}

/** Bitta o'quvchi tahlili + (xodim bo'lsa) tahlil qilish tugmasi */
export function StudentAnalysisCard({
  studentId,
  canAnalyze,
}: {
  studentId: string;
  canAnalyze: boolean;
}) {
  const q = useApi<StudentAnalysisReport | null>(`/api/ai-center/students/${studentId}`);
  const m = useMutation();
  return (
    <Card>
      <CardHeader
        title={a.reportTitle}
        action={
          canAnalyze && (
            <Button
              size="sm"
              disabled={m.busy}
              onClick={async () => {
                if (
                  await m.act(
                    () =>
                      api(`/api/ai-center/students/${studentId}/analyze`, {
                        method: "POST",
                        body: {},
                      }),
                    a.done,
                  )
                )
                  void q.reload();
              }}
            >
              {m.busy ? <Loader2 className="animate-spin" /> : <Sparkles />}{" "}
              {q.data ? a.reanalyze : a.analyze}
            </Button>
          )
        }
      />
      <CardContent>
        {m.busy && <p className="mb-3 text-sm text-muted-foreground">{a.analyzing}</p>}
        <LoadState
          loading={q.loading}
          error={q.error}
          empty={!q.loading && !q.data}
          emptyTitle={canAnalyze ? a.none : a.familyNone}
          emptyHint={canAnalyze ? a.noneHint : a.familyNoneHint}
          onRetry={q.reload}
        >
          {q.data && <AnalysisView report={q.data} />}
        </LoadState>
      </CardContent>
    </Card>
  );
}

/** Direktor/zavuch/psixolog: o'quvchilar ro'yxati (daraja) → tahlil */
export function AnalysisOverview({ canAnalyze }: { canAnalyze: boolean }) {
  const q = useApi<{ items: AnalysisOverviewItem[] }>("/api/ai-center/overview");
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState<AnalysisOverviewItem | null>(null);
  const items = useMemo(
    () =>
      (q.data?.items ?? []).filter((x) =>
        x.fullName.toLowerCase().includes(query.trim().toLowerCase()),
      ),
    [q.data, query],
  );
  if (open)
    return (
      <div className="space-y-3">
        <Button
          variant="ghost"
          size="sm"
          onClick={() => {
            setOpen(null);
            void q.reload();
          }}
        >
          <ArrowLeft /> {a.back}
        </Button>
        <h2 className="text-lg font-semibold">{open.fullName}</h2>
        <StudentAnalysisCard studentId={open.studentId} canAnalyze={canAnalyze} />
      </div>
    );
  return (
    <Card>
      <CardContent className="space-y-3 pt-5">
        <SearchInput
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder={a.search}
          aria-label={a.search}
        />
        <LoadState
          loading={q.loading}
          error={q.error}
          empty={items.length === 0}
          emptyTitle={query.trim() ? a.noMatch : a.none}
          onRetry={q.reload}
        >
          <ul className="divide-y">
            {items.map((x) => (
              <li key={x.studentId} className="flex items-center justify-between gap-3 py-2.5">
                <div className="min-w-0">
                  <p className="font-medium">
                    {x.fullName}{" "}
                    <span className="text-xs text-muted-foreground">· {x.className ?? "—"}</span>
                  </p>
                  <p className="truncate text-xs text-muted-foreground">{x.summary ?? a.none}</p>
                </div>
                <div className="flex shrink-0 items-center gap-2">
                  {x.level && <Badge variant={levelVariant[x.level]}>{a.levels[x.level]}</Badge>}
                  <Button size="sm" variant="outline" onClick={() => setOpen(x)}>
                    {a.open}
                  </Button>
                </div>
              </li>
            ))}
          </ul>
        </LoadState>
      </CardContent>
    </Card>
  );
}

/** O'quvchi: o'z rejasi */
export function MyPlan() {
  const q = useApi<StudentAnalysisReport | null>("/api/ai-center/me");
  return (
    <LoadState
      loading={q.loading}
      error={q.error}
      empty={!q.loading && !q.data}
      emptyTitle={a.familyNone}
      emptyHint={a.familyNoneHint}
      onRetry={q.reload}
    >
      {q.data && <AnalysisView report={q.data} />}
    </LoadState>
  );
}
