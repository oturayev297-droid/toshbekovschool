"use client";

import { useEffect, useRef, useState } from "react";
import { Bot, Eye, Loader2, Send, ShieldCheck } from "lucide-react";
import { LoadState, useMutation } from "@/components/api/api-state";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Input, Label } from "@/components/ui/form";
import { Modal } from "@/components/ui/modal";
import { t } from "@/i18n";
import { api, useApi } from "@/lib/api";
import { RichText } from "@/components/ai/rich-text";
import { cn } from "@/lib/utils";

const m = t.mentorLive;
type Msg = { id: string; sender: "student" | "mentor" | string; text: string; createdAt: string };
type Mentors = {
  configured: boolean;
  limit: number;
  used: number;
  items: { subjectId: string; subject: string }[];
};

/** O'quvchi: mentor chat (faqat 2 fan), shaffoflik yozuvi doim ko'rinadi */
export function MentorChatLive() {
  const list = useApi<Mentors>("/api/mentors");
  const [subjectId, setSubjectId] = useState<string | null>(null);
  useEffect(() => {
    if (!subjectId && list.data?.items[0]) setSubjectId(list.data.items[0].subjectId);
  }, [list.data, subjectId]);
  const d = list.data;
  const current = d?.items.find((x) => x.subjectId === subjectId);

  return (
    <div className="space-y-4">
      <p
        role="note"
        className="flex items-start gap-2 rounded-lg border border-accent/30 bg-accent-soft/40 px-4 py-3 text-sm"
      >
        <Eye className="mt-0.5 size-4 shrink-0 text-accent" aria-hidden />
        <span>
          <strong>{m.notice}</strong> {m.privacy}
        </span>
      </p>
      <LoadState
        loading={list.loading}
        error={list.error}
        empty={!!d && d.items.length === 0}
        emptyTitle={m.noSubjects}
        onRetry={list.reload}
      >
        {d && (
          <>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap gap-2" role="tablist" aria-label={m.title}>
                {d.items.map((x) => (
                  <Button
                    key={x.subjectId}
                    role="tab"
                    aria-selected={x.subjectId === subjectId}
                    size="sm"
                    variant={x.subjectId === subjectId ? "default" : "outline"}
                    onClick={() => setSubjectId(x.subjectId)}
                  >
                    <Bot /> {x.subject}
                  </Button>
                ))}
              </div>
              <Badge variant={d.used >= d.limit ? "danger" : "info"}>
                {m.limit(d.used, d.limit)}
              </Badge>
            </div>
            {!d.configured && <p className="text-sm text-destructive">{m.notConfigured}</p>}
            {current && (
              <Chat
                key={current.subjectId}
                subjectId={current.subjectId}
                subject={current.subject}
                disabled={!d.configured || d.used >= d.limit}
                onSent={() => void list.reload()}
              />
            )}
          </>
        )}
      </LoadState>
    </div>
  );
}

