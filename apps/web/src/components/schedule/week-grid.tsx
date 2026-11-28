"use client";

import { useEffect, useState } from "react";
import { Plus } from "lucide-react";
import { DAYS, dayIndex, LESSONS, tashkentToday, type TimetableEntry } from "@toshbekov/shared";
import { t } from "@/i18n";
import { cn } from "@/lib/utils";

const s = t.scheduleApi;

/**
 * Haftalik jadval to'ri (haqiqiy ma'lumot). Desktop: dars × kun jadvali; mobil: kun tanlash + ro'yxat.
 * onEmpty / onEntry berilsa — kataklar bosiladigan (tahrirlash rejimi).
 */
export function WeekGrid({
  entries,
  detail,
  onEmpty,
  onEntry,
  highlightId,
}: {
  entries: TimetableEntry[];
  detail: (e: TimetableEntry) => string;
  onEmpty?: (day: number, lesson: number) => void;
  onEntry?: (e: TimetableEntry) => void;
  highlightId?: string | null;
}) {
  const [today, setToday] = useState<number | null>(null);
  const [day, setDay] = useState(0);
  useEffect(() => {
    const d = dayIndex(tashkentToday());
    setToday(d);
    if (d !== null) setDay(d);
  }, []);
  const at = (d: number, n: number) => entries.filter((e) => e.day === d && e.lesson === n);
  // Tahrirlash rejimida barcha 6 dars; ko'rishda — faqat darsi bor qatorlar
  const rows = LESSONS.filter((l) => onEmpty || entries.some((e) => e.lesson === l.n));

  const Cell = ({ d, n }: { d: number; n: number }) => {
    const list = at(d, n);
    if (!list.length)
      return onEmpty ? (
        <button
          type="button"
          onClick={() => onEmpty(d, n)}
          aria-label={`${s.addHere}: ${DAYS[d].name}, ${s.lesson(n)}`}
          className="group flex h-full min-h-14 w-full items-center justify-center rounded-md border border-dashed text-xs text-muted-foreground/70 hover:border-accent hover:text-accent focus-visible:ring-[3px] focus-visible:ring-ring/40 focus-visible:outline-none"
        >
          <Plus className="size-4 opacity-0 group-hover:opacity-100" aria-hidden />
          <span className="sr-only">{s.free}</span>
        </button>
      ) : (
        <p className="px-2.5 py-2 text-xs text-muted-foreground/70">{s.free}</p>
      );
    return (
      <div className="space-y-1">
        {list.map((e) => {
          const body = (
            <>
              <span className="block truncate text-sm font-semibold">{e.subject}</span>
              <span className="line-clamp-2 block text-xs text-muted-foreground">{detail(e)}</span>
            </>
          );
          const cls = cn(
            "block w-full rounded-md bg-surface-soft/40 px-2.5 py-2 text-left",
            highlightId === e.id && "ring-2 ring-destructive",
          );
          return onEntry ? (
            <button
              key={e.id}
              type="button"
              onClick={() => onEntry(e)}
              aria-label={`${s.edit}: ${DAYS[e.day].name}, ${s.lesson(e.lesson)}, ${e.subject}`}
              className={cn(
                cls,
                "hover:bg-surface-soft focus-visible:ring-[3px] focus-visible:ring-ring/40 focus-visible:outline-none",
              )}
            >
              {body}
            </button>
          ) : (
            <div key={e.id} className={cls}>
              {body}
            </div>
          );
        })}
      </div>
    );
  };

  return (
    <>
      {/* Mobil */}
      <div className="md:hidden">
        <div role="tablist" aria-label={s.day} className="grid grid-cols-6 gap-1">
          {DAYS.map((w, i) => (
            <button
              key={w.short}
              role="tab"
              type="button"
              aria-selected={day === i}
              onClick={() => setDay(i)}
              className={cn(
                "flex h-12 flex-col items-center justify-center rounded-md border text-sm font-semibold",
                "focus-visible:ring-[3px] focus-visible:ring-ring/40 focus-visible:outline-none",
                day === i ? "border-primary bg-primary text-primary-foreground" : "bg-card",
              )}
            >
              {w.short}
              {today === i && (
                <span
                  className={cn(
                    "text-[10px] font-medium",
                    day === i ? "opacity-80" : "text-accent",
                  )}
                >
                  {s.today}
                </span>
              )}
            </button>
          ))}
        </div>
        <ul className="mt-3 space-y-2">
          {rows.map((l) => (
            <li key={l.n} className="flex items-stretch gap-3 rounded-lg border bg-card p-2">
              <div className="w-14 shrink-0 py-1 text-center">
                <p className="text-sm font-bold">{s.lesson(l.n)}</p>
                <p className="text-[11px] text-muted-foreground tabular-nums">{l.start}</p>
              </div>
              <div className="min-w-0 flex-1">
                <Cell d={day} n={l.n} />
              </div>
            </li>
          ))}
        </ul>
      </div>

      {/* Planshet / desktop */}
      <div className="hidden overflow-x-auto md:block">
        <table className="w-full min-w-[760px] table-fixed border-separate border-spacing-1.5 text-sm">
          <thead>
            <tr>
              <th
                scope="col"
                className="w-24 text-left text-xs font-semibold text-muted-foreground"
              >
                <span className="sr-only">{s.lessonNo}</span>
              </th>
              {DAYS.map((w, i) => (
                <th
                  key={w.short}
                  scope="col"
                  className={cn(
                    "rounded-md py-1.5 text-center text-xs font-semibold",
                    today === i ? "bg-accent-soft text-accent" : "text-muted-foreground",
                  )}
                >
                  {w.name}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((l) => (
              <tr key={l.n}>
                <th scope="row" className="text-left align-top">
                  <p className="text-sm font-bold">{s.lesson(l.n)}</p>
                  <p className="text-xs font-normal text-muted-foreground tabular-nums">
                    {l.start}–{l.end}
                  </p>
                </th>
                {DAYS.map((w, d) => (
                  <td key={w.short} className="align-top">
                    <Cell d={d} n={l.n} />
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}
