"use client";

import { type FormEvent, type ReactNode, useEffect, useState } from "react";
import Link from "next/link";
import {
  Archive,
  ArchiveRestore,
  ArrowLeft,
  BedDouble,
  BookOpen,
  CalendarCheck,
  Bot,
  ClipboardList,
  FileText,
  KeyRound,
  Pencil,
  Plus,
  Send,
  Sparkles,
  Trash2,
  User,
  Wallet,
} from "lucide-react";
import {
  MAX_PARENTS,
  MAX_SUBJECTS,
  type Paged,
  type ParentListItem,
  type Relation,
  type StudentDetail,
  type StudentAttendance,
  type StudentDorm,
  tashkentToday,
  type StudentFinance,
  type StudentLookups,
  type StudentTests,
  type TelegramCode,
  type TempCredentials,
  isPrimaryGrade,
  PERMISSIONS,
  type PaymentMethod,
  type Role,
} from "@toshbekov/shared";
import { FieldError, LoadState, useMutation } from "@/components/api/api-state";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { Input, Label, Select } from "@/components/ui/form";
import { Modal } from "@/components/ui/modal";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { t } from "@/i18n";
import { api, type ApiRequestError, useApi } from "@/lib/api";
import { formatSom, initials } from "@/lib/format";
import { cn } from "@/lib/utils";
import { statusBadge } from "@/components/attendance/attendance-roster";
import { CredentialsModal } from "../credentials-modal";
import { TelegramCodeModal } from "../parents-list";
import { TelegramUnlinkButton } from "@/components/telegram/telegram-unlink-button";
import { StudentForm } from "../student-editor";
import { PaymentBadge } from "../students-list";
import { PaymentDialog } from "@/components/finance/finance-page";
import { StudentAnalysisCard } from "@/components/ai/analysis-live";
import { StudentMentorConversations } from "@/components/ai/mentor-live";
import { useRole } from "@/lib/role";
import { ReceiptLink, receiptHref } from "@/components/receipts/receipt-view";

const s = t.studentsApi;
const at = t.attendanceApi;

/** Moduli hali yo'q bo'lim: mock emas, aniq "Tez orada" */
export function ComingSoon({ stage, icon = Sparkles }: { stage: number; icon?: typeof Sparkles }) {
  return <EmptyState icon={icon} title={s.soon} description={s.soonHint(stage)} />;
}

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div>
      <dt className="text-xs font-medium text-muted-foreground">{label}</dt>
      <dd className="mt-0.5 text-sm font-semibold">{children}</dd>
    </div>
  );
}

const monthLabel = (m: string) => {
  const [y, mm] = m.split("-");
  return `${mm}.${y}`;
};
const dateLabel = (iso: string) => iso.slice(0, 10).split("-").reverse().join(".");

/** Tab ma'lumotini yuklash: faqat tab ochilganda (ruxsat yo'q bo'lsa xato holati ko'rinadi) */
function TabData<T>({
  path,
  children,
  empty,
  emptyTitle,
  emptyHint,
}: {
  path: string;
  children: (d: T) => ReactNode;
  empty: (d: T) => boolean;
  emptyTitle: string;
  emptyHint?: string;
}) {
  const q = useApi<T>(path);
  return (
    <LoadState
      loading={q.loading}
      error={q.error}
      empty={!!q.data && empty(q.data)}
      emptyTitle={emptyTitle}
      emptyHint={emptyHint}
      onRetry={q.reload}
    >
      {q.data && children(q.data)}
    </LoadState>
  );
}

// --- Ota-onalar (Umumiy tabida) ---

