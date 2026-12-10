"use client";

import { type FormEvent, type ReactNode, useEffect, useRef, useState } from "react";
import Link from "next/link";
import {
  AtSign,
  BadgeCheck,
  BookOpen,
  Clock,
  KeyRound,
  ListChecks,
  Pencil,
  Phone,
  School,
  Send,
  UserRound,
  Wallet,
} from "lucide-react";
import type { MyProfile, SalaryHistoryItem, TelegramCode, TeacherGroup } from "@toshbekov/shared";
import { FieldError, LoadState, useMutation } from "@/components/api/api-state";
import { monthLabel } from "@/components/finance/finance-page";
import { useParent } from "@/components/parent/parent-shell";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Input, Label } from "@/components/ui/form";
import { useToast } from "@/components/ui/toast";
import { t } from "@/i18n";
import { api, useApi } from "@/lib/api";
import { formatSom, initials } from "@/lib/format";
import { loadSession } from "@/lib/role";
import { TelegramUnlinkButton } from "@/components/telegram/telegram-unlink-button";
import {
  formatUntil,
  openTelegramWindow,
  TelegramCodeModal,
} from "@/components/telegram/telegram-link-modal";

const p = t.profile;

/** "2026-11-30T12:00:00Z" → "30.11.2026 17:00" (Toshkent vaqti) */
const dateTime = (iso: string | null) =>
  iso
    ? new Intl.DateTimeFormat("uz-UZ", {
        timeZone: "Asia/Tashkent",
        day: "2-digit",
        month: "2-digit",
        year: "numeric",
        hour: "2-digit",
        minute: "2-digit",
      })
        .format(new Date(iso))
        .replace(",", "")
    : p.none;

const date = (iso: string) =>
  new Intl.DateTimeFormat("uz-UZ", {
    timeZone: "Asia/Tashkent",
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  }).format(new Date(iso));

/** Profil ma'lumotini yuklaydi (faqat sessiya bilan) va bolalarga beradi */
function WithProfile({
  children,
  wide,
}: {
  children: (me: MyProfile, reload: () => void) => ReactNode;
  wide?: boolean;
}) {
  const q = useApi<MyProfile>("/api/auth/profile");
  return (
    <div className={wide ? "mx-auto max-w-4xl space-y-5" : "mx-auto max-w-3xl space-y-5"}>
      {!q.data && (
        <Card>
          <LoadState
            loading={q.loading}
            error={q.error}
            empty={false}
            emptyTitle=""
            onRetry={() => void q.reload()}
          >
            {null}
          </LoadState>
          {q.error?.status === 401 && (
            <p className="px-5 pb-5 text-xs text-muted-foreground">{p.devNote}</p>
          )}
        </Card>
      )}
      {q.data && children(q.data, () => void q.reload())}
    </div>
  );
}

function ProfileHead({ me, meta }: { me: MyProfile; meta?: string }) {
  return (
    <div className="flex items-center gap-4">
      <span className="grid size-14 shrink-0 place-items-center rounded-full bg-primary text-lg font-bold text-primary-foreground">
        {initials(me.fullName)}
      </span>
      <div className="min-w-0">
        <p className="text-xs font-semibold tracking-wide text-accent uppercase">{p.title}</p>
        <h1 className="truncate text-xl font-bold text-primary sm:text-2xl">{me.fullName}</h1>
        <p className="text-sm text-muted-foreground">
          {t.roles[me.role]}
          {meta ? ` · ${meta}` : ""}
        </p>
      </div>
    </div>
  );
}

