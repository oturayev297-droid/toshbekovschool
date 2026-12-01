"use client";

import { AlertTriangle } from "lucide-react";
import { type AcademicOverview, AT_RISK_SCORE, type TeacherQualityItem } from "@toshbekov/shared";
import { LoadState } from "@/components/api/api-state";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { t } from "@/i18n";
import { useApi } from "@/lib/api";
import { cn } from "@/lib/utils";

const a = t.academicLive;
/** Shu foizdan past davomat belgilash — e'tibor */
const MARKED_WARN = 90;
const dmy = (d: string) => `${d.slice(8, 10)}.${d.slice(5, 7)}.${d.slice(0, 4)}`;

function Bar({ value, warn }: { value: number; warn: boolean }) {
  return (
    <div className="h-2 rounded-full bg-muted" aria-hidden>
      <div
        className={cn("h-2 rounded-full", warn ? "bg-warning" : "bg-primary")}
        style={{ width: `${Math.max(0, Math.min(100, value))}%` }}
      />
    </div>
  );
}

function Metric({
  label,
  value,
  sub,
  warn,
}: {
  label: string;
  value: string;
  sub?: string;
  warn?: boolean;
}) {
  return (
    <div className="flex items-baseline justify-between gap-2 sm:block sm:text-right">
      <span className="text-xs text-muted-foreground sm:block">{label}</span>
      <span className={cn("text-sm font-bold tabular-nums", warn && "text-warning")}>
        {warn && <AlertTriangle className="mr-1 inline size-3.5" aria-label={a.warn} />}
        {value}
        {sub && <span className="block text-xs font-normal text-muted-foreground">{sub}</span>}
      </span>
    </div>
  );
}

/** Zavuch/direktor: o'qituvchilar sifati (haqiqiy ma'lumot: /api/academic/teachers) */
export function TeacherQuality() {
  const q = useApi<{ from: string; to: string; items: TeacherQualityItem[] }>(
    "/api/academic/teachers",
  );
  const items = q.data?.items ?? [];
  return (
    <Card>
      <CardHeader
        title={a.qualityTitle}
        description={
          q.data ? `${a.qualityDesc} ${a.period(dmy(q.data.from), dmy(q.data.to))}` : a.qualityDesc
        }
      />
      <CardContent className="px-0 pb-2">
        <LoadState
          loading={q.loading && !q.data}
          error={q.error}
          empty={items.length === 0}
          emptyTitle={a.noTeachers}
          emptyHint={a.noTeachersHint}
          onRetry={q.reload}
        >
          <ul className="divide-y">
            {items.map((x) => (
              <li
                key={x.teacherId}
                className="grid gap-2 px-5 py-3 sm:grid-cols-[1fr_repeat(4,7.5rem)] sm:items-center"
              >
                <div className="min-w-0">
                  <p className="truncate text-sm font-semibold">{x.fullName}</p>
                  <p className="text-xs text-muted-foreground">{x.subject ?? a.noSubject}</p>
                </div>
                <Metric label={a.rating} value={x.rating !== null ? `★ ${x.rating}` : "—"} />
                <Metric label={a.lessons} value={String(x.lessonsPerWeek)} />
                <Metric
                  label={a.marked}
                  value={x.markedPercent !== null ? `${x.markedPercent}%` : "—"}
                  sub={x.dueLessons ? a.markedOf(x.markedLessons, x.dueLessons) : undefined}
                  warn={x.markedPercent !== null && x.markedPercent < MARKED_WARN}
                />
                <Metric
                  label={a.avgScore}
                  value={x.avgScore !== null ? String(x.avgScore) : "—"}
                  sub={a.testsMeta(x.tests, x.attempts)}
                  warn={x.avgScore !== null && x.avgScore < AT_RISK_SCORE}
                />
              </li>
            ))}
          </ul>
        </LoadState>
      </CardContent>
    </Card>
  );
}

/** Zavuch/direktor: sinflar bo'yicha akademik holat va «e'tibor kerak» (/api/academic/overview) */
export function AcademicClasses() {
  const q = useApi<AcademicOverview>("/api/academic/overview");
  const d = q.data;
  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <Card>
        <CardHeader
          title={a.classesTitle}
          description={d ? `${a.classesDesc}. ${a.period(dmy(d.from), dmy(d.to))}` : a.classesDesc}
        />
        <CardContent>
          <LoadState
            loading={q.loading && !d}
            error={q.error}
            empty={d?.classes.length === 0}
            emptyTitle={a.noClasses}
            onRetry={q.reload}
          >
            <ul className="space-y-4">
              {d?.classes.map((c) => (
                <li key={c.classId}>
                  <div className="flex items-baseline justify-between gap-3 text-sm">
                    <span className="font-semibold whitespace-nowrap">
                      {c.className}{" "}
                      <span className="text-xs font-normal text-muted-foreground">
                        · {a.students(c.students)} · {a.attempts(c.attempts)}
                      </span>
                    </span>
                    <span className="font-bold tabular-nums">
                      {c.avgScore !== null ? c.avgScore : "—"}
                    </span>
                  </div>
                  {c.avgScore !== null && (
                    <div className="mt-1.5">
                      <Bar value={c.avgScore} warn={c.avgScore < AT_RISK_SCORE} />
                    </div>
                  )}
                  <p className="mt-1 text-xs text-muted-foreground tabular-nums">
                    {a.attendance}:{" "}
                    {c.attendancePercent !== null ? `${c.attendancePercent}%` : a.noData}
                  </p>
                </li>
              ))}
            </ul>
          </LoadState>
        </CardContent>
      </Card>
      <Card>
        <CardHeader title={a.atRiskTitle(AT_RISK_SCORE)} description={a.atRiskDesc} />
        <CardContent className="px-0 pb-2">
          <LoadState
            loading={q.loading && !d}
            error={q.error}
            empty={d?.atRisk.length === 0}
            emptyTitle={a.atRiskNone}
            onRetry={q.reload}
          >
            <ul className="divide-y">
              {d?.atRisk.map((s) => (
                <li key={s.id} className="flex items-center justify-between gap-3 px-5 py-2.5">
                  <span className="min-w-0">
                    <span className="block truncate text-sm font-semibold">{s.fullName}</span>
                    <span className="block truncate text-xs text-muted-foreground">
                      {s.className ?? "—"} · {s.subjects.join(" + ")} · {a.attempts(s.attempts)}
                    </span>
                  </span>
                  <Badge variant="warning" className="shrink-0 tabular-nums">
                    {s.avgScore}
                  </Badge>
                </li>
              ))}
            </ul>
          </LoadState>
        </CardContent>
      </Card>
    </div>
  );
}
