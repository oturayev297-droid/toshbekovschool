"use client";

import { useRef, useState } from "react";
import {
  Award,
  BadgeCheck,
  CheckCircle2,
  Circle,
  Phone,
  Send,
  Target,
  Trophy,
  UserRound,
  Wallet,
} from "lucide-react";
import { useParent } from "@/components/parent/parent-shell";
import { SalaryHistory } from "@/components/people/salary-history";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Switch } from "@/components/ui/switch";
import { t } from "@/i18n";
import { formatSom, initials } from "@/lib/format";
import { salaryBadge } from "@/mock/people";
import {
  directorProfile,
  type NotifyKey,
  type NotifyPrefs,
  parentProfile,
  studentProfile,
  teacherProfile,
  zavuchProfile,
} from "@/mock/profiles";

const p = t.profile;

function ProfileHead({ name, role }: { name: string; role: string }) {
  return (
    <div className="flex items-center gap-4">
      <span className="grid size-14 shrink-0 place-items-center rounded-full bg-primary text-lg font-bold text-primary-foreground">
        {initials(name)}
      </span>
      <div className="min-w-0">
        <p className="text-xs font-semibold tracking-wide text-accent uppercase">{p.title}</p>
        <h1 className="truncate text-xl font-bold text-primary sm:text-2xl">{name}</h1>
        <p className="text-sm text-muted-foreground">{role}</p>
      </div>
    </div>
  );
}

function PersonalCard({ rows }: { rows: { icon: typeof Phone; label: string; value: string }[] }) {
  return (
    <Card>
      <CardHeader title={p.personal} />
      <CardContent>
        <dl className="divide-y">
          {rows.map(({ icon: Icon, label, value }) => (
            <div key={label} className="flex items-center gap-3 py-3 text-sm">
              <Icon className="size-4 shrink-0 text-muted-foreground" aria-hidden />
              <dt className="w-28 shrink-0 text-muted-foreground">{label}</dt>
              <dd className="min-w-0 font-medium break-words">{value}</dd>
            </div>
          ))}
        </dl>
      </CardContent>
    </Card>
  );
}

/** Bildirishnoma sozlamalari (maket: holat faqat sahifada, saqlanmaydi) */
function NotifySettings({ initial }: { initial: NotifyPrefs }) {
  const [prefs, setPrefs] = useState(initial);
  const [flash, setFlash] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const saved = () => {
    setFlash(true);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setFlash(false), 1800);
  };
  const events = Object.keys(initial.events) as NotifyKey[];
  const channels = Object.keys(initial.channels) as (keyof NotifyPrefs["channels"])[];

  const Row = ({
    label,
    checked,
    onChange,
  }: {
    label: string;
    checked: boolean;
    onChange: (v: boolean) => void;
  }) => (
    <li className="flex items-center justify-between gap-3 py-2.5 text-sm">
      <span>{label}</span>
      <Switch label={label} checked={checked} onCheckedChange={onChange} />
    </li>
  );

  return (
    <Card>
      <CardHeader
        title={p.notifyTitle}
        description={p.notifyDesc}
        action={
          <span role="status" className="text-sm font-medium text-success">
            {flash ? `✓ ${p.saved}` : ""}
          </span>
        }
      />
      <CardContent className="grid gap-6 md:grid-cols-2">
        <div>
          <p className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">
            {p.channels}
          </p>
          <ul className="mt-1 divide-y">
            {channels.map((c) => (
              <Row
                key={c}
                label={p.channel[c]}
                checked={prefs.channels[c]}
                onChange={(v) => {
                  setPrefs((s) => ({ ...s, channels: { ...s.channels, [c]: v } }));
                  saved();
                }}
              />
            ))}
          </ul>
        </div>
        <div>
          <p className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">
            {p.events}
          </p>
          <ul className="mt-1 divide-y">
            {events.map((e) => (
              <Row
                key={e}
                label={p.event[e]}
                checked={!!prefs.events[e]}
                onChange={(v) => {
                  setPrefs((s) => ({ ...s, events: { ...s.events, [e]: v } }));
                  saved();
                }}
              />
            ))}
          </ul>
        </div>
        <p className="text-xs text-muted-foreground md:col-span-2">{p.mockNote}</p>
      </CardContent>
    </Card>
  );
}