/** Ism-familiyani tahrirlash (o'quvchidan tashqari hamma o'zi o'zgartiradi) */
function NameForm({ me, onDone }: { me: MyProfile; onDone: () => void }) {
  const [firstName, setFirst] = useState(me.firstName);
  const [lastName, setLast] = useState(me.lastName);
  const { run, busy, fieldErrors } = useMutation();

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const r = await run(
      () => api("/api/auth/profile", { method: "PATCH", body: { firstName, lastName } }),
      p.saved,
    );
    if (r.ok) {
      // Menyudagi ism ham yangilansin
      await loadSession(true);
      onDone();
    }
  };

  return (
    <form onSubmit={submit} className="grid gap-3 py-3 sm:grid-cols-2" noValidate>
      <div>
        <Label htmlFor="pf-first">{p.firstName}</Label>
        <Input
          id="pf-first"
          value={firstName}
          onChange={(e) => setFirst(e.target.value)}
          autoComplete="given-name"
          aria-invalid={!!fieldErrors.firstName}
          className="mt-1"
        />
        <FieldError msg={fieldErrors.firstName} />
      </div>
      <div>
        <Label htmlFor="pf-last">{p.lastName}</Label>
        <Input
          id="pf-last"
          value={lastName}
          onChange={(e) => setLast(e.target.value)}
          autoComplete="family-name"
          aria-invalid={!!fieldErrors.lastName}
          className="mt-1"
        />
        <FieldError msg={fieldErrors.lastName} />
      </div>
      <div className="flex gap-2 sm:col-span-2">
        <Button type="submit" size="sm" disabled={busy}>
          {p.save}
        </Button>
        <Button type="button" size="sm" variant="outline" onClick={onDone} disabled={busy}>
          {p.cancel}
        </Button>
      </div>
    </form>
  );
}

function Row({
  icon: Icon,
  label,
  children,
}: {
  icon: typeof Phone;
  label: string;
  children: ReactNode;
}) {
  return (
    <div className="flex items-center gap-3 py-3 text-sm">
      <Icon className="size-4 shrink-0 text-muted-foreground" aria-hidden />
      <dt className="w-28 shrink-0 text-muted-foreground">{label}</dt>
      <dd className="min-w-0 flex-1 font-medium break-words">{children}</dd>
    </div>
  );
}

/** Shaxsiy ma'lumotlar: barcha rollar uchun bir xil */
function PersonalCard({ me, reload }: { me: MyProfile; reload: () => void }) {
  const [editing, setEditing] = useState(false);
  return (
    <Card>
      <CardHeader
        title={p.personal}
        action={
          me.canEditName && !editing ? (
            <Button size="sm" variant="outline" onClick={() => setEditing(true)}>
              <Pencil /> {p.edit}
            </Button>
          ) : undefined
        }
      />
      <CardContent>
        {editing ? (
          <NameForm
            me={me}
            onDone={() => {
              setEditing(false);
              reload();
            }}
          />
        ) : (
          <dl className="divide-y">
            <Row icon={UserRound} label={p.fullName}>
              {me.fullName}
              {!me.canEditName && (
                <span className="block text-xs font-normal text-muted-foreground">
                  {p.nameLocked}
                </span>
              )}
            </Row>
            <Row icon={BadgeCheck} label={p.role}>
              {t.roles[me.role]}
            </Row>
            {me.phone && (
              <Row icon={Phone} label={p.phone}>
                {me.phone}
              </Row>
            )}
            {me.email && (
              <Row icon={AtSign} label={p.email}>
                {me.email}
              </Row>
            )}
            {me.login && (
              <Row icon={UserRound} label={p.login}>
                {me.login}
              </Row>
            )}
            <Row icon={Clock} label={p.lastLogin}>
              <span className="tabular-nums">{dateTime(me.lastLoginAt)}</span>
            </Row>
          </dl>
        )}
      </CardContent>
    </Card>
  );
}

/** Modal ochiq turganda ulanish holatini tekshirish oralig'i */
const LINK_POLL_MS = 3000;

/**
 * O'z Telegramini ulash (barcha rollar): bir martalik havola (10 daqiqa) + QR.
 * Oyna ochiq turganda holat tekshiriladi — botda «Start» bosilgach oyna o'zi yopiladi.
 */
function SelfTelegramLink({ me, onDone }: { me: MyProfile; onDone: () => void }) {
  const [code, setCode] = useState<TelegramCode | null>(null);
  const m = useMutation();
  const { push } = useToast();
  // Har renderda yangi funksiya — tekshiruv taymeri qayta boshlanmasligi uchun ref
  const done = useRef({ onDone, push });
  done.current = { onDone, push };

  useEffect(() => {
    if (!code) return;
    let alive = true;
    const until = Date.parse(code.expiresAt);
    const timer = setInterval(async () => {
      if (Date.now() > until) return clearInterval(timer);
      const prof = await api<MyProfile>("/api/auth/profile").catch(() => null);
      if (alive && prof?.telegramLinked) {
        clearInterval(timer);
        setCode(null);
        done.current.push({ kind: "success", title: t.telegramLink.linked });
        done.current.onDone();
      }
    }, LINK_POLL_MS);
    return () => {
      alive = false;
      clearInterval(timer);
    };
  }, [code]);

  return (
    <>
      <Button
        size="sm"
        variant="outline"
        disabled={m.busy}
        onClick={async () => {
          // Telegram oynasi bosish paytida ochiladi (brauzer bloklamasligi uchun)
          const win = openTelegramWindow();
          const res = await m.run(
            () => api<TelegramCode>("/api/auth/telegram/code", { method: "POST", body: {} }),
            t.telegramLink.ready,
          );
          win.go(res.ok && res.data ? res.data.link : null);
          if (res.ok && res.data) setCode(res.data);
        }}
      >
        <Send /> {t.telegramLink.connect}
      </Button>
      <TelegramCodeModal
        code={code}
        name={me.fullName}
        hint={code ? t.telegramLink.until(formatUntil(code.expiresAt)) : undefined}
        onClose={() => {
          setCode(null);
          onDone();
        }}
      />
    </>
  );
}

