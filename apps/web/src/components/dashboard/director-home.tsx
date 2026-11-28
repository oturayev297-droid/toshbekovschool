"use client";

import Link from "next/link";
import {
  BadgeDollarSign,
  BriefcaseBusiness,
  CalendarCheck,
  ChevronRight,
  GraduationCap,
  type LucideIcon,
  Moon,
  Receipt,
  Sparkles,
  TrendingUp,
  Wallet,
} from "lucide-react";
import type { DashboardSummary } from "@toshbekov/shared";
import { LoadState } from "@/components/api/api-state";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { StatCard } from "@/components/ui/stat-card";
import { t } from "@/i18n";
import { useApi } from "@/lib/api";
import { formatMln } from "@/lib/format";

const d = t.dashboardApi;

const monthName = (m: string) =>
  [
    "yanvar",
    "fevral",
    "mart",
    "aprel",
    "may",
    "iyun",
    "iyul",
    "avgust",
    "sentabr",
    "oktabr",
    "noyabr",
    "dekabr",
  ][Number(m.split("-")[1]) - 1] ?? m;

/** Moduli hali yo'q karta — mock emas, "Tez orada" */
function SoonCard({
  title,
  stage,
  icon: Icon,
}: {
  title: string;
  stage: number;
  icon: LucideIcon;
}) {
  return (
    <Card>
      <CardHeader title={title} />
      <CardContent>
        <div className="flex flex-col items-center justify-center rounded-md border border-dashed px-4 py-10 text-center">
          <Icon className="size-6 text-muted-foreground" aria-hidden />
          <p className="mt-2 font-semibold">{d.soon}</p>
          <p className="text-xs text-muted-foreground">{d.soonStage(stage)}</p>
        </div>
      </CardContent>
    </Card>
  );
}

/** Direktor bosh sahifasi: 4 ta karta haqiqiy (API), qolganlari "Tez orada" */
export function DirectorDashboard() {
  const q = useApi<DashboardSummary>("/api/dashboard/summary");
  const c = d.soonCards;

  return (
    <>
      <LoadState
        loading={q.loading && !q.data}
        error={q.error}
        empty={false}
        emptyTitle=""
        onRetry={q.reload}
      >
        {q.data && (
          <section
            aria-label="Asosiy ko'rsatkichlar"
            className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-5"
          >
            <StatCard
              label={d.students}
              value={String(q.data.students)}
              hint={d.studentsHint}
              icon={GraduationCap}
            />
            <StatCard
              label={d.attendance}
              value={
                q.data.attendanceToday.percent === null
                  ? "—"
                  : `${String(q.data.attendanceToday.percent).replace(".", ",")}%`
              }
              hint={d.attendanceHint(
                q.data.attendanceToday.lessonsMarked,
                q.data.attendanceToday.lessons,
              )}
              icon={CalendarCheck}
              tone="success"
            />
            <StatCard
              label={d.revenue}
              value={formatMln(q.data.revenueMonth)}
              hint={d.revenueHint(monthName(q.data.month))}
              icon={Wallet}
              tone="accent"
            />
            <StatCard
              label={d.debt}
              value={formatMln(q.data.debt.amount)}
              hint={d.debtHint(q.data.debt.students)}
              icon={BadgeDollarSign}
              tone="warning"
            />
            <StatCard
              label={d.staff}
              value={String(q.data.staff.total)}
              hint={d.staffHint(q.data.staff.teachers)}
              icon={BriefcaseBusiness}
            />
          </section>
        )}
      </LoadState>

      <div className="mt-6 grid gap-6 xl:grid-cols-3">
        <div className="xl:col-span-2">
          <SoonCard title={c.chart.title} stage={c.chart.stage} icon={TrendingUp} />
        </div>
        <SoonCard title={c.alerts.title} stage={c.alerts.stage} icon={Sparkles} />
        <SoonCard title={c.dorm.title} stage={c.dorm.stage} icon={Moon} />
        <SoonCard title={c.payments.title} stage={c.payments.stage} icon={Receipt} />
      </div>

      <Link
        href="/direktor/oquvchilar"
        className="mt-6 inline-flex items-center gap-1 text-sm font-semibold text-accent hover:underline"
      >
        {d.allStudents} <ChevronRight className="size-4" aria-hidden />
      </Link>
    </>
  );
}
