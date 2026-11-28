"use client";

import { useEffect, useState } from "react";
import { CheckCheck, Save, Users } from "lucide-react";
import type { AttendanceStatus, LessonRoster } from "@toshbekov/shared";
import { LoadState, useMutation } from "@/components/api/api-state";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { t } from "@/i18n";
import { api, useApi } from "@/lib/api";
import { initials } from "@/lib/format";
import { cn } from "@/lib/utils";

const a = t.attendanceApi;
export const STATUSES: AttendanceStatus[] = ["keldi", "kelmadi", "kechikdi", "sababli"];

export const statusStyle: Record<AttendanceStatus, string> = {
  keldi: "border-success bg-success text-white",
  kelmadi: "border-destructive bg-destructive text-white",
  kechikdi: "border-warning bg-warning text-white",
  sababli: "border-primary bg-primary text-primary-foreground",
};

export const statusBadge: Record<AttendanceStatus, "success" | "danger" | "warning" | "info"> = {
  keldi: "success",
  kelmadi: "danger",
  kechikdi: "warning",
  sababli: "info",
};

const timeOf = (iso: string) => {
  const d = new Date(Date.parse(iso) + 5 * 3600 * 1000);
  const p = (n: number) => String(n).padStart(2, "0");
  return `${p(d.getUTCDate())}.${p(d.getUTCMonth() + 1)} ${p(d.getUTCHours())}:${p(d.getUTCMinutes())}`;
};

/**
 * Bitta dars (sana bilan) davomati: o'quvchilar va holat tugmalari (keldi / kelmadi / kech qoldi /
 * sababli), "Hammasi keldi", saqlash. Saqlangan davomat ochilsa — tahrirlash.
 */
export function AttendanceRoster({
  entryId,
  date,
  onSaved,
}: {
  entryId: string;
  date: string;
  onSaved?: () => void;
}) {
  const q = useApi<LessonRoster>(`/api/attendance/lessons/${entryId}?date=${date}`);
  const { act, busy } = useMutation();
  const [marks, setMarks] = useState<Record<string, AttendanceStatus>>({});
  useEffect(() => {
    if (!q.data) return;
    setMarks(
      Object.fromEntries(
        q.data.students.filter((s) => s.status).map((s) => [s.id, s.status as AttendanceStatus]),
      ),
    );
  }, [q.data]);

  const students = q.data?.students ?? [];
  const left = students.filter((s) => !marks[s.id]).length;
  const changed = students.some((s) => marks[s.id] && marks[s.id] !== s.status);

  const save = async () => {
    const body = {
      date,
      marks: students
        .filter((s) => marks[s.id])
        .map((s) => ({ studentId: s.id, status: marks[s.id] })),
    };
    if (
      await act(() => api(`/api/attendance/lessons/${entryId}`, { method: "PUT", body }), a.saved)
    ) {
      await q.reload();
      onSaved?.();
    }
  };

  return (
    <LoadState
      loading={q.loading && !q.data}
      error={q.error}
      empty={false}
      emptyTitle=""
      onRetry={q.reload}
    >
      {q.data &&
        (students.length === 0 ? (
          <EmptyState icon={Users} title={a.noStudents} description={a.noStudentsHint} />
        ) : (
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <Badge variant={q.data.saved ? "success" : "default"}>
                {q.data.saved && q.data.markedAt ? a.savedAt(timeOf(q.data.markedAt)) : a.unsaved}
              </Badge>
              <Button
                variant="outline"
                size="sm"
                onClick={() => setMarks(Object.fromEntries(students.map((s) => [s.id, "keldi"])))}
              >
                <CheckCheck /> {a.allPresent}
              </Button>
            </div>
            <ul className="divide-y rounded-md border">
              {students.map((s) => (
                <li key={s.id} className="flex flex-wrap items-center gap-3 px-3 py-2.5">
                  <span className="grid size-8 shrink-0 place-items-center rounded-full bg-surface-soft text-[11px] font-bold text-primary">
                    {initials(s.fullName)}
                  </span>
                  <span className="min-w-0 flex-1 basis-32 text-sm font-medium">{s.fullName}</span>
                  <div role="radiogroup" aria-label={s.fullName} className="flex flex-wrap gap-1.5">
                    {STATUSES.map((st) => (
                      <button
                        key={st}
                        type="button"
                        role="radio"
                        aria-checked={marks[s.id] === st}
                        onClick={() => setMarks((m) => ({ ...m, [s.id]: st }))}
                        className={cn(
                          "h-8 rounded-md border px-2.5 text-xs font-semibold transition-colors",
                          "focus-visible:ring-[3px] focus-visible:ring-ring/40 focus-visible:outline-none",
                          marks[s.id] === st ? statusStyle[st] : "bg-card hover:bg-secondary",
                        )}
                      >
                        {a.status[st]}
                      </button>
                    ))}
                  </div>
                </li>
              ))}
            </ul>
            <div className="flex flex-wrap items-center justify-end gap-3">
              {left > 0 && (
                <span className="text-xs text-muted-foreground">{a.unmarkedLeft(left)}</span>
              )}
              <Button
                onClick={save}
                disabled={busy || Object.keys(marks).length === 0 || (q.data.saved && !changed)}
              >
                <Save /> {a.save}
              </Button>
            </div>
          </div>
        ))}
    </LoadState>
  );
}