function ParentsCard({
  student,
  manage,
  onChanged,
}: {
  student: StudentDetail;
  manage: boolean;
  onChanged: () => void;
}) {
  const { run, act, busy, fieldErrors, setFieldErrors } = useMutation();
  const [linking, setLinking] = useState(false);
  const [mode, setMode] = useState<"existing" | "new">("existing");
  const [search, setSearch] = useState("");
  const [parentId, setParentId] = useState("");
  const [relation, setRelation] = useState<Relation | "">("");
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [code, setCode] = useState<{ value: TelegramCode; name: string } | null>(null);
  const [cred, setCred] = useState<{ value: TempCredentials; name: string } | null>(null);
  // Ota-ona qidiruvi faqat bog'lash oynasi ochiq bo'lganda (xodim); ota-ona ko'rganda so'rov yo'q
  const candidates = useApi<Paged<ParentListItem>>(
    manage && linking
      ? `/api/parents?pageSize=50${search.trim() ? `&q=${encodeURIComponent(search.trim())}` : ""}`
      : "",
  );
  const full = student.parents.length >= MAX_PARENTS;

  useEffect(() => {
    if (linking) {
      setMode("existing");
      setParentId("");
      setRelation("");
      setName("");
      setPhone("");
      setSearch("");
      setFieldErrors({});
    }
  }, [linking, setFieldErrors]);

  const link = async (e: FormEvent) => {
    e.preventDefault();
    let id = parentId;
    if (mode === "new") {
      const r = await run(
        () =>
          api<{ id: string }>("/api/parents", {
            method: "POST",
            body: { fullName: name, phone },
          }),
        t.api.created,
      );
      if (!r.ok || !r.data) return;
      id = r.data.id;
    }
    if (!id) {
      setFieldErrors({ parentId: s.pickParent });
      return;
    }
    const ok = await act(
      () =>
        api(`/api/students/${student.id}/parents`, {
          method: "POST",
          body: { parentId: id, relation: relation || undefined },
        }),
      s.linked,
    );
    if (ok) {
      setLinking(false);
      onChanged();
    }
  };

  return (
    <Card>
      <CardHeader
        title={s.parents}
        description={s.parentsHint}
        action={
          manage && (
            <Button
              size="sm"
              variant="outline"
              disabled={full}
              title={full ? s.maxParents : undefined}
              onClick={() => setLinking(true)}
            >
              <Plus /> {s.linkParent}
            </Button>
          )
        }
      />
      <CardContent>
        {student.parents.length === 0 ? (
          <p className="text-sm text-muted-foreground">{s.noParents}</p>
        ) : (
          <ul className="divide-y">
            {student.parents.map((p) => (
              <li key={p.id} className="flex flex-wrap items-center gap-3 py-3">
                <span className="grid size-9 place-items-center rounded-full bg-surface-soft text-xs font-bold text-primary">
                  {initials(p.fullName)}
                </span>
                <div className="min-w-0 flex-1">
                  <p className="font-semibold">
                    {p.fullName}
                    {p.relation && (
                      <span className="ml-1.5 text-xs font-normal text-muted-foreground">
                        · {s.relations[p.relation as Relation] ?? p.relation}
                      </span>
                    )}
                  </p>
                  <p className="text-xs text-muted-foreground tabular-nums">{p.phone}</p>
                </div>
                <div className="ml-auto flex flex-wrap items-center justify-end gap-2">
                  <Badge variant={p.telegramLinked ? "success" : "default"}>
                    <Send className="size-3" aria-hidden />{" "}
                    {p.telegramLinked ? s.telegramYes : s.telegramNo}
                  </Badge>
                  {manage && p.telegramLinked && (
                    <TelegramUnlinkButton
                      endpoint={`/api/parents/${p.id}/telegram-unlink`}
                      name={p.fullName}
                      onDone={onChanged}
                    />
                  )}
                  {manage && !p.telegramLinked && (
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={busy}
                      aria-label={`${s.makeCode}: ${p.fullName}`}
                      onClick={async () => {
                        const r = await run(
                          () =>
                            api<TelegramCode>(`/api/parents/${p.id}/telegram-code`, {
                              method: "POST",
                              body: {},
                            }),
                          s.codeTitle,
                        );
                        if (r.ok && r.data) setCode({ value: r.data, name: p.fullName });
                      }}
                    >
                      <KeyRound /> {s.makeCode}
                    </Button>
                  )}
                  {manage && p.userId && (
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={busy}
                      aria-label={`${t.accounts.resetPassword}: ${p.fullName}`}
                      onClick={async () => {
                        const r = await run(
                          () =>
                            api<TempCredentials>(`/api/users/${p.userId}/reset-password`, {
                              method: "POST",
                              body: {},
                            }),
                          t.accounts.credTitle,
                        );
                        if (r.ok && r.data) setCred({ value: r.data, name: p.fullName });
                      }}
                    >
                      <KeyRound /> {t.accounts.resetPassword}
                    </Button>
                  )}
                  {manage && (
                    <Button
                      size="sm"
                      variant="ghost"
                      disabled={busy}
                      aria-label={`${s.unlink}: ${p.fullName}`}
                      onClick={async () => {
                        if (
                          await act(
                            () =>
                              api(`/api/students/${student.id}/parents/${p.id}`, {
                                method: "DELETE",
                              }),
                            s.unlinked,
                          )
                        )
                          onChanged();
                      }}
                    >
                      <Trash2 className="text-destructive" /> {s.unlink}
                    </Button>
                  )}
                </div>
              </li>
            ))}
          </ul>
        )}
      </CardContent>

      <Modal open={linking} onOpenChange={setLinking} title={s.linkParent}>
        <form onSubmit={link} className="space-y-4" noValidate>
          <div role="radiogroup" aria-label={s.linkParent} className="flex gap-2">
            {(["existing", "new"] as const).map((m) => (
              <Button
                key={m}
                type="button"
                role="radio"
                aria-checked={mode === m}
                variant={mode === m ? "default" : "outline"}
                size="sm"
                onClick={() => setMode(m)}
              >
                {m === "existing" ? s.linkExisting : s.newParent}
              </Button>
            ))}
          </div>
          {mode === "existing" ? (
            <div className="space-y-2">
              <Input
                aria-label={s.parentsSearch}
                placeholder={s.parentsSearch}
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
              <Select
                aria-label={s.pickParent}
                value={parentId}
                onChange={(e) => setParentId(e.target.value)}
              >
                <option value="">{s.pickParent}</option>
                {candidates.data?.items
                  .filter((c) => !student.parents.some((p) => p.id === c.id))
                  .map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.fullName} · {c.phone}
                    </option>
                  ))}
              </Select>
              <FieldError msg={fieldErrors.parentId} />
            </div>
          ) : (
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <Label htmlFor="lp-name">{s.fullName}</Label>
                <Input
                  id="lp-name"
                  className="mt-1"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                />
                <FieldError msg={fieldErrors.fullName} />
              </div>
              <div>
                <Label htmlFor="lp-phone">{s.phone}</Label>
                <Input
                  id="lp-phone"
                  className="mt-1"
                  inputMode="tel"
                  placeholder={s.phonePh}
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                />
                <FieldError msg={fieldErrors.phone} />
              </div>
            </div>
          )}
          <div>
            <Label htmlFor="lp-rel">{s.relation}</Label>
            <Select
              id="lp-rel"
              className="mt-1"
              value={relation}
              onChange={(e) => setRelation(e.target.value as Relation | "")}
            >
              <option value="">{s.none}</option>
              {(["ona", "ota", "vasiy"] as const).map((r) => (
                <option key={r} value={r}>
                  {s.relations[r]}
                </option>
              ))}
            </Select>
          </div>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setLinking(false)}>
              {s.cancel}
            </Button>
            <Button type="submit" disabled={busy}>
              {mode === "new" ? s.createParent : s.link}
            </Button>
          </div>
        </form>
      </Modal>
      <TelegramCodeModal
        code={code?.value ?? null}
        name={code?.name ?? ""}
        onClose={() => setCode(null)}
      />
      <CredentialsModal
        value={cred?.value ?? null}
        name={cred?.name ?? ""}
        onClose={() => setCred(null)}
      />
    </Card>
  );
}

