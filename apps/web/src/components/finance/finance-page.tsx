"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  BadgeDollarSign,
  Banknote,
  CalendarClock,
  Plus,
  Trash2,
  TrendingDown,
  Wallet,
} from "lucide-react";
import {
  type PaymentClaimItem,
  type DebtorItem,
  type FinanceSummary,
  type MonthStatus,
  type Paged,
  PAYMENT_METHODS,
  type PaymentItem,
  type PaymentMethod,
  type PaymentSchedule,
  type StudentListItem,
} from "@toshbekov/shared";
import { CollectionChart } from "@/components/charts/charts";
import { LoadState, useMutation } from "@/components/api/api-state";
import { PageHeader } from "@/components/layout/page-header";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { type Column, DataTable, MobileRow } from "@/components/ui/data-table";
import { Input, Label, SearchInput, Select } from "@/components/ui/form";
import { HashTabs } from "@/components/ui/hash-tabs";
import { ClaimsReview } from "@/components/payments/claims-review";
import { PaymentDetailsEditor } from "@/components/payments/payment-details";
import { Modal } from "@/components/ui/modal";
import { StatCard } from "@/components/ui/stat-card";
import { TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { t } from "@/i18n";
import { api, useApi } from "@/lib/api";
import { formatMln, formatSom } from "@/lib/format";
import { cn } from "@/lib/utils";
import { useRole } from "@/lib/role";
import { ReceiptLink, receiptHref } from "@/components/receipts/receipt-view";
import { ExportButton } from "./export-dialog";

const f = t.financeApi;

/** "2026-11" → "11.2026" */
export const monthLabel = (m: string) => `${m.slice(5, 7)}.${m.slice(0, 4)}`;
const dateLabel = (iso: string) => iso.slice(0, 10).split("-").reverse().join(".");
const mln = (n: number) => Math.round(n / 100_000) / 10;

/** Toshkent vaqti bo'yicha bugun va joriy oy */
function tashkentNow() {
  const d = new Date(Date.now() + 5 * 3600 * 1000).toISOString();
  return { today: d.slice(0, 10), month: d.slice(0, 7) };
}

export const cellCls: Record<MonthStatus, string> = {
  tolangan: "bg-success-soft text-success",
  qisman: "bg-warning-soft text-warning",
  qarz: "bg-destructive-soft text-destructive",
  kutilmoqda: "bg-muted text-muted-foreground",
};

/** studentBase: o'quvchi profili manzili, masalan "/direktor/oquvchilar" */
export function FinancePage({ studentBase }: { studentBase: string }) {
  const studentHref = (id: string) => `${studentBase}/${id}`;
  const summary = useApi<FinanceSummary>("/api/finance/summary");
  const debtors = useApi<{ items: DebtorItem[]; total: number }>("/api/finance/debtors");
  // Ota-onalar yuborgan, tasdiq kutayotgan to'lovlar soni (tab nishoni)
  const pending = useApi<{ items: PaymentClaimItem[] }>("/api/payment-claims?status=kutilmoqda");
  const [open, setOpen] = useState(false);
  const [version, setVersion] = useState(0);
  const s = summary.data;

  const refresh = () => {
    void summary.reload();
    void debtors.reload();
    void pending.reload();
    setVersion((v) => v + 1);
  };

  const pct = s && s.expected > 0 ? Math.round((s.collected / s.expected) * 100) : 0;

  return (
    <>
      <PageHeader
        title={f.title}
        description={f.description(monthLabel(s?.month ?? tashkentNow().month))}
        actions={
          <div className="flex flex-wrap gap-2">
            <ExportButton defaultMonth={s?.month ?? tashkentNow().month} />
            <Button onClick={() => setOpen(true)}>
              <Plus /> {f.addPayment}
            </Button>
          </div>
        }
      />

      <section aria-label={f.title} className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
        <StatCard
          label={f.stats.expected}
          value={s ? formatMln(s.expected) : "—"}
          hint={s ? f.stats.expectedHint(s.students) : undefined}
          icon={CalendarClock}
        />
        <StatCard
          label={f.stats.collected}
          value={s ? formatMln(s.collected) : "—"}
          hint={s ? f.stats.collectedHint(pct) : undefined}
          hintTone="up"
          icon={Wallet}
          tone="success"
        />
        <StatCard
          label={f.stats.remaining}
          value={s ? formatMln(s.remaining) : "—"}
          hint={f.stats.remainingHint}
          icon={CalendarClock}
          tone="accent"
        />
        <StatCard
          label={f.stats.debt}
          value={s ? formatMln(s.debt) : "—"}
          hint={s ? f.stats.debtHint(s.debtors) : undefined}
          hintTone="down"
          icon={BadgeDollarSign}
          tone="danger"
        />
        <StatCard
          label={f.stats.expenses}
          value={s ? formatMln(s.expenses) : "—"}
          hint={f.stats.expensesHint}
          icon={TrendingDown}
          tone="accent"
        />
        <StatCard
          label={f.stats.profit}
          value={s ? formatMln(s.profit) : "—"}
          hint={f.stats.profitHint}
          hintTone={s && s.profit < 0 ? "down" : "up"}
          icon={Banknote}
        />
      </section>

      <HashTabs defaultValue="tushum" className="mt-6">
        <TabsList aria-label={f.title}>
          <TabsTrigger value="tushum">{f.tabs.overview}</TabsTrigger>
          <TabsTrigger value="qarzdorlar">
            {f.tabs.debtors}
            {debtors.data && debtors.data.items.length > 0 && (
              <Badge variant="danger">{debtors.data.items.length}</Badge>
            )}
          </TabsTrigger>
          <TabsTrigger value="jadval">{f.tabs.schedule}</TabsTrigger>
          <TabsTrigger value="tolovlar">{f.tabs.payments}</TabsTrigger>
          <TabsTrigger value="tasdiq">
            {t.payFlow.reviewTab}
            {pending.data && pending.data.items.length > 0 && (
              <Badge variant="warning">{pending.data.items.length}</Badge>
            )}
          </TabsTrigger>
          <TabsTrigger value="rekvizit">{t.payFlow.detailsTitle}</TabsTrigger>
        </TabsList>

        <TabsContent value="tushum">
          <div className="grid gap-6 xl:grid-cols-3">
            <Card className="xl:col-span-2">
              <CardHeader title={f.chartTitle} description={f.chartHint} />
              <CardContent className="pt-3">
                <LoadState
                  loading={summary.loading}
                  error={summary.error}
                  empty={false}
                  emptyTitle=""
                  onRetry={summary.reload}
                >
                  {s && (
                    <CollectionChart
                      labels={f.chart}
                      data={s.byMonth.map((m) => ({
                        month: monthLabel(m.month),
                        expected: mln(m.expected),
                        collected: mln(m.collected),
                        expenses: mln(m.expenses),
                      }))}
                    />
                  )}
                </LoadState>
              </CardContent>
            </Card>
            <Card>
              <CardHeader title={f.byMethod} description={s ? monthLabel(s.month) : undefined} />
              <CardContent>
                {s && (
                  <ul className="space-y-4">
                    {s.byMethod.map((m) => {
                      const share = s.collected ? Math.round((m.amount / s.collected) * 100) : 0;
                      return (
                        <li key={m.method}>
                          <div className="flex justify-between gap-3 text-sm">
                            <span>{f.methods[m.method]}</span>
                            <span className="font-semibold whitespace-nowrap tabular-nums">
                              {formatSom(m.amount)}
                            </span>
                          </div>
                          <div
                            className="mt-1.5 h-2 rounded-full bg-muted"
                            role="img"
                            aria-label={`${share}%`}
                          >
                            <div
                              className="h-2 rounded-full bg-primary"
                              style={{ width: `${share}%` }}
                            />
                          </div>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </CardContent>
            </Card>
          </div>
          <PaymentsCard
            key={`recent-${version}`}
            title={f.recent}
            pageSize={8}
            onChanged={refresh}
            studentHref={studentHref}
          />
        </TabsContent>

        <TabsContent value="qarzdorlar">
          <Card>
            <CardHeader title={f.debtorsTitle} description={f.debtorsHint} />
            <CardContent className="px-0 pb-2">
              <LoadState
                loading={debtors.loading}
                error={debtors.error}
                empty={(debtors.data?.items.length ?? 0) === 0}
                emptyTitle={f.noDebtors}
                emptyHint={f.noDebtorsHint}
                onRetry={debtors.reload}
              >
                <DataTable
                  rows={debtors.data?.items ?? []}
                  columns={debtorColumns(studentHref)}
                  mobileCard={(d) => (
                    <MobileRow
                      href={studentHref(d.id)}
                      title={d.fullName}
                      subtitle={`${d.className ?? "—"} · ${f.monthsCount(d.months)}`}
                      trailing={
                        <span className="text-sm font-bold text-destructive">
                          {formatSom(d.debt)}
                        </span>
                      }
                    />
                  )}
                />
              </LoadState>
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="jadval">
          <ScheduleCard key={`schedule-${version}`} studentHref={studentHref} />
        </TabsContent>

        <TabsContent value="tolovlar">
          <PaymentsCard
            key={`all-${version}`}
            title={f.tabs.payments}
            pageSize={20}
            searchable
            onChanged={refresh}
            studentHref={studentHref}
          />
        </TabsContent>

        <TabsContent value="tasdiq">
          <ClaimsReview onChanged={refresh} />
        </TabsContent>

        <TabsContent value="rekvizit">
          <PaymentDetailsEditor />
        </TabsContent>
      </HashTabs>

      <PaymentDialog
        open={open}
        onOpenChange={setOpen}
        onSaved={() => {
          setOpen(false);
          refresh();
        }}
      />
    </>
  );
}

const debtorColumns = (href: (id: string) => string): Column<DebtorItem>[] => [
  {
    key: "n",
    header: f.col.student,
    cell: (d) => (
      <Link href={href(d.id)} className="font-semibold hover:underline">
        {d.fullName}
      </Link>
    ),
  },
  { key: "c", header: f.col.class, cell: (d) => d.className ?? "—" },
  { key: "p", header: f.col.parentPhone, hideOnMobile: true, cell: (d) => d.parentPhone ?? "—" },
  {
    key: "m",
    header: f.col.months,
    cell: (d) => <span title={f.since(monthLabel(d.since))}>{f.monthsCount(d.months)}</span>,
  },
  {
    key: "f",
    header: f.col.fee,
    align: "right",
    hideOnMobile: true,
    cell: (d) => <span className="tabular-nums">{formatSom(d.monthlyFee)}</span>,
  },
  {
    key: "d",
    header: f.col.debt,
    align: "right",
    cell: (d) => (
      <span className="font-bold text-destructive tabular-nums">{formatSom(d.debt)}</span>
    ),
  },
];

function ScheduleCard({ studentHref }: { studentHref: (id: string) => string }) {
  const q = useApi<PaymentSchedule>("/api/finance/schedule");
  const months = q.data?.months ?? [];
  type Row = PaymentSchedule["rows"][number];
  const columns: Column<Row>[] = [
    {
      key: "n",
      header: f.col.student,
      cell: (r) => (
        <Link href={studentHref(r.id)} className="font-semibold hover:underline">
          {r.fullName}
        </Link>
      ),
    },
    { key: "c", header: f.col.class, cell: (r) => r.className ?? "—" },
    {
      key: "f",
      header: f.col.fee,
      align: "right",
      cell: (r) => <span className="tabular-nums">{formatSom(r.monthlyFee)}</span>,
    },
    ...months.map((m, i): Column<Row> => ({
      key: m,
      header: monthLabel(m),
      cell: (r) => <Cell status={r.cells[i].status} />,
    })),
  ];
  return (
    <Card>
      <CardHeader title={f.scheduleTitle} description={f.scheduleHint} />
      <CardContent className="px-0 pb-2">
        <LoadState
          loading={q.loading}
          error={q.error}
          empty={(q.data?.rows.length ?? 0) === 0}
          emptyTitle={f.noStudents}
          emptyHint={f.noStudentsHint}
          onRetry={q.reload}
        >
          <DataTable
            rows={q.data?.rows ?? []}
            columns={columns}
            mobileCard={(r) => (
              <div className="px-5 py-3">
                <div className="flex items-baseline justify-between gap-3">
                  <Link href={studentHref(r.id)} className="truncate text-sm font-semibold">
                    {r.fullName}
                  </Link>
                  <p className="text-xs whitespace-nowrap text-muted-foreground">
                    {formatSom(r.monthlyFee)}
                  </p>
                </div>
                <div className="mt-2 grid grid-cols-4 gap-1.5">
                  {r.cells.map((c) => (
                    <div
                      key={c.month}
                      className={cn(
                        "rounded-md px-1 py-1 text-center text-[11px] font-semibold",
                        cellCls[c.status],
                      )}
                    >
                      <span className="block opacity-80">{monthLabel(c.month).slice(0, 2)}</span>
                      {f.cell[c.status]}
                    </div>
                  ))}
                </div>
              </div>
            )}
          />
        </LoadState>
      </CardContent>
    </Card>
  );
}

function Cell({ status }: { status: MonthStatus }) {
  return (
    <span
      className={cn(
        "inline-flex rounded-full px-2.5 py-0.5 text-xs font-semibold whitespace-nowrap",
        cellCls[status],
      )}
    >
      {f.cell[status]}
    </span>
  );
}

function PaymentsCard({
  title,
  pageSize,
  searchable,
  onChanged,
  studentHref,
}: {
  title: string;
  pageSize: number;
  searchable?: boolean;
  onChanged: () => void;
  studentHref: (id: string) => string;
}) {
  const [query, setQuery] = useState("");
  const [debounced, setDebounced] = useState("");
  const [page, setPage] = useState(1);
  useEffect(() => {
    const id = setTimeout(() => {
      setDebounced(query.trim());
      setPage(1);
    }, 300);
    return () => clearTimeout(id);
  }, [query]);
  const path = `/api/finance/payments?pageSize=${pageSize}&page=${page}${
    debounced ? `&q=${encodeURIComponent(debounced)}` : ""
  }`;
  const q = useApi<Paged<PaymentItem>>(path);
  const [removing, setRemoving] = useState<PaymentItem | null>(null);
  const m = useMutation();
  const role = useRole();
  const receipt = (p: PaymentItem) => (p.receiptId ? receiptHref(role, p.receiptId) : null);
  const pages = q.data ? Math.max(1, Math.ceil(q.data.total / q.data.pageSize)) : 1;

  const columns: Column<PaymentItem>[] = [
    {
      key: "s",
      header: f.col.student,
      cell: (p) => (
        <Link href={studentHref(p.studentId)} className="font-semibold hover:underline">
          {p.studentName}
        </Link>
      ),
    },
    { key: "d", header: f.col.date, cell: (p) => dateLabel(p.paidAt) },
    { key: "mo", header: f.col.month, cell: (p) => monthLabel(p.month) },
    { key: "me", header: f.col.method, hideOnMobile: true, cell: (p) => f.methods[p.method] },
    { key: "b", header: f.col.by, hideOnMobile: true, cell: (p) => p.createdBy ?? "—" },
    {
      key: "a",
      header: f.col.amount,
      align: "right",
      cell: (p) => (
        <span className="font-semibold text-success tabular-nums">+{formatSom(p.amount)}</span>
      ),
    },
    {
      key: "x",
      header: "",
      align: "right",
      cell: (p) => (
        <div className="flex items-center justify-end gap-1">
          <ReceiptLink href={receipt(p)} label={p.studentName} />
          <Button
            variant="ghost"
            size="sm"
            aria-label={`${f.remove}: ${p.studentName}`}
            onClick={() => setRemoving(p)}
          >
            <Trash2 />
          </Button>
        </div>
      ),
    },
  ];

  return (
    <Card className="mt-6">
      <CardHeader title={title} />
      {searchable && (
        <div className="px-5 pb-3">
          <SearchInput
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={f.search}
            aria-label={f.search}
          />
        </div>
      )}
      <CardContent className="px-0 pb-2">
        <LoadState
          loading={q.loading}
          error={q.error}
          empty={(q.data?.items.length ?? 0) === 0}
          emptyTitle={f.noPayments}
          emptyHint={debounced ? undefined : f.noPaymentsHint}
          onRetry={q.reload}
        >
          <DataTable
            rows={q.data?.items ?? []}
            columns={columns}
            mobileCard={(p) => (
              <MobileRow
                title={p.studentName}
                subtitle={`${dateLabel(p.paidAt)} · ${monthLabel(p.month)} · ${f.methods[p.method]}`}
                trailing={
                  <div className="flex items-center gap-1">
                    <span className="text-sm font-bold text-success">+{formatSom(p.amount)}</span>
                    <ReceiptLink href={receipt(p)} label={p.studentName} />
                    <Button
                      variant="ghost"
                      size="sm"
                      aria-label={`${f.remove}: ${p.studentName}`}
                      onClick={() => setRemoving(p)}
                    >
                      <Trash2 />
                    </Button>
                  </div>
                }
              />
            )}
          />
        </LoadState>
        {searchable && pages > 1 && (
          <div className="flex items-center justify-end gap-2 px-5 pt-3">
            <Button
              variant="outline"
              size="sm"
              disabled={page <= 1}
              onClick={() => setPage((p) => p - 1)}
            >
              {t.common.prev}
            </Button>
            <span className="text-sm tabular-nums">
              {page} / {pages}
            </span>
            <Button
              variant="outline"
              size="sm"
              disabled={page >= pages}
              onClick={() => setPage((p) => p + 1)}
            >
              {t.common.next}
            </Button>
          </div>
        )}
      </CardContent>

      <Modal
        open={!!removing}
        onOpenChange={(o) => !o && setRemoving(null)}
        title={f.remove}
        description={
          removing ? f.removeConfirm(removing.studentName, formatSom(removing.amount)) : undefined
        }
      >
        <div className="flex justify-end gap-2 px-5 py-4">
          <Button variant="outline" onClick={() => setRemoving(null)}>
            {f.form.cancel}
          </Button>
          <Button
            variant="destructive"
            disabled={m.busy}
            onClick={async () => {
              if (!removing) return;
              const ok = await m.act(
                () => api(`/api/finance/payments/${removing.id}`, { method: "DELETE" }),
                f.removed,
              );
              if (ok) {
                setRemoving(null);
                onChanged();
              }
            }}
          >
            <Trash2 /> {f.remove}
          </Button>
        </div>
      </Modal>
    </Card>
  );
}

/** To'lov kiritish oynasi: o'quvchini qidirish → oy, summa (oylik to'lov bilan to'ldiriladi), usul */
export function PaymentDialog({
  open,
  onOpenChange,
  onSaved,
  student: fixed,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  onSaved: () => void;
  /** Profil sahifasidan: o'quvchi oldindan tanlangan */
  student?: { id: string; fullName: string; monthlyFee: number };
}) {
  const now = tashkentNow();
  const [query, setQuery] = useState("");
  const [picked, setPicked] = useState<{ id: string; fullName: string; monthlyFee: number } | null>(
    fixed ?? null,
  );
  const [month, setMonth] = useState(now.month);
  const [amount, setAmount] = useState("");
  const [method, setMethod] = useState<PaymentMethod>("naqd");
  const [paidAt, setPaidAt] = useState(now.today);
  const [note, setNote] = useState("");
  const m = useMutation();

  useEffect(() => {
    if (!open) return;
    const n = tashkentNow();
    setPicked(fixed ?? null);
    setQuery("");
    setMonth(n.month);
    setPaidAt(n.today);
    setAmount(fixed ? String(fixed.monthlyFee) : "");
    setMethod("naqd");
    setNote("");
    m.setFieldErrors({});
  }, [open, fixed?.id]);

  const search = query.trim().length >= 2 && !picked;
  const found = useApi<Paged<StudentListItem>>(
    search ? `/api/students?pageSize=8&q=${encodeURIComponent(query.trim())}` : "",
  );
  const options = useMemo(
    () => (found.data?.items ?? []).filter((s) => s.status === "faol" && !s.archived),
    [found.data],
  );
  const err = m.fieldErrors;

  return (
    <Modal
      open={open}
      onOpenChange={onOpenChange}
      title={f.form.title}
      description={f.form.description}
    >
      <form
        className="space-y-4 overflow-y-auto px-5 py-4"
        onSubmit={async (e) => {
          e.preventDefault();
          if (!picked) {
            m.setFieldErrors({ studentId: f.form.pickStudent });
            return;
          }
          const ok = await m.act(
            () =>
              api("/api/finance/payments", {
                method: "POST",
                body: {
                  studentId: picked.id,
                  month,
                  amount: Number(amount.replace(/\s/g, "")),
                  method,
                  paidAt,
                  note: note.trim() || undefined,
                },
              }),
            f.form.saved,
          );
          if (ok) onSaved();
        }}
      >
        <div>
          <Label htmlFor="pay-student">{f.form.student}</Label>
          {picked ? (
            <div className="mt-1.5 flex items-center justify-between gap-3 rounded-md border bg-muted/40 px-3 py-2">
              <div>
                <p className="text-sm font-semibold">{picked.fullName}</p>
                <p className="text-xs text-muted-foreground">
                  {f.form.fee(formatSom(picked.monthlyFee))}
                </p>
              </div>
              {!fixed && (
                <Button type="button" variant="ghost" size="sm" onClick={() => setPicked(null)}>
                  {t.common.change}
                </Button>
              )}
            </div>
          ) : (
            <>
              <Input
                id="pay-student"
                className="mt-1.5"
                value={query}
                autoComplete="off"
                placeholder={f.form.studentSearch}
                onChange={(e) => setQuery(e.target.value)}
                aria-invalid={!!err.studentId}
              />
              {search && (
                <ul className="mt-1 max-h-48 overflow-y-auto rounded-md border" role="listbox">
                  {found.loading ? (
                    <li className="px-3 py-2 text-sm text-muted-foreground">{t.api.loading}</li>
                  ) : options.length === 0 ? (
                    <li className="px-3 py-2 text-sm text-muted-foreground">{f.form.noMatch}</li>
                  ) : (
                    options.map((s) => (
                      <li key={s.id}>
                        <button
                          type="button"
                          role="option"
                          aria-selected={false}
                          className="flex w-full items-center justify-between gap-3 px-3 py-2 text-left text-sm hover:bg-muted"
                          onClick={() => {
                            // To'lov oynasi faqat moliya huquqli rollarda — narx doim keladi
                            const fee = s.monthlyFee ?? 0;
                            setPicked({ id: s.id, fullName: s.fullName, monthlyFee: fee });
                            setAmount(String(fee));
                          }}
                        >
                          <span className="font-medium">{s.fullName}</span>
                          <span className="text-xs text-muted-foreground">
                            {s.className ?? "—"} · {formatSom(s.monthlyFee ?? 0)}
                          </span>
                        </button>
                      </li>
                    ))
                  )}
                </ul>
              )}
            </>
          )}
          {err.studentId && <p className="mt-1 text-xs text-destructive">{err.studentId}</p>}
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <Label htmlFor="pay-month">{f.form.month}</Label>
            <Input
              id="pay-month"
              type="month"
              className="mt-1.5"
              value={month}
              onChange={(e) => setMonth(e.target.value)}
              aria-invalid={!!err.month}
              required
            />
            {err.month && <p className="mt-1 text-xs text-destructive">{err.month}</p>}
          </div>
          <div>
            <Label htmlFor="pay-date">{f.form.paidAt}</Label>
            <Input
              id="pay-date"
              type="date"
              className="mt-1.5"
              value={paidAt}
              max={now.today}
              onChange={(e) => setPaidAt(e.target.value)}
              aria-invalid={!!err.paidAt}
              required
            />
            {err.paidAt && <p className="mt-1 text-xs text-destructive">{err.paidAt}</p>}
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <Label htmlFor="pay-amount">{f.form.amount}</Label>
            <Input
              id="pay-amount"
              inputMode="numeric"
              className="mt-1.5 tabular-nums"
              value={amount}
              onChange={(e) => setAmount(e.target.value.replace(/[^\d\s]/g, ""))}
              aria-invalid={!!err.amount}
              required
            />
            {err.amount && <p className="mt-1 text-xs text-destructive">{err.amount}</p>}
          </div>
          <div>
            <Label htmlFor="pay-method">{f.form.method}</Label>
            <Select
              id="pay-method"
              className="mt-1.5"
              value={method}
              onChange={(e) => setMethod(e.target.value as PaymentMethod)}
            >
              {PAYMENT_METHODS.map((x) => (
                <option key={x} value={x}>
                  {f.methods[x]}
                </option>
              ))}
            </Select>
          </div>
        </div>

        <div>
          <Label htmlFor="pay-note">{f.form.note}</Label>
          <Input
            id="pay-note"
            className="mt-1.5"
            value={note}
            maxLength={200}
            onChange={(e) => setNote(e.target.value)}
          />
        </div>

        <div className="flex justify-end gap-2 pt-1">
          <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
            {f.form.cancel}
          </Button>
          <Button type="submit" disabled={m.busy}>
            {f.form.save}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
