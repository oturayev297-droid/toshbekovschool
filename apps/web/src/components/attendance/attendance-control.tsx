"use client";

import { useEffect, useState } from "react";
import { ChevronLeft, ChevronRight, ClipboardCheck } from "lucide-react";
import {
  addDays,
  type AttendanceSummaryRow,
  DAYS,
  LESSONS,
  tashkentToday,
  type UnmarkedLesson,
  weekStart,
} from "@toshbekov/shared";
import { LoadState } from "@/components/api/api-state";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Modal } from "@/components/ui/modal";
import { t } from "@/i18n";
import { useApi } from "@/lib/api";
import { cn } from "@/lib/utils";
import { AttendanceRoster } from "./attendance-roster";

const a = t.attendanceApi;
const s = t.scheduleApi;
const label = (d: string) => d.split("-").reverse().slice(0, 2).join(".");

/** Zavuch / direktor: sinflar bo'yicha davomat (kun yoki hafta) va belgilanmagan darslar */
export function AttendanceControl() {
  const [period, setPeriod] = useState<"day" | "week">("day");
  const [anchor, setAnchor] = useState<string | null>(null);
  const [today, setToday] = useState<string | null>(null);
  const [marking, setMarking] = useState<UnmarkedLesson | null>(null);
  useEffect(() => {
    const d = tashkentToday();
    setToday(d);
    setAnchor(d);
  }, []);

  const from = anchor ? (period === "day" ? anchor : weekStart(anchor)) : "";
  const to = anchor ? (period === "day" ? anchor : addDays(weekStart(anchor), 5)) : "";
  const qs = from ? `from=${from}&to=${to}` : "";
  const summary = useApi<{ items: AttendanceSummaryRow[] }>(
    qs ? `/api/attendance/summary?${qs}` : "",
  );
  const unmarked = useApi<{ items: UnmarkedLesson[] }>(qs ? `/api/attendance/unmarked?${qs}` : "");
  const step = period === "day" ? 1 : 7;
  const canNext =
    !!anchor &&
    !!today &&
    addDays(anchor, step) <= (period === "day" ? today : addDays(weekStart(today), 6));
  const rows = (summary.data?.items ?? []).filter((r) => r.lessons > 0 || r.records > 0);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center gap-3">
        <div
          role="radiogroup"
          aria-label={a.controlTitle}
          className="flex gap-1 rounded-md bg-muted p-1"
        >
          {(["day", "week"] as const).map((p) => (
            <button
              key={p}
              type="button"
              role="radio"
              aria-checked={period === p}
              onClick={() => setPeriod(p)}
              className={
                period === p
                  ? "rounded bg-card px-3 py-1.5 text-sm font-semibold shadow-sm"
                  : "rounded px-3 py-1.5 text-sm text-muted-foreground hover:text-foreground"
              }
            >
              {a.period[p]}
            </button>
          ))}
        </div>
        <div className="flex items-center gap-2">
          <Button
            variant="outline"
            size="icon"
            aria-label={a.prev}
            onClick={() => anchor && setAnchor(addDays(anchor, -step))}
          >
            <ChevronLeft />
          </Button>
          <span className="min-w-32 text-center text-sm font-semibold tabular-nums">
            {from && a.range(label(from), label(to))}
          </span>
          <Button
            variant="outline"
            size="icon"
            aria-label={a.next}
            disabled={!canNext}
            onClick={() => anchor && setAnchor(addDays(anchor, step))}
          >
            <ChevronRight />
          </Button>
        </div>
      </div>

      <Card>
        <CardHeader title={a.controlTitle} description={a.controlDesc} />
        <CardContent className="px-0 pb-2">
          <LoadState
            loading={!qs || (summary.loading && !summary.data)}
            error={summary.error}
            empty={!!summary.data && rows.length === 0}
            emptyTitle={a.noData}
            onRetry={summary.reload}
          >
            <div className="overflow-x-auto" aria-busy={summary.loading}>
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b text-left text-xs tracking-wide text-muted-foreground uppercase">
                    {[
                      a.col.class,
                      a.col.lessons,
                      a.col.marked,
                      a.col.percent,
                      a.col.absent,
                      a.col.late,
                      a.col.excused,
                    ].map((h, i) => (
                      <th
                        key={h}
                        scope="col"
                        className={cn("px-5 py-3 font-semibold", i > 0 && "text-right")}
                      >
                        {h}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {rows.map((r) => (
                    <tr key={r.classId} className="border-b last:border-0">
                      <th
                        scope="row"
                        className="px-5 py-2.5 text-left font-semibold whitespace-nowrap"
                      >
                        {r.className}
                      </th>
                      <td className="px-5 py-2.5 text-right tabular-nums">{r.lessons}</td>
                      <td
                        className={cn(
                          "px-5 py-2.5 text-right tabular-nums",
                          r.marked < r.lessons && "font-semibold text-warning",
                        )}
                      >
                        {r.marked}/{r.lessons}
                      </td>
                      <td
                        className={cn(
                          "px-5 py-2.5 text-right font-semibold tabular-nums",
                          r.percent !== null && r.percent < 90 && "text-destructive",
                        )}
                      >
                        {r.percent === null ? "—" : `${String(r.percent).replace(".", ",")}%`}
                      </td>
                      <td className="px-5 py-2.5 text-right tabular-nums">{r.absent}</td>
                      <td className="px-5 py-2.5 text-right tabular-nums">{r.late}</td>
                      <td className="px-5 py-2.5 text-right tabular-nums">{r.excused}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </LoadState>
        </CardContent>
      </Card>

      <Card>
        <CardHeader
          title={a.unmarkedTitle}
          description={unmarked.data ? `${unmarked.data.items.length} ta` : undefined}
        />
        <CardContent className="px-0 pb-2">
          <LoadState
            loading={!qs || (unmarked.loading && !unmarked.data)}
            error={unmarked.error}
            empty={unmarked.data?.items.length === 0}
            emptyTitle={a.unmarkedNone}
            onRetry={unmarked.reload}
          >
            <ul className="divide-y">
              {unmarked.data?.items.map((u) => (
                <li
                  key={`${u.id}|${u.date}`}
                  className="flex items-center gap-3 px-5 py-2.5 text-sm"
                >
                  {/* Mobilda siqilmasin: dars — birinchi qator, sana/vaqt/ustoz — ikkinchi */}
                  <span className="min-w-0 flex-1">
                    <span className="block font-medium">
                      {u.className} · {u.subject}
                    </span>
                    <span className="block text-xs text-muted-foreground tabular-nums">
                      {label(u.date)} · {DAYS[u.day].short} · {s.lesson(u.lesson)}{" "}
                      {LESSONS[u.lesson - 1].start} · {u.teacher}
                    </span>
                  </span>
                  <Button
                    size="sm"
                    variant="outline"
                    aria-label={`${a.mark}: ${u.className} ${u.subject} ${label(u.date)} ${s.lesson(u.lesson)}`}
                    onClick={() => setMarking(u)}
                  >
                    <ClipboardCheck /> {a.mark}
                  </Button>
                </li>
              ))}
            </ul>
          </LoadState>
        </CardContent>
      </Card>

      <Modal
        open={!!marking}
        onOpenChange={(o) => !o && setMarking(null)}
        title={marking ? `${marking.className} · ${marking.subject}` : ""}
        description={
          marking
            ? `${label(marking.date)} · ${s.lesson(marking.lesson)} · ${marking.teacher}`
            : undefined
        }
      >
        {marking && (
          <AttendanceRoster
            entryId={marking.id}
            date={marking.date}
            onSaved={() => {
              setMarking(null);
              void summary.reload();
              void unmarked.reload();
            }}
          />
        )}
      </Modal>
    </div>
  );
}
