"use client";

import { useEffect, useState } from "react";
import { ChevronLeft, ChevronRight, Save, Send } from "lucide-react";
import {
  MEALS,
  MENU_SEND_TIME,
  type MealKey,
  type MenuDay,
  type MenuRecipients,
  type MenuWeekSummary,
  type WeekMenu,
} from "@toshbekov/shared";
import { LoadState, useMutation } from "@/components/api/api-state";
import { PageHeader } from "@/components/layout/page-header";
import { Badge } from "@/components/ui/badge";
import { ConfirmSend } from "@/components/ui/confirm-send";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Input, Label } from "@/components/ui/form";
import { t } from "@/i18n";
import { api, ApiRequestError, useApi } from "@/lib/api";
import { useToast } from "@/components/ui/toast";
import { cn } from "@/lib/utils";

const k = t.kitchenLive;
const shift = (date: string, n: number) => {
  const x = new Date(`${date}T00:00:00Z`);
  x.setUTCDate(x.getUTCDate() + n);
  return x.toISOString().slice(0, 10);
};
const today = () => new Date(Date.now() + 5 * 3600 * 1000).toISOString().slice(0, 10);
const mondayOf = (date: string) => {
  const dow = (new Date(`${date}T00:00:00Z`).getUTCDay() + 6) % 7;
  return shift(date, -dow);
};
const label = (d: string) => d.split("-").reverse().join(".");

type Draft = Record<number, Record<MealKey, string>>;
const emptyDay = (): Record<MealKey, string> => ({
  breakfast: "",
  lunch: "",
  snack: "",
  dinner: "",
});

function WeekNav({ week, setWeek }: { week: string; setWeek: (w: string) => void }) {
  return (
    <div className="flex flex-wrap items-center gap-2">
      <Button
        variant="outline"
        size="sm"
        aria-label={k.prev}
        onClick={() => setWeek(shift(week, -7))}
      >
        <ChevronLeft />
      </Button>
      <span className="text-sm font-semibold tabular-nums">
        {k.week(label(week), label(shift(week, 6)))}
      </span>
      <Button
        variant="outline"
        size="sm"
        aria-label={k.next}
        onClick={() => setWeek(shift(week, 7))}
      >
        <ChevronRight />
      </Button>
      {week !== mondayOf(today()) && (
        <Button variant="ghost" size="sm" onClick={() => setWeek(mondayOf(today()))}>
          {k.thisWeek}
        </Button>
      )}
    </div>
  );
}

