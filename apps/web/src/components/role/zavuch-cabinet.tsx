"use client";

import { useState } from "react";
import { AcademicClasses, TeacherQuality } from "@/components/academic/academic-live";
import { AnalysisOverview } from "@/components/ai/analysis-live";
import { ScheduleExplorer } from "@/components/schedule/schedule-explorer";
import { TestsManager } from "@/components/tests/tests-live";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { t } from "@/i18n";
import { cn } from "@/lib/utils";
import { dashboard, students } from "@/mock/data";
import { attendanceByGrade, timetable } from "@/mock/schedule";
import { testsSummary } from "@/mock/tests";
import { CabinetSections } from "./cabinet-shell";

const atRisk = students.filter((s) => s.avgScore < 65).sort((a, b) => a.avgScore - b.avgScore);

function Bar({ value, warn }: { value: number; warn: boolean }) {
  return (
    <div className="h-2 rounded-full bg-muted">
      <div
        className={cn("h-2 rounded-full", warn ? "bg-warning" : "bg-primary")}
        style={{ width: `${value}%` }}
      />
    </div>
  );
}

const SECTION_HREFS = {
  home: "/zavuch",
  schedule: "/zavuch/jadval",
  attendance: "/zavuch/davomat",
  quality: "/zavuch/sifat",
  academic: "/zavuch/akademik",
};
export type ZavuchSection = keyof typeof SECTION_HREFS;

export function ZavuchCabinet({ section = "home" }: { section?: ZavuchSection }) {
  const [academicTab, setAcademicTab] = useState<"classes" | "tests" | "ai">("classes");
  const lowAttendance = attendanceByGrade.filter((a) => a.percent < 92);

  return (
    <CabinetSections active={section} hrefs={SECTION_HREFS}>
      {(active, go) => (
        <>
          {active === "home" && (
            <div className="space-y-4">
              <h1 className="text-xl font-bold text-primary">O&apos;quv ishlari</h1>
              <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
                {[
                  ["Bugungi davomat", `${String(dashboard.attendanceToday).replace(".", ",")}%`],
                  ["Haftalik darslar", String(timetable.length)],
                  ["O'rtacha test bali", String(testsSummary.avgScore)],
                  [t.cabinet.atRisk, String(atRisk.length)],
                ].map(([l, v]) => (
                  <Card key={l} className="p-4">
                    <p className="text-xs text-muted-foreground">{l}</p>
                    <p className="mt-1 text-2xl font-bold tabular-nums">{v}</p>
                  </Card>
                ))}
              </div>
              <div className="grid gap-4 lg:grid-cols-2">
                <Card>
                  <CardHeader
                    title={t.cabinet.attendanceControl}
                    description="Davomati 92% dan past sinflar"
                  />
                  <CardContent>
                    <ul className="space-y-3">
                      {lowAttendance.map((a) => (
                        <li key={a.grade}>
                          <div className="flex justify-between text-sm">
                            <span className="font-semibold">{a.grade}</span>
                            <span className="tabular-nums">{a.percent}%</span>
                          </div>
                          <div className="mt-1.5">
                            <Bar value={a.percent} warn />
                          </div>
                        </li>
                      ))}
                    </ul>
                    <button
                      type="button"
                      onClick={() => go("attendance")}
                      className="mt-4 text-sm font-medium text-accent hover:underline"
                    >
                      Barcha sinflar →
                    </button>
                  </CardContent>
                </Card>
                <Card>
                  <CardHeader title={t.cabinet.atRisk} description="Akademik yordam kerak" />
                  <CardContent className="px-0 pb-2">
                    <ul className="divide-y">
                      {atRisk.slice(0, 5).map((s) => (
                        <li
                          key={s.id}
                          className="flex items-center justify-between gap-3 px-5 py-2.5"
                        >
                          {/* Mobilda ism kesilmasin: sinf va fanlar — ikkinchi qatorda */}
                          <span className="min-w-0">
                            <span className="block truncate text-sm font-semibold">
                              {s.fullName}
                            </span>
                            <span className="block truncate text-xs text-muted-foreground">
                              {s.grade} · {s.subjects.join(" + ")}
                            </span>
                          </span>
                          <Badge variant="warning" className="shrink-0">
                            {s.avgScore}
                          </Badge>
                        </li>
                      ))}
                    </ul>
                  </CardContent>
                </Card>
              </div>
            </div>
          )}

          {active === "schedule" && <ScheduleExplorer />}

          {active === "attendance" && (
            <Card>
              <CardHeader
                title={t.cabinet.attendanceControl}
                description="Bugun, sinflar bo'yicha · 1-dars davomati yotoqxonaga ham o'tadi"
              />
              <CardContent className="px-0 pb-2">
                <ul className="divide-y">
                  {attendanceByGrade.map((a) => (
                    <li
                      key={a.grade}
                      className="grid grid-cols-[3.5rem_1fr_auto] items-center gap-3 px-5 py-3"
                    >
                      <span className="font-semibold">{a.grade}</span>
                      <Bar value={a.percent} warn={a.percent < 92} />
                      <span className="text-right text-sm tabular-nums">
                        {a.percent}%
                        <span className="block text-xs text-muted-foreground">
                          {a.late ? `${a.late} kechikdi` : "—"}
                        </span>
                      </span>
                    </li>
                  ))}
                </ul>
              </CardContent>
            </Card>
          )}

          {active === "quality" && <TeacherQuality />}

          {active === "academic" && (
            <div className="space-y-4">
              <div
                role="tablist"
                aria-label={t.cabinet.academic}
                className="flex gap-1.5 overflow-x-auto [scrollbar-width:none]"
              >
                {(
                  [
                    ["classes", t.cabinet.academic],
                    ["tests", t.cabinet.testsControl],
                    ["ai", t.cabinet.aiNoIq],
                  ] as const
                ).map(([k, l]) => (
                  <button
                    key={k}
                    role="tab"
                    aria-selected={academicTab === k}
                    onClick={() => setAcademicTab(k)}
                    className={cn(
                      "relative h-9 shrink-0 rounded-full border px-3 text-sm font-medium",
                      "focus-visible:ring-[3px] focus-visible:ring-ring/40 focus-visible:outline-none",
                      academicTab === k
                        ? "border-primary bg-primary text-primary-foreground"
                        : "bg-card hover:bg-secondary",
                    )}
                  >
                    {l}
                  </button>
                ))}
              </div>
              {academicTab === "classes" && <AcademicClasses />}
              {/* Testlar nazorati: ro'yxat va mavzular statistikasi (haqiqiy API) */}
              {academicTab === "tests" && <TestsManager />}
              {/* AI Markaz (IQ'siz): IQ va xulq-atvorni server o'zi yashiradi */}
              {academicTab === "ai" && <AnalysisOverview canAnalyze />}
            </div>
          )}
        </>
      )}
    </CabinetSections>
  );
}