/** Parol va Telegram holati */
function SecurityCard({
  me,
  telegramHint = p.telegramHow,
  reload,
}: {
  me: MyProfile;
  telegramHint?: string;
  reload: () => void;
}) {
  return (
    <Card>
      <CardHeader title={p.security} />
      <CardContent>
        <dl className="divide-y">
          <Row icon={KeyRound} label={p.password}>
            <span className="flex flex-wrap items-center justify-between gap-2">
              <span>{me.hasPassword ? p.passwordSet : p.passwordNone}</span>
              <Button asChild size="sm" variant="outline">
                <Link href="/parol">{p.changePassword}</Link>
              </Button>
            </span>
          </Row>
          <Row icon={Send} label={p.telegram}>
            <span className="flex flex-wrap items-center gap-2">
              <Badge
                variant={me.telegramLinked ? "success" : "warning"}
                className="whitespace-normal"
              >
                {me.telegramLinked ? p.telegramYes : p.telegramNo}
              </Badge>
              {me.telegramLinked && (
                <TelegramUnlinkButton
                  endpoint="/api/auth/telegram/unlink"
                  name={me.fullName}
                  onDone={reload}
                />
              )}
              {!me.telegramLinked && <SelfTelegramLink me={me} onDone={reload} />}
            </span>
            {!me.telegramLinked && telegramHint && (
              <span className="mt-1 block text-xs font-normal text-muted-foreground">
                {telegramHint}
              </span>
            )}
          </Row>
        </dl>
      </CardContent>
    </Card>
  );
}

/** Xodimlar: direktor, zavuch, buxgalter, tarbiyachi, oshpaz, psixolog */
export function StaffProfile() {
  return (
    <WithProfile>
      {(me, reload) => (
        <>
          <ProfileHead me={me} />
          <PersonalCard me={me} reload={reload} />
          <SecurityCard me={me} reload={reload} />
        </>
      )}
    </WithProfile>
  );
}

export const DirectorProfile = StaffProfile;
export const ZavuchProfile = StaffProfile;