/** Menyu muharriri (oshpaz, direktor, buxgalter): kun × 4 ovqat, saqlash, ota-onalarga yuborish */
export function MenuEditor() {
  const [week, setWeek] = useState(mondayOf(today()));
  const q = useApi<WeekMenu>(`/api/kitchen/menu?week=${week}`);
  const archive = useApi<{ items: MenuWeekSummary[] }>("/api/kitchen/weeks");
  const [draft, setDraft] = useState<Draft>({});
  const m = useMutation();
  const { push } = useToast();
  const [sending, setSending] = useState(false);
  // Tasdiq oynasi: qaysi kun (undefined — butun hafta) va oluvchilar soni
  const [ask, setAsk] = useState<{ day?: number } | null>(null);
  const [recipients, setRecipients] = useState<MenuRecipients | null>(null);
  const [recipientsError, setRecipientsError] = useState<string | null>(null);

  async function openAsk(day?: number) {
    setAsk({ day });
    setRecipients(null);
    setRecipientsError(null);
    try {
      setRecipients(await api<MenuRecipients>("/api/kitchen/menu/recipients"));
    } catch (e) {
      setRecipientsError(e instanceof ApiRequestError ? e.message : t.api.unknown);
    }
  }

  useEffect(() => {
    if (!q.data) return;
    const d: Draft = {};
    for (let i = 0; i < 7; i++) d[i] = emptyDay();
    for (const day of q.data.days)
      d[day.day] = {
        breakfast: day.breakfast,
        lunch: day.lunch,
        snack: day.snack,
        dinner: day.dinner,
      };
    setDraft(d);
  }, [q.data]);

  const sentDays = new Set((q.data?.days ?? []).filter((d) => d.sentAt).map((d) => d.day));
  const filled = (i: number) => MEALS.some((m) => draft[i]?.[m]?.trim());

  async function save() {
    const days: MenuDay[] = Object.entries(draft)
      .map(([i, v]) => ({ day: Number(i), ...v }))
      .filter((d) => MEALS.some((m) => d[m].trim()));
    const ok = await m.act(
      () => api("/api/kitchen/menu", { method: "PUT", body: { weekStart: week, days } }),
      k.saved,
    );
    if (ok) {
      void q.reload();
      void archive.reload();
    }
  }

  async function send(day?: number) {
    setSending(true);
    try {
      const r = await api<{ sent: number; notLinked: number }>("/api/kitchen/menu/send", {
        method: "POST",
        body: { weekStart: week, ...(day === undefined ? {} : { day }) },
      });
      push({ kind: "success", title: k.sentResult(r.sent, r.notLinked) });
      setAsk(null);
      void q.reload();
      void archive.reload();
    } catch (e) {
      push({ kind: "error", title: e instanceof ApiRequestError ? e.message : t.api.unknown });
    } finally {
      setSending(false);
    }
  }

  return (
    <>
      <PageHeader
        title={k.title}
        description={k.description}
        actions={
          <>
            <Button variant="outline" disabled={m.busy || sending} onClick={() => void openAsk()}>
              <Send /> {k.sendWeek}
            </Button>
            <Button disabled={m.busy} onClick={() => void save()}>
              <Save /> {k.save}
            </Button>
          </>
        }
      />
      <ConfirmSend
        open={!!ask}
        onOpenChange={(v) => !v && setAsk(null)}
        title={ask?.day === undefined ? k.confirmWeekTitle : k.confirmDayTitle}
        summary={
          ask?.day === undefined
            ? k.confirmWeek(label(week), label(shift(week, 6)))
            : k.confirmDay(k.days[ask.day], label(shift(week, ask.day)))
        }
        recipients={recipients && { count: recipients.linked, label: k.parentsUnit }}
        notLinked={recipients?.notLinked}
        loading={!!ask && !recipients && !recipientsError}
        error={recipientsError}
        busy={sending}
        confirmLabel={k.confirmSend}
        onConfirm={() => void send(ask?.day)}
      />
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <WeekNav week={week} setWeek={setWeek} />
        <p className="text-xs text-muted-foreground">{k.autoSend(MENU_SEND_TIME)}</p>
      </div>
      <LoadState
        loading={q.loading && !q.data}
        error={q.error}
        empty={false}
        emptyTitle=""
        onRetry={q.reload}
      >
        <div className="grid gap-3 lg:grid-cols-2 2xl:grid-cols-3">
          {k.days.map((name, i) => {
            const date = shift(week, i);
            return (
              <Card
                key={i}
                className={cn(date === today() && "border-accent ring-2 ring-accent-soft")}
              >
                <CardHeader
                  title={name}
                  description={label(date)}
                  action={
                    <div className="flex items-center gap-2">
                      {sentDays.has(i) && <Badge variant="success">{k.sent}</Badge>}
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={m.busy || sending || !filled(i)}
                        onClick={() => void openAsk(i)}
                      >
                        <Send /> {k.sendDay}
                      </Button>
                    </div>
                  }
                />
                <CardContent className="space-y-2">
                  {MEALS.map((meal) => (
                    <div key={meal} className="grid grid-cols-[6.5rem_1fr] items-center gap-2">
                      <Label htmlFor={`m-${i}-${meal}`} className="text-xs text-muted-foreground">
                        {k.meals[meal]}
                      </Label>
                      <Input
                        id={`m-${i}-${meal}`}
                        value={draft[i]?.[meal] ?? ""}
                        maxLength={200}
                        onChange={(e) =>
                          setDraft((d) => ({
                            ...d,
                            [i]: { ...(d[i] ?? emptyDay()), [meal]: e.target.value },
                          }))
                        }
                      />
                    </div>
                  ))}
                </CardContent>
              </Card>
            );
          })}
        </div>
      </LoadState>

      <Card className="mt-6">
        <CardHeader title={k.archive} />
        <CardContent>
          {archive.data && archive.data.items.length === 0 ? (
            <p className="text-sm text-muted-foreground">{k.noArchive}</p>
          ) : (
            <ul className="divide-y">
              {(archive.data?.items ?? []).map((w) => (
                <li
                  key={w.weekStart}
                  className="flex items-center justify-between gap-3 py-2.5 text-sm"
                >
                  <span className="font-medium tabular-nums">
                    {k.week(label(w.weekStart), label(shift(w.weekStart, 6)))}
                  </span>
                  <span className="text-muted-foreground">{k.archiveRow(w.days, w.sentDays)}</span>
                  <Button size="sm" variant="ghost" onClick={() => setWeek(w.weekStart)}>
                    {k.open}
                  </Button>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>
    </>
  );
}

/** Menyu (faqat o'qish): ota-ona va o'quvchi */
export function MenuView() {
  const [week, setWeek] = useState(mondayOf(today()));
  const q = useApi<WeekMenu>(`/api/kitchen/menu?week=${week}`);
  const days = q.data?.days ?? [];
  return (
    <div className="space-y-4">
      <WeekNav week={week} setWeek={setWeek} />
      <LoadState
        loading={q.loading}
        error={q.error}
        empty={!!q.data && days.length === 0}
        emptyTitle={k.empty}
        onRetry={q.reload}
      >
        <ul className="grid gap-3 md:grid-cols-2">
          {days.map((d) => (
            <li
              key={d.day}
              className={cn(
                "rounded-lg border bg-card p-4",
                d.date === today() && "border-accent ring-2 ring-accent-soft",
              )}
            >
              <p className="flex items-center justify-between text-sm font-semibold">
                {k.days[d.day]}{" "}
                <span className="text-xs font-normal text-muted-foreground">{label(d.date)}</span>
              </p>
              {d.date === today() && (
                <span className="mt-1 inline-block rounded-full bg-accent-soft px-2 py-0.5 text-xs text-accent">
                  {k.today}
                </span>
              )}
              <dl className="mt-2 grid grid-cols-[6.5rem_1fr] gap-x-3 gap-y-1.5 text-sm">
                {MEALS.map((meal) => (
                  <div key={meal} className="contents">
                    <dt className="text-xs leading-5 text-muted-foreground">{k.meals[meal]}</dt>
                    <dd>{d[meal] || "—"}</dd>
                  </div>
                ))}
              </dl>
            </li>
          ))}
        </ul>
      </LoadState>
    </div>
  );
}