// --- Fanlar tabi: aniq 2 ta; o'zgartirish — ikkala fanni birga (PUT) ---

function SubjectsTab({
  student,
  manage,
  onChanged,
}: {
  student: StudentDetail;
  manage: boolean;
  onChanged: () => void;
}) {
  const lookups = useApi<StudentLookups>(manage ? "/api/students/lookups" : "");
  const { act, busy } = useMutation();
  const [editing, setEditing] = useState(false);
  const [picked, setPicked] = useState<string[]>([]);
  const grade = lookups.data?.classes.find((c) => c.id === student.classId)?.grade;
  const options = (lookups.data?.subjects ?? []).filter(
    (x) =>
      grade !== undefined &&
      (x.group === "boshlangich") === isPrimaryGrade(grade) &&
      (x.active || picked.includes(x.id)),
  );
  const toggle = (id: string) =>
    setPicked((p) =>
      p.includes(id) ? p.filter((x) => x !== id) : p.length >= MAX_SUBJECTS ? p : [...p, id],
    );

  return (
    <Card>
      <CardHeader
        title={s.subjectsTitle}
        description={s.subjectsHint}
        action={
          manage &&
          !editing && (
            <Button
              size="sm"
              variant="outline"
              onClick={() => {
                setPicked(student.subjects.map((x) => x.id));
                setEditing(true);
              }}
            >
              <Pencil /> {s.changeSubjects}
            </Button>
          )
        }
      />
      <CardContent className="space-y-4">
        {editing ? (
          <div className="space-y-3">
            <p className="text-xs font-semibold text-muted-foreground tabular-nums">
              {t.accounts.pickedCount(picked.length)}
            </p>
            <ul className="grid gap-1.5 sm:grid-cols-2">
              {options.map((x) => {
                const on = picked.includes(x.id);
                return (
                  <li key={x.id}>
                    <button
                      type="button"
                      role="checkbox"
                      aria-checked={on}
                      disabled={!on && picked.length >= MAX_SUBJECTS}
                      onClick={() => toggle(x.id)}
                      className={cn(
                        "flex w-full items-center justify-between gap-2 rounded-md border px-3 py-2 text-left text-sm",
                        on ? "border-primary bg-primary/5 font-semibold" : "hover:bg-secondary",
                        !on && picked.length >= MAX_SUBJECTS && "cursor-not-allowed opacity-50",
                      )}
                    >
                      {x.name}
                      {x.price !== null && (
                        <span className="text-xs text-muted-foreground tabular-nums">
                          {formatSom(x.price)}
                        </span>
                      )}
                    </button>
                  </li>
                );
              })}
            </ul>
            <div className="flex flex-wrap items-center justify-end gap-2">
              {picked.length !== MAX_SUBJECTS && (
                <span className="mr-auto text-xs text-warning">{t.accounts.needTwo}</span>
              )}
              <Button variant="outline" onClick={() => setEditing(false)}>
                {s.cancel}
              </Button>
              <Button
                disabled={busy || picked.length !== MAX_SUBJECTS}
                onClick={async () => {
                  if (
                    await act(
                      () =>
                        api(`/api/students/${student.id}/subjects`, {
                          method: "PUT",
                          body: { subjectIds: picked },
                        }),
                      s.subjectsSaved,
                    )
                  ) {
                    setEditing(false);
                    onChanged();
                  }
                }}
              >
                {s.save}
              </Button>
            </div>
          </div>
        ) : (
          <ul className="grid gap-3 sm:grid-cols-2">
            {student.subjects.map((x, i) => (
              <li key={x.id} className="flex items-center gap-3 rounded-md border p-3">
                <BookOpen className="size-5 text-accent" aria-hidden />
                <div className="min-w-0 flex-1">
                  <p className="text-xs text-muted-foreground">{s.subjectSlot(i + 1)}</p>
                  <p className="font-semibold">{x.name}</p>
                  {x.price !== null && (
                    <p className="text-xs text-muted-foreground tabular-nums">
                      {formatSom(x.price)}
                    </p>
                  )}
                </div>
              </li>
            ))}
          </ul>
        )}
        {student.monthlyFee !== null && (
          <p className="text-sm">
            {s.monthlyFee}:{" "}
            <strong className="tabular-nums">{formatSom(student.monthlyFee)}</strong>
          </p>
        )}
      </CardContent>
    </Card>
  );
}