function TeacherWork({ subject }: { subject: string | null }) {
  const groups = useApi<{ items: TeacherGroup[] }>("/api/teacher/groups");
  const pay = useApi<{ salary: number | null; items: SalaryHistoryItem[] }>("/api/me/salaries");
  const items = groups.data?.items ?? [];
  return (
    <>
      <div className="grid gap-4 md:grid-cols-2">
        <Card>
          <CardHeader title={p.subject} />
          <CardContent className="text-sm">
            <p className="flex items-center gap-2 text-lg font-bold">
              <BookOpen className="size-5 text-accent" aria-hidden /> {subject ?? p.noSubject}
            </p>
          </CardContent>
        </Card>
        <Card className="p-4 sm:p-5">
          <p className="flex items-center gap-2 text-sm font-semibold">
            <Wallet className="size-4 text-accent" aria-hidden /> {p.salary}
          </p>
          <LoadState
            loading={pay.loading}
            error={pay.error}
            empty={false}
            emptyTitle=""
            onRetry={() => void pay.reload()}
          >
            <p className="mt-1 text-2xl font-bold tabular-nums">
              {pay.data?.salary != null ? formatSom(pay.data.salary) : p.salaryNone}
            </p>
          </LoadState>
        </Card>
      </div>
      <Card>
        <CardHeader title={p.groups} />
        <LoadState
          loading={groups.loading}
          error={groups.error}
          empty={items.length === 0}
          emptyTitle={p.noGroups}
          onRetry={() => void groups.reload()}
        >
          <CardContent className="flex flex-wrap gap-2">
            {items.map((g) => (
              <Badge key={`${g.classId}-${g.subject}`} variant="info" className="px-3 py-1 text-sm">
                {g.className} · {g.subject} · {p.perWeek(g.lessonsPerWeek)} ·{" "}
                {p.students(g.students.length)}
              </Badge>
            ))}
          </CardContent>
        </LoadState>
      </Card>
      <Card>
        <CardHeader title={p.salaryHistory} />
        <LoadState
          loading={pay.loading}
          error={pay.error}
          empty={(pay.data?.items.length ?? 0) === 0}
          emptyTitle={p.salaryEmpty}
          onRetry={() => void pay.reload()}
        >
          <CardContent>
            <ul className="divide-y">
              {(pay.data?.items ?? []).slice(0, 12).map((r) => (
                <li key={r.id} className="flex items-center justify-between gap-3 py-2.5">
                  <div>
                    <p className="text-sm font-semibold tabular-nums">{monthLabel(r.month)}</p>
                    <p className="text-xs text-muted-foreground">
                      {r.paidAt ? p.paidOn(date(r.paidAt)) : p.unpaid}
                    </p>
                  </div>
                  <div className="text-right">
                    <p className="text-sm font-bold tabular-nums">{formatSom(r.amount)}</p>
                    <Badge variant={r.paidAt ? "success" : "warning"}>
                      {r.paidAt ? p.paid : p.unpaid}
                    </Badge>
                  </div>
                </li>
              ))}
            </ul>
          </CardContent>
        </LoadState>
      </Card>
    </>
  );
}

export function TeacherProfile() {
  return (
    <WithProfile wide>
      {(me, reload) => (
        <>
          <ProfileHead me={me} meta={me.teacher?.subject ?? undefined} />
          <TeacherWork subject={me.teacher?.subject ?? null} />
          <PersonalCard me={me} reload={reload} />
          <SecurityCard me={me} reload={reload} />
        </>
      )}
    </WithProfile>
  );
}

export function StudentProfile() {
  return (
    <WithProfile>
      {(me, reload) => (
        <>
          <ProfileHead
            me={me}
            meta={
              me.student?.className
                ? `${me.student.className} ${p.className.toLowerCase()}`
                : undefined
            }
          />
          <Card>
            <CardHeader title={p.subjects} />
            <CardContent className="grid grid-cols-2 gap-3">
              {(me.student?.subjects ?? []).map((s) => (
                <div key={s} className="rounded-md bg-surface-soft/60 p-3">
                  <p className="font-semibold text-primary">{s}</p>
                </div>
              ))}
            </CardContent>
            <CardContent className="pt-0">
              <Button asChild size="sm" variant="outline">
                <Link href="/oquvchi/reja">
                  <ListChecks /> {p.planLink}
                </Link>
              </Button>
            </CardContent>
          </Card>
          <PersonalCard me={me} reload={reload} />
          <SecurityCard me={me} reload={reload} />
        </>
      )}
    </WithProfile>
  );
}

export function ParentProfile() {
  // Farzandlar — ota-ona kabineti qobig'idan (API: /api/me/children)
  const { children: kids } = useParent();
  return (
    <WithProfile>
      {(me, reload) => (
        <>
          <ProfileHead me={me} meta={me.phone ?? undefined} />
          <Card>
            <CardHeader title={p.children} />
            <CardContent>
              {kids.length === 0 ? (
                <p className="py-3 text-sm text-muted-foreground">{p.childrenEmpty}</p>
              ) : (
                <ul className="divide-y">
                  {kids.map((c) => (
                    <li key={c.id} className="flex items-center gap-3 py-3 text-sm">
                      <span className="grid size-9 shrink-0 place-items-center rounded-full bg-surface-soft text-xs font-bold text-primary">
                        {initials(c.fullName)}
                      </span>
                      <div className="min-w-0">
                        <p className="font-semibold">{c.fullName}</p>
                        <p className="flex items-center gap-1 text-xs text-muted-foreground">
                          <School className="size-3" aria-hidden />
                          {p.childMeta(c.className ?? p.none, c.subjects.join(" + "))}
                        </p>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </CardContent>
          </Card>
          <SecurityCard me={me} reload={reload} />
          <PersonalCard me={me} reload={reload} />
        </>
      )}
    </WithProfile>
  );
}
