"use client";

import { useEffect, useState } from "react";
import { Banknote, Clock, Pencil, Plus, Trash2, Undo2, Users, Wallet } from "lucide-react";
import type {
  Payroll,
  PayrollRow,
  SalaryStatus,
  StaffListItem,
  StudentLookups,
  TeacherListItem,
} from "@toshbekov/shared";
import { LoadState, useMutation } from "@/components/api/api-state";
import { PageHeader } from "@/components/layout/page-header";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { type Column, DataTable, MobileRow } from "@/components/ui/data-table";
import { Input, Label, Select } from "@/components/ui/form";
import { HashTabs } from "@/components/ui/hash-tabs";
import { Modal } from "@/components/ui/modal";
import { StatCard } from "@/components/ui/stat-card";
import { TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { t } from "@/i18n";
import { api, useApi } from "@/lib/api";
import { formatMln, formatSom, initials } from "@/lib/format";
import { monthLabel } from "@/components/finance/finance-page";

const p = t.peopleApi;

const statusVariant: Record<SalaryStatus, "success" | "warning" | "danger"> = {
  tolandi: "success",
  kutilmoqda: "warning",
  kechikdi: "danger",
};
function SalaryBadge({ value }: { value: SalaryStatus }) {
  return <Badge variant={statusVariant[value]}>{p.salaryStatus[value]}</Badge>;
}

function Avatar({ name }: { name: string }) {
  return (
    <span className="grid size-8 shrink-0 place-items-center rounded-full bg-accent-soft text-xs font-bold text-accent">
      {initials(name)}
    </span>
  );
}

const thisMonth = () => new Date(Date.now() + 5 * 3600 * 1000).toISOString().slice(0, 7);

// ---------------- O'qituvchilar ----------------

export function TeachersPage() {
  const q = useApi<{ items: TeacherListItem[] }>("/api/teachers");
  const [edit, setEdit] = useState<TeacherListItem | "new" | null>(null);
  const [version, setVersion] = useState(0);
  const items = q.data?.items ?? [];
  const fund = items.reduce((a, x) => a + x.salary, 0);
  const lessons = items.reduce((a, x) => a + x.lessonsPerWeek, 0);
  const paid = items.filter((x) => x.salaryStatus === "tolandi").length;

  const columns: Column<TeacherListItem>[] = [
    {
      key: "n",
      header: p.col.name,
      cell: (x) => (
        <div className="flex items-center gap-3">
          <Avatar name={x.fullName} />
          <div>
            <p className="font-semibold">{x.fullName}</p>
            <p className="text-xs text-muted-foreground">{x.phone ?? "—"}</p>
          </div>
        </div>
      ),
    },
    {
      key: "s",
      header: p.col.subject,
      cell: (x) => (x.subject ? <Badge variant="accent">{x.subject}</Badge> : "—"),
    },
    {
      key: "c",
      header: p.teachers.classes,
      hideOnMobile: true,
      cell: (x) => (x.classes.length ? x.classes.join(", ") : "—"),
    },
    { key: "l", header: p.teachers.lessons, align: "right", cell: (x) => x.lessonsPerWeek },
    {
      key: "a",
      header: "",
      hideOnMobile: true,
      cell: (x) => (
        <span className="text-xs text-muted-foreground" title={p.teachers.accountHint}>
          {p.teachers.account[x.account ?? "none"]}
        </span>
      ),
    },
    {
      key: "o",
      header: p.col.salary,
      align: "right",
      cell: (x) => <span className="tabular-nums">{formatSom(x.salary)}</span>,
    },
    { key: "st", header: p.col.status, cell: (x) => <SalaryBadge value={x.salaryStatus} /> },
    {
      key: "e",
      header: "",
      align: "right",
      cell: (x) => (
        <Button
          variant="ghost"
          size="sm"
          aria-label={`${p.form.edit}: ${x.fullName}`}
          onClick={() => setEdit(x)}
        >
          <Pencil />
        </Button>
      ),
    },
  ];

  return (
    <>
      <PageHeader
        title={p.teachers.title}
        description={p.teachers.description}
        actions={
          <Button onClick={() => setEdit("new")}>
            <Plus /> {p.teachers.add}
          </Button>
        }
      />
      <section
        className="mb-6 grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4"
        aria-label={p.teachers.title}
      >
        <StatCard label={p.teachers.title} value={String(items.length)} icon={Users} />
        <StatCard label={p.teachers.lessons} value={String(lessons)} icon={Clock} tone="accent" />
        <StatCard
          label={p.stats.fund}
          value={formatMln(fund)}
          hint={p.stats.fundHint}
          icon={Wallet}
          tone="success"
        />
        <StatCard
          label={p.stats.paid}
          value={`${paid} / ${items.length}`}
          icon={Banknote}
          tone="warning"
        />
      </section>

      <HashTabs defaultValue="royxat">
        <TabsList aria-label={p.teachers.title}>
          <TabsTrigger value="royxat">{p.tabs.list}</TabsTrigger>
          <TabsTrigger value="oyliklar">{p.tabs.payroll}</TabsTrigger>
        </TabsList>
        <TabsContent value="royxat">
          <Card>
            <CardHeader title={p.tabs.list} description={p.teachers.count(items.length)} />
            <CardContent className="px-0 pb-2">
              <LoadState
                loading={q.loading}
                error={q.error}
                empty={items.length === 0}
                emptyTitle={p.teachers.empty}
                emptyHint={p.teachers.emptyHint}
                onRetry={q.reload}
              >
                <DataTable
                  rows={items}
                  columns={columns}
                  mobileCard={(x) => (
                    <button type="button" className="w-full text-left" onClick={() => setEdit(x)}>
                      <MobileRow
                        leading={<Avatar name={x.fullName} />}
                        title={x.fullName}
                        subtitle={`${x.subject ?? "—"} · ${x.lessonsPerWeek} · ${formatSom(x.salary)}`}
                        trailing={<SalaryBadge value={x.salaryStatus} />}
                      />
                    </button>
                  )}
                />
              </LoadState>
            </CardContent>
          </Card>
        </TabsContent>
        <TabsContent value="oyliklar">
          <PayrollCard key={version} kind="teacher" onChanged={() => void q.reload()} />
        </TabsContent>
      </HashTabs>

      <TeacherDialog
        value={edit}
        onClose={() => setEdit(null)}
        onSaved={() => {
          setEdit(null);
          void q.reload();
          setVersion((v) => v + 1);
        }}
      />
    </>
  );
}

function TeacherDialog({
  value,
  onClose,
  onSaved,
}: {
  value: TeacherListItem | "new" | null;
  onClose: () => void;
  onSaved: () => void;
}) {
  const lookups = useApi<StudentLookups>(value ? "/api/students/lookups" : "");
  const isNew = value === "new";
  const cur = value && value !== "new" ? value : null;
  const [form, setForm] = useState({ fullName: "", phone: "", subjectId: "", salary: "" });
  const m = useMutation();
  useEffect(() => {
    if (!value) return;
    setForm({
      fullName: cur?.fullName ?? "",
      phone: cur?.phone ?? "",
      subjectId: cur?.subjectId ?? "",
      salary: cur ? String(cur.salary) : "",
    });
    m.setFieldErrors({});
  }, [value]);
  const err = m.fieldErrors;
  const set = (k: keyof typeof form) => (e: { target: { value: string } }) =>
    setForm((f) => ({ ...f, [k]: e.target.value }));

  return (
    <Modal
      open={!!value}
      onOpenChange={(o) => !o && onClose()}
      title={isNew ? p.form.addTeacher : p.form.editTeacher}
      description={p.teachers.accountHint}
    >
      <form
        className="space-y-4 overflow-y-auto px-5 py-4"
        onSubmit={async (e) => {
          e.preventDefault();
          const body = {
            fullName: form.fullName,
            phone: form.phone,
            subjectId: form.subjectId || null,
            salary: Number(form.salary.replace(/\s/g, "") || 0),
          };
          const ok = await m.act(
            () =>
              isNew
                ? api("/api/teachers", { method: "POST", body })
                : api(`/api/teachers/${cur!.id}`, { method: "PATCH", body }),
            p.form.saved,
          );
          if (ok) onSaved();
        }}
      >
        <Field id="t-name" label={p.form.fullName} error={err.fullName}>
          <Input id="t-name" value={form.fullName} onChange={set("fullName")} required />
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field id="t-phone" label={p.form.phone} error={err.phone}>
            <Input
              id="t-phone"
              inputMode="tel"
              placeholder="+998 90 123 45 67"
              value={form.phone}
              onChange={set("phone")}
            />
          </Field>
          <Field id="t-subject" label={p.form.subject} error={err.subjectId}>
            <Select id="t-subject" value={form.subjectId} onChange={set("subjectId")}>
              <option value="">{p.form.noSubject}</option>
              {(lookups.data?.subjects ?? []).map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </Select>
          </Field>
        </div>
        <Field id="t-salary" label={p.form.salary} error={err.salary}>
          <Input
            id="t-salary"
            inputMode="numeric"
            className="tabular-nums"
            value={form.salary}
            onChange={(e) =>
              setForm((f) => ({ ...f, salary: e.target.value.replace(/[^\d\s]/g, "") }))
            }
            required
          />
        </Field>
        {cur && <SalaryHistoryList path={`/api/teachers/${cur.id}/salaries`} />}
        <FormButtons busy={m.busy} onCancel={onClose} />
      </form>
    </Modal>
  );
}

// ---------------- Xodimlar ----------------

export function StaffPage() {
  const q = useApi<{ items: StaffListItem[] }>("/api/staff");
  const [edit, setEdit] = useState<StaffListItem | "new" | null>(null);
  const [removing, setRemoving] = useState<StaffListItem | null>(null);
  const [version, setVersion] = useState(0);
  const rm = useMutation();
  const items = q.data?.items ?? [];
  const fund = items.reduce((a, x) => a + x.salary, 0);
  const paid = items.filter((x) => x.salaryStatus === "tolandi").length;
  const departments = new Set(items.map((x) => x.department)).size;

  const columns: Column<StaffListItem>[] = [
    {
      key: "n",
      header: p.col.name,
      cell: (x) => (
        <div className="flex items-center gap-3">
          <Avatar name={x.fullName} />
          <div>
            <p className="font-semibold">{x.fullName}</p>
            <p className="text-xs text-muted-foreground">{x.phone ?? "—"}</p>
          </div>
        </div>
      ),
    },
    { key: "p", header: p.col.position, cell: (x) => x.position },
    { key: "d", header: p.col.department, hideOnMobile: true, cell: (x) => x.department },
    { key: "s", header: p.col.shift, hideOnMobile: true, cell: (x) => x.shift ?? "—" },
    {
      key: "o",
      header: p.col.salary,
      align: "right",
      cell: (x) => <span className="tabular-nums">{formatSom(x.salary)}</span>,
    },
    { key: "st", header: p.col.status, cell: (x) => <SalaryBadge value={x.salaryStatus} /> },
    {
      key: "e",
      header: "",
      align: "right",
      cell: (x) => (
        <div className="flex justify-end">
          <Button
            variant="ghost"
            size="sm"
            aria-label={`${p.form.edit}: ${x.fullName}`}
            onClick={() => setEdit(x)}
          >
            <Pencil />
          </Button>
          <Button
            variant="ghost"
            size="sm"
            aria-label={`${p.staff.removeTitle}: ${x.fullName}`}
            onClick={() => setRemoving(x)}
          >
            <Trash2 />
          </Button>
        </div>
      ),
    },
  ];

  return (
    <>
      <PageHeader
        title={p.staff.title}
        description={p.staff.description}
        actions={
          <Button onClick={() => setEdit("new")}>
            <Plus /> {p.staff.add}
          </Button>
        }
      />
      <section
        className="mb-6 grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4"
        aria-label={p.staff.title}
      >
        <StatCard label={p.staff.title} value={String(items.length)} icon={Users} />
        <StatCard label={p.col.department} value={String(departments)} icon={Clock} tone="accent" />
        <StatCard
          label={p.stats.fund}
          value={formatMln(fund)}
          hint={p.stats.fundHint}
          icon={Wallet}
          tone="success"
        />
        <StatCard
          label={p.stats.paid}
          value={`${paid} / ${items.length}`}
          icon={Banknote}
          tone="warning"
        />
      </section>

      <HashTabs defaultValue="royxat">
        <TabsList aria-label={p.staff.title}>
          <TabsTrigger value="royxat">{p.tabs.list}</TabsTrigger>
          <TabsTrigger value="oyliklar">{p.tabs.payroll}</TabsTrigger>
        </TabsList>
        <TabsContent value="royxat">
          <Card>
            <CardHeader title={p.tabs.list} description={p.staff.count(items.length)} />
            <CardContent className="px-0 pb-2">
              <LoadState
                loading={q.loading}
                error={q.error}
                empty={items.length === 0}
                emptyTitle={p.staff.empty}
                emptyHint={p.staff.emptyHint}
                onRetry={q.reload}
              >
                <DataTable
                  rows={items}
                  columns={columns}
                  mobileCard={(x) => (
                    <button type="button" className="w-full text-left" onClick={() => setEdit(x)}>
                      <MobileRow
                        leading={<Avatar name={x.fullName} />}
                        title={x.fullName}
                        subtitle={`${x.position} · ${formatSom(x.salary)}`}
                        trailing={<SalaryBadge value={x.salaryStatus} />}
                      />
                    </button>
                  )}
                />
              </LoadState>
            </CardContent>
          </Card>
        </TabsContent>
        <TabsContent value="oyliklar">
          <PayrollCard key={version} kind="staff" onChanged={() => void q.reload()} />
        </TabsContent>
      </HashTabs>

      <StaffDialog
        value={edit}
        onClose={() => setEdit(null)}
        onSaved={() => {
          setEdit(null);
          void q.reload();
          setVersion((v) => v + 1);
        }}
      />
      <Modal
        open={!!removing}
        onOpenChange={(o) => !o && setRemoving(null)}
        title={p.staff.removeTitle}
        description={removing ? p.staff.removeConfirm(removing.fullName) : undefined}
      >
        <div className="flex justify-end gap-2 px-5 py-4">
          <Button variant="outline" onClick={() => setRemoving(null)}>
            {t.common.cancel}
          </Button>
          <Button
            variant="destructive"
            disabled={rm.busy}
            onClick={async () => {
              if (!removing) return;
              const ok = await rm.act(
                () => api(`/api/staff/${removing.id}`, { method: "DELETE" }),
                p.staff.removed,
              );
              setRemoving(null);
              if (ok) void q.reload();
            }}
          >
            <Trash2 /> {p.staff.removeTitle}
          </Button>
        </div>
      </Modal>
    </>
  );
}

function StaffDialog({
  value,
  onClose,
  onSaved,
}: {
  value: StaffListItem | "new" | null;
  onClose: () => void;
  onSaved: () => void;
}) {
  const isNew = value === "new";
  const cur = value && value !== "new" ? value : null;
  const empty = { fullName: "", phone: "", position: "", department: "", shift: "", salary: "" };
  const [form, setForm] = useState(empty);
  const m = useMutation();
  useEffect(() => {
    if (!value) return;
    setForm(
      cur
        ? {
            fullName: cur.fullName,
            phone: cur.phone ?? "",
            position: cur.position,
            department: cur.department,
            shift: cur.shift ?? "",
            salary: String(cur.salary),
          }
        : empty,
    );
    m.setFieldErrors({});
  }, [value]);
  const err = m.fieldErrors;
  const set = (k: keyof typeof form) => (e: { target: { value: string } }) =>
    setForm((f) => ({ ...f, [k]: e.target.value }));

  return (
    <Modal
      open={!!value}
      onOpenChange={(o) => !o && onClose()}
      title={isNew ? p.form.addStaff : p.form.editStaff}
    >
      <form
        className="space-y-4 overflow-y-auto px-5 py-4"
        onSubmit={async (e) => {
          e.preventDefault();
          const body = { ...form, salary: Number(form.salary.replace(/\s/g, "") || 0) };
          const ok = await m.act(
            () =>
              isNew
                ? api("/api/staff", { method: "POST", body })
                : api(`/api/staff/${cur!.id}`, { method: "PATCH", body }),
            p.form.saved,
          );
          if (ok) onSaved();
        }}
      >
        <Field id="s-name" label={p.form.fullName} error={err.fullName}>
          <Input id="s-name" value={form.fullName} onChange={set("fullName")} required />
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field id="s-pos" label={p.form.position} error={err.position}>
            <Input id="s-pos" value={form.position} onChange={set("position")} required />
          </Field>
          <Field id="s-dep" label={p.form.department} error={err.department}>
            <Input id="s-dep" value={form.department} onChange={set("department")} required />
          </Field>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <Field id="s-shift" label={p.form.shift} error={err.shift}>
            <Input id="s-shift" value={form.shift} onChange={set("shift")} />
          </Field>
          <Field id="s-phone" label={p.form.phone} error={err.phone}>
            <Input
              id="s-phone"
              inputMode="tel"
              placeholder="+998 90 123 45 67"
              value={form.phone}
              onChange={set("phone")}
            />
          </Field>
        </div>
        <Field id="s-salary" label={p.form.salary} error={err.salary}>
          <Input
            id="s-salary"
            inputMode="numeric"
            className="tabular-nums"
            value={form.salary}
            onChange={(e) =>
              setForm((f) => ({ ...f, salary: e.target.value.replace(/[^\d\s]/g, "") }))
            }
            required
          />
        </Field>
        {cur && <SalaryHistoryList path={`/api/staff/${cur.id}/salaries`} />}
        <FormButtons busy={m.busy} onCancel={onClose} />
      </form>
    </Modal>
  );
}

// ---------------- Umumiy ----------------

function Field({
  id,
  label,
  error,
  children,
}: {
  id: string;
  label: string;
  error?: string;
  children: React.ReactNode;
}) {
  return (
    <div>
      <Label htmlFor={id}>{label}</Label>
      <div className="mt-1.5">{children}</div>
      {error && <p className="mt-1 text-xs text-destructive">{error}</p>}
    </div>
  );
}

function FormButtons({ busy, onCancel }: { busy: boolean; onCancel: () => void }) {
  return (
    <div className="flex justify-end gap-2 pt-1">
      <Button type="button" variant="outline" onClick={onCancel}>
        {t.common.cancel}
      </Button>
      <Button type="submit" disabled={busy}>
        {t.common.save}
      </Button>
    </div>
  );
}

function SalaryHistoryList({ path }: { path: string }) {
  const q = useApi<{ items: { id: string; month: string; amount: number }[] }>(path);
  return (
    <div className="rounded-md border p-3">
      <p className="text-xs font-semibold text-muted-foreground">{p.payroll.history}</p>
      {q.data && q.data.items.length === 0 ? (
        <p className="mt-1 text-sm text-muted-foreground">{p.payroll.noHistory}</p>
      ) : (
        <ul className="mt-1 divide-y text-sm">
          {(q.data?.items ?? []).slice(0, 6).map((x) => (
            <li key={x.id} className="flex justify-between py-1.5">
              <span className="tabular-nums">{monthLabel(x.month)}</span>
              <span className="font-semibold tabular-nums">{formatSom(x.amount)}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/** Oyliklar vedomosti (tanlangan oy): to'lash va bekor qilish */
export function PayrollCard({
  kind,
  onChanged,
}: {
  kind?: "teacher" | "staff";
  onChanged?: () => void;
}) {
  const [month, setMonth] = useState(thisMonth());
  const q = useApi<Payroll>(`/api/salaries?month=${month}`);
  const [paying, setPaying] = useState<PayrollRow | null>(null);
  const [cancelling, setCancelling] = useState<PayrollRow | null>(null);
  const [amount, setAmount] = useState("");
  const m = useMutation();
  const rows = (q.data?.rows ?? []).filter((r) => !kind || r.kind === kind);
  const total = rows.reduce((a, r) => a + r.salary, 0);
  const paidSum = rows.reduce((a, r) => a + (r.paid?.amount ?? 0), 0);
  const done = () => {
    void q.reload();
    onChanged?.();
  };

  const columns: Column<PayrollRow>[] = [
    {
      key: "n",
      header: p.col.name,
      cell: (r) => <span className="font-semibold">{r.fullName}</span>,
    },
    { key: "r", header: p.col.role, hideOnMobile: true, cell: (r) => r.role },
    {
      key: "s",
      header: p.col.salary,
      align: "right",
      cell: (r) => <span className="tabular-nums">{formatSom(r.salary)}</span>,
    },
    {
      key: "p",
      header: p.col.paid,
      align: "right",
      cell: (r) =>
        r.paid ? (
          <span className="font-semibold text-success tabular-nums">
            {formatSom(r.paid.amount)}
          </span>
        ) : (
          "—"
        ),
    },
    { key: "st", header: p.col.status, cell: (r) => <SalaryBadge value={r.status} /> },
    { key: "a", header: "", align: "right", cell: (r) => <RowAction r={r} /> },
  ];

  function RowAction({ r }: { r: PayrollRow }) {
    return r.paid ? (
      <Button
        variant="ghost"
        size="sm"
        onClick={() => setCancelling(r)}
        aria-label={`${p.payroll.cancel}: ${r.fullName}`}
      >
        <Undo2 />
      </Button>
    ) : (
      <Button
        size="sm"
        onClick={() => {
          setAmount(String(r.salary));
          setPaying(r);
        }}
      >
        {p.payroll.pay}
      </Button>
    );
  }

  return (
    <Card>
      <CardHeader
        title={p.payroll.title}
        description={`${p.payroll.hint} · ${formatSom(paidSum)} / ${formatSom(total)}`}
        action={
          <div className="flex items-center gap-2">
            <Label htmlFor={`payroll-month-${kind ?? "all"}`} className="sr-only">
              {p.payroll.month}
            </Label>
            <Input
              id={`payroll-month-${kind ?? "all"}`}
              type="month"
              value={month}
              max={thisMonth()}
              onChange={(e) => e.target.value && setMonth(e.target.value)}
              className="w-40"
            />
          </div>
        }
      />
      <CardContent className="px-0 pb-2">
        <LoadState
          loading={q.loading}
          error={q.error}
          empty={rows.length === 0}
          emptyTitle={p.payroll.empty}
          emptyHint={p.payroll.emptyHint}
          onRetry={q.reload}
        >
          <DataTable
            rows={rows}
            columns={columns}
            mobileCard={(r) => (
              <MobileRow
                title={r.fullName}
                subtitle={`${r.role} · ${formatSom(r.salary)}`}
                trailing={
                  <div className="flex items-center gap-2">
                    <SalaryBadge value={r.status} />
                    <RowAction r={r} />
                  </div>
                }
              />
            )}
          />
        </LoadState>
      </CardContent>

      <Modal
        open={!!paying}
        onOpenChange={(o) => !o && setPaying(null)}
        title={p.payroll.payTitle}
        description={paying ? p.payroll.payDesc(paying.fullName, monthLabel(month)) : undefined}
      >
        <form
          className="space-y-4 px-5 py-4"
          onSubmit={async (e) => {
            e.preventDefault();
            if (!paying) return;
            const body = {
              [paying.kind === "teacher" ? "teacherId" : "staffId"]: paying.personId,
              month,
              amount: Number(amount.replace(/\s/g, "")),
            };
            const ok = await m.act(
              () => api("/api/salaries", { method: "POST", body }),
              p.payroll.paidOk,
            );
            if (ok) {
              setPaying(null);
              done();
            }
          }}
        >
          <div>
            <Label htmlFor="pay-salary">{p.payroll.amount}</Label>
            <Input
              id="pay-salary"
              inputMode="numeric"
              className="mt-1.5 tabular-nums"
              value={amount}
              onChange={(e) => setAmount(e.target.value.replace(/[^\d\s]/g, ""))}
              required
            />
            <p className="mt-1 text-xs text-muted-foreground">{p.payroll.amountHint}</p>
            {m.fieldErrors.amount && (
              <p className="mt-1 text-xs text-destructive">{m.fieldErrors.amount}</p>
            )}
          </div>
          <FormButtons busy={m.busy} onCancel={() => setPaying(null)} />
        </form>
      </Modal>

      <Modal
        open={!!cancelling}
        onOpenChange={(o) => !o && setCancelling(null)}
        title={p.payroll.cancelTitle}
        description={
          cancelling?.paid
            ? p.payroll.cancelConfirm(cancelling.fullName, formatSom(cancelling.paid.amount))
            : undefined
        }
      >
        <div className="flex justify-end gap-2 px-5 py-4">
          <Button variant="outline" onClick={() => setCancelling(null)}>
            {t.common.cancel}
          </Button>
          <Button
            variant="destructive"
            disabled={m.busy}
            onClick={async () => {
              if (!cancelling?.paid) return;
              const ok = await m.act(
                () => api(`/api/salaries/${cancelling.paid!.id}`, { method: "DELETE" }),
                p.payroll.cancelled,
              );
              setCancelling(null);
              if (ok) done();
            }}
          >
            <Undo2 /> {p.payroll.cancel}
          </Button>
        </div>
      </Modal>
    </Card>
  );
}
