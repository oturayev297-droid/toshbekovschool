"use client";

import { useState } from "react";
import * as Dialog from "@radix-ui/react-dialog";
import { Bot, Eye, History, ShieldCheck, X } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Select } from "@/components/ui/form";
import { Switch } from "@/components/ui/switch";
import { t } from "@/i18n";
import { cn } from "@/lib/utils";
import {
  type Conversation,
  conversations,
  initialViewLog,
  type Mentor,
  mentorSafetyRules,
  mentors as initialMentors,
} from "@/mock/mentors";
import { directorProfile } from "@/mock/profiles";

const M = t.mentorAdmin;
const LIMITS = [10, 20, 30, 40, 60];

function nowStamp() {
  const d = new Date(Date.now() + 5 * 3600 * 1000); // Toshkent vaqti
  const p = (n: number) => String(n).padStart(2, "0");
  return `${p(d.getUTCDate())}.${p(d.getUTCMonth() + 1)} · ${p(d.getUTCHours())}:${p(d.getUTCMinutes())}`;
}

/** Direktor → AI Markaz → «AI mentorlar»: ro'yxat, qoidalar, yoqish/o'chirish, limit, statistika, suhbat tarixi */
export function MentorAdmin() {
  const [list, setList] = useState(initialMentors);
  const [viewLog, setViewLog] = useState(initialViewLog);
  const [historyOf, setHistoryOf] = useState<Mentor | null>(null);
  const [openConv, setOpenConv] = useState<Conversation | null>(null);

  const update = (id: string, patch: Partial<Mentor>) =>
    setList((all) => all.map((m) => (m.id === id ? { ...m, ...patch } : m)));

  const openConversation = (c: Conversation, m: Mentor) => {
    setOpenConv(c);
    setViewLog((log) => [
      {
        id: `v-${Date.now()}`,
        viewer: `${directorProfile.fullName} (${t.roles.direktor.toLowerCase()})`,
        at: nowStamp(),
        conversation: `${m.subject} — ${c.student}`,
      },
      ...log,
    ]);
  };

  const active = list.filter((m) => m.enabled).length;
  const sum = (k: "sessions" | "minutes" | "blocked") => list.reduce((a, m) => a + m[k], 0);

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {[
          [M.active, `${active}/${list.length}`],
          [M.sessions, String(sum("sessions"))],
          [M.minutes, String(sum("minutes"))],
          [M.blocked, String(sum("blocked"))],
        ].map(([l, v]) => (
          <Card key={l} className="p-4">
            <p className="text-xs text-muted-foreground">{l}</p>
            <p className="mt-1 text-2xl font-bold tabular-nums">{v}</p>
          </Card>
        ))}
      </div>

      <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_24rem]">
        <Card>
          <CardHeader title={M.listTitle} description={M.listDesc} />
          <CardContent className="px-0 pb-2">
            <ul className="divide-y">
              {list.map((m) => (
                <li key={m.id} className={cn("space-y-3 px-5 py-4", !m.enabled && "bg-muted/40")}>
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="flex min-w-0 items-center gap-3">
                      <span
                        className={cn(
                          "grid size-9 shrink-0 place-items-center rounded-full",
                          m.enabled
                            ? "bg-accent-soft text-accent"
                            : "bg-muted text-muted-foreground",
                        )}
                      >
                        <Bot className="size-5" aria-hidden />
                      </span>
                      <div className="min-w-0">
                        <p className="font-semibold">{m.subject}</p>
                        <p className="text-xs text-muted-foreground">
                          <Badge
                            variant={m.group === "asosiy" ? "info" : "accent"}
                            className="mr-1.5"
                          >
                            {M.group[m.group]}
                          </Badge>
                          {M.students(m.students)}
                        </p>
                      </div>
                    </div>
                    <div className="flex items-center gap-2 text-sm">
                      <span className={m.enabled ? "text-success" : "text-muted-foreground"}>
                        {m.enabled ? M.enabled : M.disabled}
                      </span>
                      <Switch
                        label={M.toggle(m.subject)}
                        checked={m.enabled}
                        onCheckedChange={(v) => update(m.id, { enabled: v })}
                      />
                    </div>
                  </div>

                  <dl className="grid grid-cols-2 gap-2 text-sm sm:grid-cols-4">
                    {[
                      [M.statSessions, m.sessions],
                      [M.statMinutes, m.minutes],
                      [M.statAvg, `${Math.round(m.minutes / Math.max(m.sessions, 1))} daq`],
                      [M.statBlocked, m.blocked],
                    ].map(([l, v]) => (
                      <div key={String(l)} className="rounded-md bg-muted/60 px-3 py-2">
                        <dt className="text-xs text-muted-foreground">{l}</dt>
                        <dd className="font-bold tabular-nums">{v}</dd>
                      </div>
                    ))}
                  </dl>

                  <p className="text-xs text-muted-foreground">
                    {M.topics}: {m.topics.join(", ")}
                  </p>
                  <p className="flex items-start gap-1.5 text-xs">
                    <ShieldCheck className="mt-0.5 size-3.5 shrink-0 text-accent" aria-hidden />
                    <span>
                      <span className="font-semibold">{M.rules}:</span> {m.rules.join(" ")}
                    </span>
                  </p>

                  <div className="flex flex-wrap items-end justify-between gap-3">
                    <label className="text-xs font-medium text-muted-foreground">
                      {M.limit} ({M.perStudent})
                      <Select
                        className="mt-1 w-36"
                        value={m.dailyLimit}
                        disabled={!m.enabled}
                        onChange={(e) => update(m.id, { dailyLimit: Number(e.target.value) })}
                      >
                        {LIMITS.map((n) => (
                          <option key={n} value={n}>
                            {M.limitUnit(n)}
                          </option>
                        ))}
                      </Select>
                    </label>
                    <Button size="sm" variant="outline" onClick={() => setHistoryOf(m)}>
                      <History /> {M.history}
                    </Button>
                  </div>
                </li>
              ))}
            </ul>
            <p className="px-5 pt-2 text-xs text-muted-foreground">{M.note}</p>
          </CardContent>
        </Card>

        <div className="space-y-6">
          <Card>
            <CardHeader
              title={
                <span className="flex items-center gap-2">
                  <ShieldCheck className="size-4 text-accent" aria-hidden /> {M.rulesTitle}
                </span>
              }
              description={M.rulesDesc}
            />
            <CardContent>
              <ol className="list-decimal space-y-2 pl-5 text-sm">
                {mentorSafetyRules.map((r) => (
                  <li key={r}>{r}</li>
                ))}
              </ol>
            </CardContent>
          </Card>

          <Card>
            <CardHeader
              title={
                <span className="flex items-center gap-2">
                  <Eye className="size-4 text-accent" aria-hidden /> {M.viewLog}
                </span>
              }
              description={M.viewLogDesc}
            />
            <CardContent className="px-0 pb-2">
              {viewLog.length === 0 ? (
                <p className="px-5 pb-3 text-sm text-muted-foreground">{M.noViews}</p>
              ) : (
                <ul className="divide-y" aria-live="polite">
                  {viewLog.map((v) => (
                    <li key={v.id} className="px-5 py-2.5 text-sm">
                      <p className="font-medium">{v.conversation}</p>
                      <p className="text-xs text-muted-foreground">
                        {v.viewer} · {v.at}
                      </p>
                    </li>
                  ))}
                </ul>
              )}
            </CardContent>
          </Card>
        </div>
      </div>

      <Dialog.Root
        open={!!historyOf}
        onOpenChange={(o) => {
          if (!o) {
            setHistoryOf(null);
            setOpenConv(null);
          }
        }}
      >
        <Dialog.Portal>
          <Dialog.Overlay className="fixed inset-0 z-40 bg-black/40" />
          <Dialog.Content className="fixed inset-x-3 top-[5vh] z-50 mx-auto flex max-h-[90vh] max-w-xl flex-col overflow-hidden rounded-lg bg-card shadow-overlay">
            <div className="flex items-start justify-between gap-3 border-b px-5 py-4">
              <div>
                <Dialog.Title className="font-semibold">
                  {historyOf && M.historyTitle(historyOf.subject)}
                </Dialog.Title>
                <Dialog.Description className="mt-0.5 text-xs text-muted-foreground">
                  {M.historyDesc}
                </Dialog.Description>
              </div>
              <Dialog.Close asChild>
                <Button variant="ghost" size="icon" aria-label={M.close}>
                  <X className="size-5" />
                </Button>
              </Dialog.Close>
            </div>
            <div className="overflow-y-auto px-5 py-4">
              {historyOf && !openConv && (
                <ul className="divide-y">
                  {conversations
                    .filter((c) => c.mentorId === historyOf.id)
                    .map((c) => (
                      <li
                        key={c.id}
                        className="flex items-center justify-between gap-3 py-3 text-sm"
                      >
                        <div className="min-w-0">
                          <p className="font-medium">{c.student}</p>
                          <p className="text-xs text-muted-foreground">
                            {c.date} · {c.topic} · {M.messages(c.messages.length)}
                          </p>
                        </div>
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => openConversation(c, historyOf)}
                        >
                          <Eye /> {M.open}
                        </Button>
                      </li>
                    ))}
                </ul>
              )}
              {openConv && (
                <div className="space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="text-sm font-semibold">
                      {openConv.student} · {openConv.date}
                    </p>
                    <Badge variant="success" role="status">
                      <Eye className="size-3" aria-hidden /> {M.loggedNow}
                    </Badge>
                  </div>
                  <ul className="space-y-2">
                    {openConv.messages.map((msg, i) => (
                      <li
                        key={i}
                        className={cn(
                          "max-w-[85%] rounded-lg px-3 py-2 text-sm whitespace-pre-line",
                          msg.from === "mentor"
                            ? "bg-surface-soft/60"
                            : "ml-auto bg-primary text-primary-foreground",
                        )}
                      >
                        <p className="mb-0.5 text-[11px] opacity-70">
                          {msg.from === "mentor" ? M.mentor : M.student} · {msg.time}
                        </p>
                        {msg.text}
                      </li>
                    ))}
                  </ul>
                  <Button variant="ghost" size="sm" onClick={() => setOpenConv(null)}>
                    {M.back}
                  </Button>
                </div>
              )}
            </div>
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>
    </div>
  );
}