function StaffProfile({
  who,
}: {
  who: { fullName: string; phone: string; position: string; notify: NotifyPrefs };
}) {
  return (
    <div className="mx-auto max-w-4xl space-y-5">
      <ProfileHead name={who.fullName} role={who.position} />
      <PersonalCard
        rows={[
          { icon: UserRound, label: p.fullName, value: who.fullName },
          { icon: Phone, label: p.phone, value: who.phone },
          { icon: BadgeCheck, label: p.position, value: who.position },
        ]}
      />
      <NotifySettings initial={who.notify} />
    </div>
  );
}

export const DirectorProfile = () => <StaffProfile who={directorProfile} />;
export const ZavuchProfile = () => <StaffProfile who={zavuchProfile} />;

export function TeacherProfile() {
  const me = teacherProfile;
  return (
    <div className="mx-auto max-w-4xl space-y-5">
      <ProfileHead
        name={me.fullName}
        role={`${t.roles.oqituvchi} · ${me.subject} · ${p.experience(me.experienceYears)}`}
      />
      <div className="grid gap-4 md:grid-cols-2">
        <Card>
          <CardHeader title={p.subjects} />
          <CardContent className="space-y-2 text-sm">
            <p className="text-lg font-bold">{me.subject}</p>
            <p className="text-muted-foreground">
              {p.perWeek(me.hoursPerWeek)} · {p.students(me.studentsCount)}
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardHeader title={p.groups} />
          <CardContent className="flex flex-wrap gap-2">
            {me.groups.map((g) => (
              <Badge key={g} variant="info" className="px-3 py-1 text-sm">
                {g}
              </Badge>
            ))}
          </CardContent>
        </Card>
      </div>
      <Card className="p-4 sm:p-5">
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="flex items-center gap-2 text-sm font-semibold">
              <Wallet className="size-4 text-accent" aria-hidden /> {p.salary} · {p.salaryMonth}
            </p>
            <p className="mt-1 text-2xl font-bold tabular-nums">{formatSom(me.salary)}</p>
          </div>
          <Badge variant={salaryBadge[me.salaryStatus].variant}>
            {salaryBadge[me.salaryStatus].label}
          </Badge>
        </div>
      </Card>
      <SalaryHistory rows={me.salaryHistory} />
      <Card>
        <CardHeader title={p.certificates} />
        <CardContent>
          <ul className="divide-y">
            {me.certificates.map((c) => (
              <li key={c.id} className="flex items-center gap-3 py-3 text-sm">
                <Award className="size-5 shrink-0 text-accent" aria-hidden />
                <div className="min-w-0 flex-1">
                  <p className="font-semibold">{c.title}</p>
                  <p className="text-xs text-muted-foreground">{c.issuer}</p>
                </div>
                <span className="text-xs text-muted-foreground tabular-nums">{c.year}</span>
              </li>
            ))}
          </ul>
        </CardContent>
      </Card>
    </div>
  );
}