function Chat({
  subjectId,
  subject,
  disabled,
  onSent,
}: {
  subjectId: string;
  subject: string;
  disabled: boolean;
  onSent: () => void;
}) {
  const q = useApi<{ items: Msg[] }>(`/api/mentors/${subjectId}/messages`);
  const [items, setItems] = useState<Msg[]>([]);
  const [text, setText] = useState("");
  const mut = useMutation();
  const end = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (q.data) setItems(q.data.items);
  }, [q.data]);
  // Effekt hech narsa qaytarmasin: yangi brauzerlarda scrollIntoView Promise qaytaradi va React
  // uni tozalash funksiyasi deb chaqirib sahifani qulatardi
  useEffect(() => {
    end.current?.scrollIntoView({ block: "end" });
  }, [items.length, mut.busy]);

  async function send() {
    const v = text.trim();
    if (!v) return;
    setText("");
    const optimistic: Msg = {
      id: "pending",
      sender: "student",
      text: v,
      createdAt: new Date().toISOString(),
    };
    setItems((x) => [...x, optimistic]);
    const r = await mut.run(
      () =>
        api<{ items: Msg[] }>(`/api/mentors/${subjectId}/messages`, {
          method: "POST",
          body: { text: v },
        }),
      m.send,
    );
    setItems((x) => [
      ...x.filter((y) => y.id !== "pending"),
      ...(r.ok && r.data ? r.data.items : []),
    ]);
    if (!r.ok) setText(v);
    onSent();
  }

  return (
    <Card className="flex h-[min(70vh,640px)] flex-col">
      <CardHeader title={m.mentor(subject)} description={m.notice} />
      <CardContent className="flex-1 overflow-y-auto">
        {q.loading && items.length === 0 ? (
          <p className="flex items-center gap-2 text-sm text-muted-foreground">
            <Loader2 className="size-4 animate-spin" aria-hidden /> {t.api.loading}
          </p>
        ) : items.length === 0 ? (
          <div className="py-10 text-center">
            <p className="font-semibold">{m.empty}</p>
            <p className="mt-1 text-sm text-muted-foreground">{m.emptyHint}</p>
          </div>
        ) : (
          <ul className="space-y-3" aria-live="polite">
            {items.map((x) => (
              <li
                key={x.id + x.createdAt}
                className={cn("flex", x.sender === "student" ? "justify-end" : "justify-start")}
              >
                <div
                  className={cn(
                    "max-w-[85%] rounded-lg px-3 py-2 text-sm whitespace-pre-wrap",
                    x.sender === "student" ? "bg-primary text-primary-foreground" : "bg-muted",
                  )}
                >
                  <span className="sr-only">
                    {x.sender === "student" ? m.you : m.mentor(subject)}:{" "}
                  </span>
                  <RichText text={x.text} />
                </div>
              </li>
            ))}
            {mut.busy && (
              <li className="flex items-center gap-2 text-xs text-muted-foreground">
                <Loader2 className="size-3 animate-spin" aria-hidden /> {m.thinking}
              </li>
            )}
          </ul>
        )}
        <div ref={end} />
      </CardContent>
      <form
        className="flex gap-2 border-t p-3"
        onSubmit={(e) => {
          e.preventDefault();
          void send();
        }}
      >
        <Label htmlFor="mentor-input" className="sr-only">
          {m.placeholder}
        </Label>
        <Input
          id="mentor-input"
          value={text}
          maxLength={1500}
          placeholder={m.placeholder}
          disabled={disabled || mut.busy}
          onChange={(e) => setText(e.target.value)}
        />
        <Button type="submit" disabled={disabled || mut.busy || !text.trim()} aria-label={m.send}>
          <Send />
        </Button>
      </form>
    </Card>
  );
}

type Stats = {
  dailyLimit: number;
  configured: boolean;
  items: { subject: string; today: number; week: number; students: number }[];
};
type Conv = {
  id: string;
  studentId: string;
  studentName: string;
  subject: string;
  messages: number;
  preview: { sender: string; text: string; createdAt: string }[];
};