/** Kirish (o'quvchining maktab login/paroli) — zavuch/direktor beradi */
function LoginCard({ student, onChanged }: { student: StudentDetail; onChanged: () => void }) {
  const { run, busy } = useMutation();
  const [cred, setCred] = useState<TempCredentials | null>(null);
  return (
    <Card>
      <CardHeader title={t.accounts.credentials} description={t.accounts.credHint} />
      <CardContent className="flex flex-wrap items-center gap-3">
        <span className="font-mono text-sm">{student.login ?? "—"}</span>
        <Button
          size="sm"
          variant="outline"
          className="ml-auto"
          disabled={busy}
          onClick={async () => {
            const r = await run(
              () =>
                api<TempCredentials>(`/api/students/${student.id}/credentials`, {
                  method: "POST",
                  body: {},
                }),
              t.accounts.credTitle,
            );
            if (r.ok && r.data) {
              setCred(r.data);
              onChanged();
            }
          }}
        >
          <KeyRound /> {student.login ? t.accounts.resetPassword : t.accounts.giveLogin}
        </Button>
      </CardContent>
      <CredentialsModal value={cred} name={student.fullName} onClose={() => setCred(null)} />
    </Card>
  );
}

// --- Moliya / Yotoqxona / Testlar tablari (haqiqiy ma'lumot, o'qish) ---

/** O'quvchining oylik to'lov kuni: hamma ko'radi, buxgalter va direktor o'zgartiradi */
function DueDayRow({
  studentId,
  dueDay,
  effective,
  canEdit,
  onSaved,
}: {
  studentId: string;
  dueDay: number | null;
  effective: number;
  canEdit: boolean;
  onSaved: () => void;
}) {
  const pf = t.payFlow;
  const m = useMutation();
  const [editing, setEditing] = useState(false);
  const [value, setValue] = useState(dueDay === null ? "" : String(dueDay));
  return (
    <Card className="flex flex-wrap items-center gap-3 p-4">
      <div className="min-w-0 flex-1">
        <p className="text-xs text-muted-foreground">{pf.dueDay}</p>
        <p className="font-semibold">{pf.dueDayValue(effective, dueDay !== null)}</p>
      </div>
      {canEdit &&
        (editing ? (
          <div className="flex flex-wrap items-center gap-2">
            <Select
              aria-label={pf.dueDay}
              className="w-40"
              value={value}
              onChange={(e) => setValue(e.target.value)}
            >
              <option value="">{pf.dueDayDefault}</option>
              {Array.from({ length: 28 }, (_, i) => i + 1).map((n) => (
                <option key={n} value={n}>
                  {pf.dueDayOption(n)}
                </option>
              ))}
            </Select>
            <Button
              size="sm"
              disabled={m.busy}
              onClick={async () => {
                if (
                  await m.act(
                    () =>
                      api(`/api/students/${studentId}/payment-due-day`, {
                        method: "PUT",
                        body: { day: value === "" ? null : Number(value) },
                      }),
                    pf.dueDaySaved,
                  )
                ) {
                  setEditing(false);
                  onSaved();
                }
              }}
            >
              {t.studentsApi.save}
            </Button>
            <Button size="sm" variant="ghost" onClick={() => setEditing(false)}>
              {t.studentsApi.cancel}
            </Button>
          </div>
        ) : (
          <Button
            size="sm"
            variant="outline"
            onClick={() => {
              setValue(dueDay === null ? "" : String(dueDay));
              setEditing(true);
            }}
          >
            <Pencil /> {pf.dueDayEdit}
          </Button>
        ))}
    </Card>
  );
}