export function StudentProfile() {
  const { student: me, achievements, goal } = studentProfile;
  const [steps, setSteps] = useState(goal.steps);
  return (
    <div className="mx-auto max-w-3xl space-y-5">
      <ProfileHead name={me.fullName} role={`${t.roles.oquvchi} · ${me.grade} sinf`} />
      <Card>
        <CardHeader title={p.subjects} />
        <CardContent className="grid grid-cols-2 gap-3">
          {me.subjects.map((s) => (
            <div key={s} className="rounded-md bg-surface-soft/60 p-3">
              <p className="font-semibold text-primary">{s}</p>
            </div>
          ))}
        </CardContent>
      </Card>
      <Card>
        <CardHeader title={p.goal} description={`${p.deadline}: ${goal.deadline}`} />
        <CardContent className="space-y-3">
          <p className="flex items-start gap-2 font-semibold">
            <Target className="mt-0.5 size-4 shrink-0 text-accent" aria-hidden /> {goal.title}
          </p>
          <div
            className="h-2 overflow-hidden rounded-full bg-secondary"
            role="progressbar"
            aria-label={p.goal}
            aria-valuenow={goal.progress}
            aria-valuemin={0}
            aria-valuemax={100}
          >
            <div className="h-full rounded-full bg-accent" style={{ width: `${goal.progress}%` }} />
          </div>
          <ul className="space-y-1">
            {steps.map((s) => (
              <li key={s.id}>
                <button
                  type="button"
                  aria-pressed={s.done}
                  onClick={() =>
                    setSteps((all) => all.map((x) => (x.id === s.id ? { ...x, done: !x.done } : x)))
                  }
                  className="flex w-full items-center gap-2 rounded-md px-1 py-1.5 text-left text-sm hover:bg-secondary"
                >
                  {s.done ? (
                    <CheckCircle2 className="size-4 text-success" aria-hidden />
                  ) : (
                    <Circle className="size-4 text-muted-foreground" aria-hidden />
                  )}
                  <span className={s.done ? "text-muted-foreground line-through" : ""}>
                    {s.text}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </CardContent>
      </Card>
      <Card>
        <CardHeader title={p.achievements} />
        <CardContent>
          <ul className="divide-y">
            {achievements.map((a) => (
              <li key={a.id} className="flex items-center gap-3 py-3 text-sm">
                <Trophy className="size-5 shrink-0 text-warning" aria-hidden />
                <span className="min-w-0 flex-1 font-medium">{a.title}</span>
                <span className="shrink-0 text-xs text-muted-foreground">{a.date}</span>
              </li>
            ))}
          </ul>
        </CardContent>
      </Card>
    </div>
  );
}

export function ParentProfile() {
  const me = parentProfile;
  // Farzandlar — haqiqiy API (ota-ona kabineti qobig'idan)
  const { children: kids } = useParent();
  const [linked, setLinked] = useState(me.telegram.linked);
  return (
    <div className="mx-auto max-w-3xl space-y-5">
      <ProfileHead name={me.fullName} role={`${t.roles.otaona} · ${me.phone}`} />
      <Card>
        <CardHeader title={p.children} />
        <CardContent>
          <ul className="divide-y">
            {kids.map((c) => (
              <li key={c.id} className="flex items-center gap-3 py-3 text-sm">
                <span className="grid size-9 shrink-0 place-items-center rounded-full bg-surface-soft text-xs font-bold text-primary">
                  {initials(c.fullName)}
                </span>
                <div className="min-w-0">
                  <p className="font-semibold">{c.fullName}</p>
                  <p className="text-xs text-muted-foreground">
                    {p.childMeta(c.className ?? "—", c.subjects.join(" + "))}
                  </p>
                </div>
              </li>
            ))}
          </ul>
        </CardContent>
      </Card>
      <Card className="p-4 sm:p-5">
        <div className="flex flex-wrap items-center gap-3">
          <span className="grid size-10 place-items-center rounded-full bg-surface-soft text-primary">
            <Send className="size-5" aria-hidden />
          </span>
          <div className="min-w-0 flex-1">
            <p className="font-semibold">{p.telegram}</p>
            <p className="text-sm text-muted-foreground">
              {linked ? p.telegramLinked(me.telegram.username, me.telegram.since) : p.telegramNot}
            </p>
          </div>
          <Badge variant={linked ? "success" : "warning"}>{linked ? "✓" : "!"}</Badge>
          <Button variant="outline" size="sm" onClick={() => setLinked((v) => !v)}>
            {linked ? p.telegramDisconnect : p.telegramConnect}
          </Button>
        </div>
      </Card>
      <NotifySettings initial={me.notify} />
    </div>
  );
}
