"use client";

import Link from "next/link";
import {
  AlertTriangle,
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
import type { ReactNode } from "react";
import type {
  DashboardSummary,
  DormBoard,
  FinanceSummary,
  Paged,
  PaymentItem,
  SchoolReport,
} from "@toshbekov/shared";
import { Badge } from "@/components/ui/badge";

const sevVariant = { yuqori: "danger", orta: "warning", past: "info" } as const;
import { RevenueChart } from "@/components/charts/charts";
import { ReceiptLink } from "@/components/receipts/receipt-view";
import { LoadState } from "@/components/api/api-state";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { StatCard } from "@/components/ui/stat-card";
import { t } from "@/i18n";
import { useApi } from "@/lib/api";
import { formatMln, formatSom } from "@/lib/format";

const d = t.dashboardApi;
const c = d.cards;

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

/** Karta: sarlavha + "Ochish" havolasi; xato (masalan, 403) bo'lsa karta jim ko'rsatilmaydi */
function LinkCard({
  title,
  description,
  href,
  icon: Icon,
  children,
  className,
}: {
  title: string;
  description?: string;
  href: string;
  icon: LucideIcon;
  children: ReactNode;
  className?: string;
}) {
  return (
    <Card className={className}>
      <CardHeader
        title={
          <span className="inline-flex items-center gap-2">
            <Icon className="size-4 text-accent" aria-hidden /> {title}
          </span>
        }
        description={description}
        action={
          <Link
            href={href}
            className="inline-flex items-center gap-0.5 text-xs font-semibold text-accent hover:underline"
          >
            {c.open} <ChevronRight className="size-3.5" aria-hidden />
          </Link>
        }
      />
      <CardContent className="pt-3">{children}</CardContent>
    </Card>
  );
}

const mln = (n: number) => Math.round(n / 100_000) / 10;
const shortDate = (iso: string) => iso.slice(5, 10).split("-").reverse().join(".");

function ChartCard() {
  const q = useApi<FinanceSummary>("/api/finance/summary");
  return (
    <LinkCard
      title={c.chart}
      description={c.chartHint}
      href="/direktor/moliya"
      icon={TrendingUp}
      className="xl:col-span-2"
    >
      <LoadState loading={q.loading} error={q.error} empty={false} emptyTitle="" onRetry={q.reload}>
        {q.data && (
          <RevenueChart
            data={q.data.byMonth.map((m) => ({
              month: `${m.month.slice(5, 7)}.${m.month.slice(2, 4)}`,
              tushum: mln(m.collected),
              chiqim: mln(m.expenses),
            }))}
          />
        )}
      </LoadState>
    </LinkCard>
  );
}

function AlertsCard() {
  // AI Xodim: eng so'nggi kunlik hisobotdagi ogohlantirishlar (anomaliyalar)
  const q = useApi<{ items: SchoolReport[] }>("/api/reports?kind=kunlik");
  const last = q.data?.items[0];
  const items = last?.anomalies.slice(0, 5) ?? [];
  return (
    <LinkCard
      title={c.alerts}
      description={last ? c.alertsHint(last.period) : undefined}
      href="/direktor/ai-xodim"
      icon={Sparkles}
    >
      <LoadState
        loading={q.loading}
        error={q.error}
        empty={!!q.data && items.length === 0}
        emptyTitle={c.alertsEmpty}
        onRetry={q.reload}
      >
        <ul className="space-y-2">
          {items.map((a, i) => (
            <li key={i} className="flex items-start gap-2 text-sm">
              <AlertTriangle
                className={`mt-0.5 size-4 shrink-0 ${a.severity === "yuqori" ? "text-destructive" : "text-warning"}`}
                aria-hidden
              />
              <span className="min-w-0 flex-1">{a.text}</span>
              <Badge variant={sevVariant[a.severity]}>{t.status.alert[a.severity]}</Badge>
            </li>
          ))}
        </ul>
      </LoadState>
    </LinkCard>
  );
}

function DormCard() {
  const q = useApi<DormBoard>("/api/dorm/board");
  const x = q.data?.totals;
  return (
    <LinkCard title={c.dorm} href="/direktor/yotoqxona" icon={Moon}>
      <LoadState loading={q.loading} error={q.error} empty={false} emptyTitle="" onRetry={q.reload}>
        {x && (
          <dl className="grid grid-cols-2 gap-3">
            {(
              [
                [c.dormTotal, x.total, ""],
                [c.dormSlept, x.slept, "text-success"],
                [c.dormNotSlept, x.notSlept, x.notSlept > 0 ? "text-warning" : ""],
                [c.dormWoke, x.woke, "text-primary"],
              ] as const
            ).map(([k, n, cls]) => (
              <div key={k} className="rounded-md bg-muted/50 p-3">
                <dt className="text-xs text-muted-foreground">{k}</dt>
                <dd className={`text-xl font-bold tabular-nums ${cls}`}>{n}</dd>
              </div>
            ))}
          </dl>
        )}
      </LoadState>
    </LinkCard>
  );
}

function PaymentsCard() {
  const q = useApi<Paged<PaymentItem>>("/api/finance/payments?pageSize=5&page=1");
  return (
    <LinkCard title={c.payments} href="/direktor/moliya#tolovlar" icon={Receipt}>
      <LoadState
        loading={q.loading}
        error={q.error}
        empty={!!q.data && q.data.items.length === 0}
        emptyTitle={c.paymentsEmpty}
        onRetry={q.reload}
      >
        <ul className="divide-y">
          {q.data?.items.map((p) => (
            <li key={p.id} className="flex items-center justify-between gap-2 py-2">
              <div className="min-w-0">
                <p className="truncate text-sm font-semibold">{p.studentName}</p>
                <p className="text-xs text-muted-foreground">
                  {shortDate(p.paidAt)} · {t.financeApi.methods[p.method]}
                </p>
              </div>
              <div className="flex shrink-0 items-center">
                <span className="text-sm font-bold text-success tabular-nums">
                  +{formatSom(p.amount)}
                </span>
                <ReceiptLink
                  href={p.receiptId ? `/direktor/moliya/kvitansiya/${p.receiptId}` : null}
                  label={p.studentName}
                />
              </div>
            </li>
          ))}
        </ul>
      </LoadState>
    </LinkCard>
  );
}

/** Direktor bosh sahifasi: ko'rsatkichlar + tushum/chiqim, AI ogohlantirishlari, yotoqxona, oxirgi to'lovlar */
export function DirectorDashboard() {
  const q = useApi<DashboardSummary>("/api/dashboard/summary");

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
        <ChartCard />
        <AlertsCard />
        <DormCard />
        <PaymentsCard />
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