export function FinanceTab({ id, fullName }: { id: string; fullName?: string }) {
  const q = useApi<StudentFinance>(`/api/students/${id}/finance`);
  const role = useRole();
  // To'lov kiritish — faqat moliya bo'limiga to'liq huquqli rollar (direktor, buxgalter)
  const canPay = !!role && PERMISSIONS.finance[role as Role] === "full";
  const [paying, setPaying] = useState(false);
  const d = q.data;
  return (
    <LoadState
      loading={q.loading}
      error={q.error}
      empty={!!d && d.months.length === 0 && d.payments.length === 0 && !canPay}
      emptyTitle={s.noFinance}
      emptyHint={s.noFinanceHint}
      onRetry={q.reload}
    >
      {d && (
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <Card className="p-4">
              <p className="text-xs text-muted-foreground">{s.monthlyFee}</p>
              <p className="mt-1 text-xl font-bold tabular-nums">{formatSom(d.monthlyFee)}</p>
            </Card>
            <Card className="p-4">
              <p className="text-xs text-muted-foreground">{s.debt}</p>
              <p
                className={cn(
                  "mt-1 text-xl font-bold tabular-nums",
                  d.debt > 0 ? "text-destructive" : "text-success",
                )}
              >
                {formatSom(d.debt)}
              </p>
            </Card>
          </div>
          <DueDayRow
            studentId={id}
            dueDay={d.dueDay}
            effective={d.effectiveDueDay}
            canEdit={canPay}
            onSaved={q.reload}
          />
          {canPay && (
            <Button onClick={() => setPaying(true)}>
              <Plus /> {t.financeApi.addPayment}
            </Button>
          )}
          <Card>
            <CardHeader title={s.months} description={t.financeApi.parent.due} />
            <CardContent>
              {d.months.length === 0 ? (
                <p className="text-sm text-muted-foreground">{t.financeApi.parent.empty}</p>
              ) : (
                <ul className="divide-y">
                  {d.months.map((m) => (
                    <li key={m.month} className="flex items-center justify-between gap-3 py-2.5">
                      <span className="font-medium tabular-nums">{monthLabel(m.month)}</span>
                      <span className="text-right text-sm text-muted-foreground tabular-nums">
                        <span className="whitespace-nowrap">{formatSom(m.paid)}</span> /{" "}
                        <span className="whitespace-nowrap">{formatSom(m.planned)}</span>
                      </span>
                      <PaymentBadge value={m.status} />
                    </li>
                  ))}
                </ul>
              )}
            </CardContent>
          </Card>
          <Card>
            <CardHeader title={s.payments} />
            <CardContent>
              {d.payments.length === 0 ? (
                <p className="text-sm text-muted-foreground">—</p>
              ) : (
                <ul className="divide-y">
                  {d.payments.map((p) => (
                    <li key={p.id} className="flex items-center justify-between gap-3 py-2.5">
                      <span className="min-w-0">
                        <span className="block text-sm tabular-nums">{dateLabel(p.paidAt)}</span>
                        <span className="block text-xs text-muted-foreground">
                          {monthLabel(p.month)} ·{" "}
                          {t.financeApi.methods[p.method as PaymentMethod] ?? p.method}
                        </span>
                      </span>
                      <span className="flex shrink-0 items-center gap-1">
                        <span className="font-semibold whitespace-nowrap tabular-nums">
                          {formatSom(p.amount)}
                        </span>
                        <ReceiptLink
                          href={p.receiptId ? receiptHref(role, p.receiptId) : null}
                          label={dateLabel(p.paidAt)}
                        />
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </CardContent>
          </Card>
          {canPay && (
            <PaymentDialog
              open={paying}
              onOpenChange={setPaying}
              student={{ id, fullName: fullName ?? "", monthlyFee: d.monthlyFee }}
              onSaved={() => {
                setPaying(false);
                void q.reload();
              }}
            />
          )}
        </div>
      )}
    </LoadState>
  );
}

/** Yotoqxona: smena yozuvi D kuni → "darsga tushish" D+1 kuni ertalab */
const nextDay = (d: string) => {
  const x = new Date(`${d}T00:00:00Z`);
  x.setUTCDate(x.getUTCDate() + 1);
  return x.toISOString().slice(0, 10);
};

/** "Darsga tushish" — qo'lda (zaxira; 1-dars davomati bo'lmasa). Faqat yotoqxona huquqi borlar */
function DormLessonForm({ studentId, onSaved }: { studentId: string; onSaved: () => void }) {
  const { act, busy, fieldErrors } = useMutation();
  const [date, setDate] = useState("");
  const [time, setTime] = useState("08:00");
  useEffect(() => setDate(tashkentToday()), []);
  return (
    <Card>
      <CardHeader title={at.setManual} description={at.manualHint} />
      <CardContent>
        <form
          className="flex flex-wrap items-end gap-3"
          onSubmit={async (e) => {
            e.preventDefault();
            if (
              await act(
                () => api("/api/dorm/lesson", { method: "PUT", body: { studentId, date, time } }),
                at.manualSaved,
              )
            )
              onSaved();
          }}
        >
          <div>
            <Label htmlFor="dl-date" className="block">
              {at.date}
            </Label>
            <Input
              id="dl-date"
              type="date"
              className="mt-1 w-44"
              max={tashkentToday()}
              value={date}
              onChange={(e) => setDate(e.target.value)}
            />
            <FieldError msg={fieldErrors.date} />
          </div>
          <div>
            <Label htmlFor="dl-time" className="block">
              {at.time}
            </Label>
            <Input
              id="dl-time"
              type="time"
              className="mt-1 w-32"
              value={time}
              onChange={(e) => setTime(e.target.value)}
            />
            <FieldError msg={fieldErrors.time} />
          </div>
          <Button type="submit" disabled={busy}>
            {at.save}
          </Button>
        </form>
      </CardContent>
    </Card>
  );
}

export function DormTab({ id, manage }: { id: string; manage: boolean }) {
  const [version, setVersion] = useState(0);
  return (
    <TabData<StudentDorm>
      key={version}
      path={`/api/students/${id}/dorm`}
      empty={(d) => !d.room}
      emptyTitle={s.notInDorm}
    >
      {(d) => (
        <div className="space-y-4">
          {d.room && (
            <Card className="flex items-center gap-3 p-4">
              <BedDouble className="size-6 text-accent" aria-hidden />
              <div>
                <p className="font-semibold">
                  {s.room}: {d.room.number}
                </p>
                <p className="text-xs text-muted-foreground">
                  {s.floor(d.room.floor)} · {s.group[d.room.group]}
                </p>
              </div>
            </Card>
          )}
          {d.logs.length === 0 ? (
            <EmptyState icon={BedDouble} title={s.noDormLogs} description={s.noDormLogsHint} />
          ) : (
            <Card>
              <CardHeader title={s.dormLogs} />
              <CardContent>
                <ul className="divide-y">
                  {d.logs.map((l) => (
                    <li key={l.id} className="flex flex-wrap items-center gap-x-4 gap-y-1 py-2.5">
                      <span className="w-20 tabular-nums">{dateLabel(l.date)}</span>
                      <span className="min-w-0 flex-1 text-xs text-muted-foreground">
                        {l.sleep && l.wake ? s.sleepWake(l.sleep, l.wake) : ""}
                        {l.lesson && (
                          <span className="block text-foreground">
                            {at.lessonArrive} ({dateLabel(nextDay(l.date)).slice(0, 5)}):{" "}
                            <strong className="tabular-nums">{l.lesson}</strong>{" "}
                            <span className="text-muted-foreground">
                              · {l.lessonSource === "davomat" ? at.fromAttendance : at.manual}
                            </span>
                          </span>
                        )}
                      </span>
                      <Badge variant={l.status === "uxlamadi" ? "danger" : "info"}>
                        {s.dormStatus[l.status as keyof typeof s.dormStatus] ?? l.status}
                      </Badge>
                    </li>
                  ))}
                </ul>
              </CardContent>
            </Card>
          )}
          {manage && d.room && (
            <DormLessonForm studentId={id} onSaved={() => setVersion((v) => v + 1)} />
          )}
        </div>
      )}
    </TabData>
  );
}

function AttendanceTab({ id }: { id: string }) {
  return (
    <TabData<StudentAttendance>
      path={`/api/students/${id}/attendance`}
      empty={(d) => d.records.length === 0}
      emptyTitle={at.noRecords}
    >
      {(d) => (
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
            <Card className="p-4">
              <p className="text-xs text-muted-foreground">
                {at.percent} · {at.last4}
              </p>
              <p className="mt-1 text-xl font-bold tabular-nums">
                {d.percent === null ? "—" : `${String(d.percent).replace(".", ",")}%`}
              </p>
            </Card>
            {(["keldi", "kechikdi", "kelmadi", "sababli"] as const).map((k) => (
              <Card key={k} className="p-4">
                <p className="text-xs text-muted-foreground">{at.status[k]}</p>
                <p className="mt-1 text-xl font-bold tabular-nums">{d.counts[k]}</p>
              </Card>
            ))}
          </div>
          <Card>
            <CardContent className="pt-5">
              <ul className="divide-y">
                {d.records.map((r) => (
                  <li
                    key={`${r.date}|${r.lesson}|${r.subject}`}
                    className="flex items-center justify-between gap-3 py-2.5"
                  >
                    <span className="w-20 tabular-nums">{dateLabel(r.date)}</span>
                    <span className="min-w-0 flex-1 text-sm">
                      {t.scheduleApi.lesson(r.lesson)} · {r.subject}
                    </span>
                    <Badge variant={statusBadge[r.status]}>{at.status[r.status]}</Badge>
                  </li>
                ))}
              </ul>
            </CardContent>
          </Card>
        </div>
      )}
    </TabData>
  );
}

export function TestsTab({ id }: { id: string }) {
  return (
    <TabData<StudentTests>
      path={`/api/students/${id}/tests`}
      empty={(d) => d.attempts.length === 0}
      emptyTitle={s.noTests}
      emptyHint={s.noTestsHint}
    >
      {(d) => (
        <div className="space-y-4">
          <Card className="p-4">
            <p className="text-xs text-muted-foreground">{s.average}</p>
            <p className="mt-1 text-xl font-bold tabular-nums">{d.average ?? "—"}</p>
          </Card>
          <Card>
            <CardContent className="pt-5">
              <ul className="divide-y">
                {d.attempts.map((a) => (
                  <li key={a.id} className="flex items-center justify-between gap-3 py-2.5">
                    <div className="min-w-0">
                      <p className="font-medium">
                        {a.subject} · {a.topic}
                      </p>
                      <p className="text-xs text-muted-foreground">
                        {a.title} · {dateLabel(a.submittedAt)} · {s.correct(a.correct, a.total)}
                      </p>
                    </div>
                    <Badge variant={a.score >= 85 ? "success" : a.score >= 65 ? "info" : "warning"}>
                      {s.score(a.score)}
                    </Badge>
                  </li>
                ))}
              </ul>
            </CardContent>
          </Card>
        </div>
      )}
    </TabData>
  );
}

// --- Profil ---

/**
 * O'quvchi profili (haqiqiy API).
 * - manage: direktor/admin — tahrirlash, arxivlash, fan va ota-onani boshqarish;
 * - aks holda (ota-ona) — faqat o'qish; API boshqa farzandga 404 qaytaradi.
 */
export function StudentProfile({
  id,
  manage,
  backHref,
}: {
  id: string;
  manage: boolean;
  backHref?: string;
}) {
  const q = useApi<StudentDetail>(`/api/students/${id}`);
  const { act, busy } = useMutation();
  const [editing, setEditing] = useState(false);
  const [askArchive, setAskArchive] = useState(false);
  const d = q.data;
  const role = useRole();
  // Moliya tabi faqat moliyani ko'radigan rollarga (direktor, buxgalter); psixolog, zavuch — yo'q
  const showFinance = !!role && PERMISSIONS.finance[role as Role] !== "none";

  const tabs = [
    { value: "umumiy", label: s.tabs.general, icon: User },
    { value: "fanlar", label: s.tabs.subjects, icon: BookOpen },
    ...(showFinance ? [{ value: "moliya", label: s.tabs.finance, icon: Wallet }] : []),
    { value: "yotoqxona", label: s.tabs.dorm, icon: BedDouble },
    { value: "testlar", label: s.tabs.tests, icon: ClipboardList },
    { value: "davomat", label: t.attendanceApi.childAttendance, icon: CalendarCheck },
    ...(manage
      ? [
          { value: "hisobot", label: s.tabs.report, icon: FileText },
          { value: "mentorlar", label: s.tabs.mentors, icon: Bot },
        ]
      : []),
  ];

  return (
    <div className="space-y-5">
      {backHref && (
        <Link
          href={backHref}
          className="inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground"
        >
          <ArrowLeft className="size-4" aria-hidden /> {s.back}
        </Link>
      )}
      <LoadState
        loading={q.loading && !d}
        error={q.error as ApiRequestError | null}
        empty={false}
        emptyTitle=""
        onRetry={q.reload}
      >
        {d && (
          <>
            <div className="flex flex-wrap items-center gap-4">
              <span className="grid size-14 place-items-center rounded-full bg-primary text-lg font-bold text-primary-foreground">
                {initials(d.fullName)}
              </span>
              <div className="min-w-0 flex-1">
                <h1 className="flex flex-wrap items-center gap-2 text-xl font-bold text-primary sm:text-2xl">
                  {d.fullName}
                  {d.archived && <Badge>{s.archivedBadge}</Badge>}
                </h1>
                <p className="text-sm text-muted-foreground">
                  {d.className ?? s.noClass} · {d.subjects.map((x) => x.name).join(" + ") || "—"}
                </p>
              </div>
              {manage && (
                <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto">
                  {!d.archived && (
                    <Button variant="outline" onClick={() => setEditing(true)}>
                      <Pencil /> {s.edit}
                    </Button>
                  )}
                  {d.archived ? (
                    <Button
                      variant="outline"
                      disabled={busy}
                      onClick={async () => {
                        if (
                          await act(
                            () => api(`/api/students/${id}/restore`, { method: "POST", body: {} }),
                            s.restoredOk,
                          )
                        )
                          void q.reload();
                      }}
                    >
                      <ArchiveRestore /> {s.restore}
                    </Button>
                  ) : askArchive ? (
                    <span className="flex flex-wrap items-center gap-2 text-sm">
                      <span className="text-muted-foreground">{s.archiveAsk}</span>
                      <Button
                        variant="destructive"
                        size="sm"
                        disabled={busy}
                        onClick={async () => {
                          setAskArchive(false);
                          if (
                            await act(
                              () =>
                                api(`/api/students/${id}/archive`, { method: "POST", body: {} }),
                              s.archivedOk,
                            )
                          )
                            void q.reload();
                        }}
                      >
                        {s.yes}
                      </Button>
                      <Button variant="outline" size="sm" onClick={() => setAskArchive(false)}>
                        {s.no}
                      </Button>
                    </span>
                  ) : (
                    <Button variant="outline" onClick={() => setAskArchive(true)}>
                      <Archive /> {s.archive}
                    </Button>
                  )}
                </div>
              )}
            </div>

            <Tabs defaultValue="umumiy">
              <TabsList aria-label={d.fullName}>
                {tabs.map(({ value, label, icon: Icon }) => (
                  <TabsTrigger key={value} value={value}>
                    <Icon className="size-4" aria-hidden /> {label}
                  </TabsTrigger>
                ))}
              </TabsList>
              <TabsContent value="umumiy">
                <div className="grid gap-4 lg:grid-cols-2">
                  <Card>
                    <CardHeader title={s.personal} />
                    <CardContent>
                      <dl className="grid grid-cols-2 gap-4">
                        <Field label={s.fullName}>{d.fullName}</Field>
                        <Field label={s.gender}>{s.genders[d.gender]}</Field>
                        <Field label={s.birthDate}>
                          {d.birthDate ? dateLabel(d.birthDate) : "—"}
                        </Field>
                        <Field label={s.class}>{d.className ?? "—"}</Field>
                        <Field label={s.enrolled}>{dateLabel(d.enrolledAt)}</Field>
                        <Field label={s.dormRoom}>{d.dormRoom ?? s.noDorm}</Field>
                      </dl>
                    </CardContent>
                  </Card>
                  <ParentsCard student={d} manage={manage && !d.archived} onChanged={q.reload} />
                  {manage && !d.archived && <LoginCard student={d} onChanged={q.reload} />}
                </div>
              </TabsContent>
              <TabsContent value="fanlar">
                <SubjectsTab student={d} manage={manage && !d.archived} onChanged={q.reload} />
              </TabsContent>
              {showFinance && (
                <TabsContent value="moliya">
                  <FinanceTab id={id} fullName={d?.fullName} />
                </TabsContent>
              )}
              <TabsContent value="yotoqxona">
                <DormTab id={id} manage={manage} />
              </TabsContent>
              <TabsContent value="davomat">
                <AttendanceTab id={id} />
              </TabsContent>
              <TabsContent value="testlar">
                <TestsTab id={id} />
              </TabsContent>
              {manage && (
                <>
                  <TabsContent value="hisobot">
                    <StudentAnalysisCard studentId={id} canAnalyze />
                  </TabsContent>
                  <TabsContent value="mentorlar">
                    <StudentMentorConversations studentId={id} />
                  </TabsContent>
                </>
              )}
            </Tabs>
            {manage && (
              <StudentForm
                open={editing}
                onOpenChange={setEditing}
                student={d}
                onSaved={() => void q.reload()}
              />
            )}
          </>
        )}
      </LoadState>
    </div>
  );
}