/** Direktor: mentorlar faolligi, kunlik limit, suhbatlarni ko'rish (jurnalga yoziladi) */
export function MentorAdminLive() {
  const stats = useApi<Stats>("/api/mentors/stats");
  const convs = useApi<{ items: Conv[] }>("/api/mentors/conversations");
  const [limit, setLimit] = useState("");
  const [view, setView] = useState<{ id: string; name: string } | null>(null);
  const mut = useMutation();
  useEffect(() => {
    if (stats.data) setLimit(String(stats.data.dailyLimit));
  }, [stats.data]);
  const a = m.admin;

  return (
    <div className="grid gap-6 xl:grid-cols-2">
      <Card>
        <CardHeader
          title={a.stats}
          description={a.hint}
          action={
            stats.data && (
              <Badge variant={stats.data.configured ? "success" : "danger"}>
                <ShieldCheck className="size-3" aria-hidden />
                {stats.data.configured ? a.configured : a.notConfigured}
              </Badge>
            )
          }
        />
        <CardContent className="space-y-4">
          <LoadState
            loading={stats.loading}
            error={stats.error}
            empty={false}
            emptyTitle=""
            onRetry={stats.reload}
          >
            {stats.data && stats.data.items.length === 0 ? (
              <p className="text-sm text-muted-foreground">{a.noStats}</p>
            ) : (
              <table className="w-full text-sm">
                <thead>
                  <tr className="text-left text-xs text-muted-foreground">
                    <th className="py-1 font-medium">{a.col.subject}</th>
                    <th className="py-1 text-right font-medium">{a.col.today}</th>
                    <th className="py-1 text-right font-medium">{a.col.week}</th>
                    <th className="py-1 text-right font-medium">{a.col.students}</th>
                  </tr>
                </thead>
                <tbody>
                  {(stats.data?.items ?? []).map((x) => (
                    <tr key={x.subject} className="border-t">
                      <td className="py-1.5">{x.subject}</td>
                      <td className="py-1.5 text-right tabular-nums">{x.today}</td>
                      <td className="py-1.5 text-right tabular-nums">{x.week}</td>
                      <td className="py-1.5 text-right tabular-nums">{x.students}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </LoadState>
          <form
            className="flex items-end gap-2"
            onSubmit={async (e) => {
              e.preventDefault();
              if (
                await mut.act(
                  () =>
                    api("/api/mentors/settings", {
                      method: "PUT",
                      body: { dailyLimit: Number(limit) },
                    }),
                  a.saved,
                )
              )
                void stats.reload();
            }}
          >
            <div className="flex-1">
              <Label htmlFor="ai-limit">{a.limit}</Label>
              <Input
                id="ai-limit"
                type="number"
                min={0}
                max={500}
                className="mt-1.5"
                value={limit}
                onChange={(e) => setLimit(e.target.value)}
              />
            </div>
            <Button type="submit" disabled={mut.busy}>
              {a.saveLimit}
            </Button>
          </form>
        </CardContent>
      </Card>
      <Card>
        <CardHeader title={a.conversations} />
        <CardContent>
          <LoadState
            loading={convs.loading}
            error={convs.error}
            empty={(convs.data?.items.length ?? 0) === 0}
            emptyTitle={a.noConversations}
            onRetry={convs.reload}
          >
            <ul className="divide-y text-sm">
              {(convs.data?.items ?? []).map((c) => (
                <li key={c.id} className="flex items-center justify-between gap-3 py-2">
                  <div className="min-w-0">
                    <p className="font-medium">
                      {c.studentName} <span className="text-muted-foreground">· {c.subject}</span>
                    </p>
                    <p className="truncate text-xs text-muted-foreground">
                      {a.messages(c.messages)} · {c.preview.at(-1)?.text ?? ""}
                    </p>
                  </div>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => setView({ id: c.studentId, name: c.studentName })}
                  >
                    <Eye /> {a.open}
                  </Button>
                </li>
              ))}
            </ul>
          </LoadState>
        </CardContent>
      </Card>
      <ConversationView student={view} onClose={() => setView(null)} />
    </div>
  );
}

function ConversationView({
  student,
  onClose,
}: {
  student: { id: string; name: string } | null;
  onClose: () => void;
}) {
  const q = useApi<{ items: Conv[] }>(
    student ? `/api/mentors/conversations?studentId=${student.id}` : "",
  );
  return (
    <Modal
      open={!!student}
      onOpenChange={(o) => !o && onClose()}
      title={student ? m.admin.viewTitle(student.name) : ""}
      description={m.notice}
    >
      <div className="space-y-4 overflow-y-auto px-5 py-4">
        <LoadState
          loading={q.loading}
          error={q.error}
          empty={(q.data?.items.length ?? 0) === 0}
          emptyTitle={m.admin.noConversations}
          onRetry={q.reload}
        >
          {(q.data?.items ?? []).map((c) => (
            <section key={c.id}>
              <h3 className="text-sm font-semibold">{c.subject}</h3>
              <ul className="mt-2 space-y-2">
                {c.preview.map((x, i) => (
                  <li
                    key={i}
                    className={cn(
                      "rounded-md px-3 py-2 text-sm whitespace-pre-wrap",
                      x.sender === "student" ? "bg-surface-soft/60" : "bg-muted",
                    )}
                  >
                    <span className="text-xs font-semibold text-muted-foreground">
                      {x.sender === "student" ? student?.name : m.mentor(c.subject)}:{" "}
                    </span>
                    <RichText text={x.text} />
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </LoadState>
      </div>
    </Modal>
  );
}

/** O'quvchi profili → AI mentorlar: shu o'quvchi suhbatlari (direktor ko'rishi jurnalga yoziladi) */
export function StudentMentorConversations({ studentId }: { studentId: string }) {
  const q = useApi<{ items: Conv[] }>(`/api/mentors/conversations?studentId=${studentId}`);
  return (
    <Card>
      <CardHeader title={m.admin.conversations} description={m.notice} />
      <CardContent className="space-y-4">
        <LoadState
          loading={q.loading}
          error={q.error}
          empty={(q.data?.items.length ?? 0) === 0}
          emptyTitle={m.admin.noConversations}
          onRetry={q.reload}
        >
          {(q.data?.items ?? []).map((c) => (
            <section key={c.id}>
              <h3 className="text-sm font-semibold">
                {c.subject} · {m.admin.messages(c.messages)}
              </h3>
              <ul className="mt-2 space-y-2">
                {c.preview.map((x, i) => (
                  <li
                    key={i}
                    className={cn(
                      "rounded-md px-3 py-2 text-sm whitespace-pre-wrap",
                      x.sender === "student" ? "bg-surface-soft/60" : "bg-muted",
                    )}
                  >
                    <RichText text={x.text} />
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </LoadState>
      </CardContent>
    </Card>
  );
}
