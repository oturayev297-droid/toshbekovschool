"use client";

import { useCallback, useEffect, useState } from "react";
import {
  CheckCircle2,
  Clock,
  Pencil,
  Plus,
  Send,
  Trash2,
  Undo2,
  Users,
  XCircle,
} from "lucide-react";
import type {
  QuestionType,
  TestAttemptRow,
  TestDetail,
  TestListItem,
  TestResult,
  TestSession,
  TopicStat,
} from "@toshbekov/shared";
import { LoadState, useMutation } from "@/components/api/api-state";
import { PageHeader } from "@/components/layout/page-header";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Input, Label, Select } from "@/components/ui/form";
import { Modal } from "@/components/ui/modal";
import { t } from "@/i18n";
import { api, useApi } from "@/lib/api";
import { cn } from "@/lib/utils";

const x = t.testsLive;
const dateLabel = (iso: string) => iso.slice(0, 10).split("-").reverse().join(".");

// ================= Xodimlar: test tuzish, nashr, natijalar =================

type QDraft = { text: string; type: QuestionType; options: string[]; answer: string[] };
const newQ = (): QDraft => ({ text: "", type: "single", options: ["", ""], answer: ["0"] });

export function TestsManager() {
  const q = useApi<{ items: TestListItem[] }>("/api/tests");
  const stats = useApi<{ items: TopicStat[] }>("/api/tests/stats");
  const [edit, setEdit] = useState<string | "new" | null>(null);
  const [results, setResults] = useState<TestListItem | null>(null);
  const [removing, setRemoving] = useState<TestListItem | null>(null);
  const m = useMutation();
  const items = q.data?.items ?? [];
  const reload = () => {
    void q.reload();
    void stats.reload();
  };

  return (
    <>
      <PageHeader
        title={x.title}
        description={x.description}
        actions={
          <Button onClick={() => setEdit("new")}>
            <Plus /> {x.add}
          </Button>
        }
      />
      <div className="grid gap-6 2xl:grid-cols-[minmax(0,1fr)_380px]">
        <Card className="min-w-0">
          <CardContent className="px-0 py-0">
            <LoadState
              loading={q.loading}
              error={q.error}
              empty={items.length === 0}
              emptyTitle={x.empty}
              emptyHint={x.emptyHint}
              onRetry={q.reload}
            >
              <ul className="divide-y">
                {items.map((it) => (
                  <li
                    key={it.id}
                    className="flex flex-col gap-3 px-5 py-4 sm:flex-row sm:items-center"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="font-semibold">{it.title}</p>
                        <Badge variant={it.published ? "success" : "default"}>
                          {it.published ? x.published : x.draft}
                        </Badge>
                      </div>
                      <p className="mt-0.5 text-xs text-muted-foreground">
                        {it.subject} · {it.topic} · {x.questionsCount(it.questions)} ·{" "}
                        {x.minutes(it.minutes)}
                        {it.teacher ? ` · ${it.teacher}` : ""}
                      </p>
                      <p className="mt-1 text-xs">{x.attempts(it.attempts, it.average)}</p>
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      <Button size="sm" variant="outline" onClick={() => setResults(it)}>
                        <Users /> {x.results}
                      </Button>
                      <Button
                        size="sm"
                        variant={it.published ? "outline" : "default"}
                        disabled={m.busy}
                        onClick={async () => {
                          if (
                            await m.act(
                              () =>
                                api(
                                  `/api/tests/${it.id}/${it.published ? "unpublish" : "publish"}`,
                                  { method: "POST", body: {} },
                                ),
                              it.published ? x.unpublish : x.publish,
                            )
                          )
                            reload();
                        }}
                      >
                        {it.published ? <Undo2 /> : <Send />}{" "}
                        {it.published ? x.unpublish : x.publish}
                      </Button>
                      <Button
                        size="sm"
                        variant="ghost"
                        aria-label={`${x.edit}: ${it.title}`}
                        disabled={it.attempts > 0}
                        onClick={() => setEdit(it.id)}
                      >
                        <Pencil />
                      </Button>
                      <Button
                        size="sm"
                        variant="ghost"
                        aria-label={`${x.remove}: ${it.title}`}
                        disabled={it.attempts > 0}
                        onClick={() => setRemoving(it)}
                      >
                        <Trash2 />
                      </Button>
                    </div>
                  </li>
                ))}
              </ul>
            </LoadState>
          </CardContent>
        </Card>
        <Card>
          <CardHeader title={x.stats} description={x.statsHint} />
          <CardContent>
            {stats.data && stats.data.items.length === 0 ? (
              <p className="text-sm text-muted-foreground">{x.noStats}</p>
            ) : (
              <ul className="divide-y text-sm">
                {(stats.data?.items ?? []).map((s) => (
                  <li
                    key={`${s.subject}|${s.topic}`}
                    className="flex items-center justify-between gap-3 py-2"
                  >
                    <div>
                      <p className="font-medium">{s.topic}</p>
                      <p className="text-xs text-muted-foreground">
                        {s.subject} · {s.tests} · {s.attempts}
                      </p>
                    </div>
                    <span
                      className={cn(
                        "font-bold tabular-nums",
                        s.average !== null && s.average < 60 ? "text-destructive" : "text-success",
                      )}
                    >
                      {s.average === null ? "—" : `${s.average}%`}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>
      </div>

      <TestBuilder
        id={edit}
        onClose={() => setEdit(null)}
        onSaved={() => {
          setEdit(null);
          reload();
        }}
      />
      <ResultsDialog test={results} onClose={() => setResults(null)} />
      <Modal
        open={!!removing}
        onOpenChange={(o) => !o && setRemoving(null)}
        title={x.remove}
        description={removing?.title}
      >
        <div className="flex justify-end gap-2 px-5 py-4">
          <Button variant="outline" onClick={() => setRemoving(null)}>
            {t.common.cancel}
          </Button>
          <Button
            variant="destructive"
            disabled={m.busy}
            onClick={async () => {
              if (!removing) return;
              const ok = await m.act(
                () => api(`/api/tests/${removing.id}`, { method: "DELETE" }),
                x.removed,
              );
              setRemoving(null);
              if (ok) reload();
            }}
          >
            <Trash2 /> {x.remove}
          </Button>
        </div>
      </Modal>
    </>
  );
}

function TestBuilder({
  id,
  onClose,
  onSaved,
}: {
  id: string | "new" | null;
  onClose: () => void;
  onSaved: () => void;
}) {
  const lookups = useApi<{ items: { id: string; name: string }[] }>(
    id ? "/api/tests/subjects" : "",
  );
  const existing = useApi<TestDetail>(id && id !== "new" ? `/api/tests/${id}` : "");
  const [form, setForm] = useState({ subjectId: "", topic: "", title: "", minutes: "15" });
  const [qs, setQs] = useState<QDraft[]>([newQ()]);
  const m = useMutation();

  useEffect(() => {
    if (!id) return;
    if (id === "new") {
      setForm({ subjectId: "", topic: "", title: "", minutes: "15" });
      setQs([newQ()]);
    } else if (existing.data) {
      const d = existing.data;
      setForm({
        subjectId: d.subjectId,
        topic: d.topic,
        title: d.title,
        minutes: String(d.minutes),
      });
      setQs(
        d.questions.map((q) => ({
          text: q.text,
          type: q.type,
          options: q.options.length ? q.options : ["", ""],
          answer: q.answer ?? [],
        })),
      );
    }
    m.setFieldErrors({});
  }, [id, existing.data]);

  const upd = (i: number, patch: Partial<QDraft>) =>
    setQs((all) => all.map((q, j) => (j === i ? { ...q, ...patch } : q)));
  const err = m.fieldErrors;

  return (
    <Modal
      open={!!id}
      onOpenChange={(o) => !o && onClose()}
      title={id === "new" ? x.form.createTitle : x.form.editTitle}
    >
      <form
        className="space-y-4 overflow-y-auto px-5 py-4"
        onSubmit={async (e) => {
          e.preventDefault();
          const body = {
            ...form,
            minutes: Number(form.minutes),
            questions: qs.map((q) => ({
              text: q.text,
              type: q.type,
              options: q.type === "short" ? [] : q.options,
              answer: q.type === "short" ? q.answer.filter((a) => a.trim()) : q.answer,
            })),
          };
          const ok = await m.act(
            () =>
              id === "new"
                ? api("/api/tests", { method: "POST", body })
                : api(`/api/tests/${id}`, { method: "PUT", body }),
            x.form.saved,
          );
          if (ok) onSaved();
        }}
      >
        <div className="grid grid-cols-2 gap-3">
          <div>
            <Label htmlFor="t-subject">{x.form.subject}</Label>
            <Select
              id="t-subject"
              className="mt-1.5"
              value={form.subjectId}
              onChange={(e) => setForm((f) => ({ ...f, subjectId: e.target.value }))}
              required
            >
              <option value="">—</option>
              {(lookups.data?.items ?? []).map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </Select>
            {err.subjectId && <p className="mt-1 text-xs text-destructive">{err.subjectId}</p>}
          </div>
          <div>
            <Label htmlFor="t-min">{x.form.minutes}</Label>
            <Input
              id="t-min"
              type="number"
              min={1}
              max={180}
              className="mt-1.5"
              value={form.minutes}
              onChange={(e) => setForm((f) => ({ ...f, minutes: e.target.value }))}
              required
            />
          </div>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <Label htmlFor="t-topic">{x.form.topic}</Label>
            <Input
              id="t-topic"
              className="mt-1.5"
              value={form.topic}
              onChange={(e) => setForm((f) => ({ ...f, topic: e.target.value }))}
              required
            />
          </div>
          <div>
            <Label htmlFor="t-title">{x.form.title}</Label>
            <Input
              id="t-title"
              className="mt-1.5"
              value={form.title}
              onChange={(e) => setForm((f) => ({ ...f, title: e.target.value }))}
              required
            />
          </div>
        </div>

        {qs.map((q, i) => (
          <fieldset key={i} className="space-y-2 rounded-md border p-3">
            <div className="flex items-center justify-between gap-2">
              <legend className="text-sm font-semibold">{x.form.question(i + 1)}</legend>
              {qs.length > 1 && (
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  aria-label={x.form.removeQuestion}
                  onClick={() => setQs((all) => all.filter((_, j) => j !== i))}
                >
                  <Trash2 />
                </Button>
              )}
            </div>
            <Input
              aria-label={x.form.text}
              placeholder={x.form.text}
              value={q.text}
              onChange={(e) => upd(i, { text: e.target.value })}
              required
            />
            <Select
              aria-label={x.form.type}
              value={q.type}
              onChange={(e) => {
                const type = e.target.value as QuestionType;
                upd(i, { type, answer: type === "short" ? [""] : ["0"] });
              }}
            >
              {(["single", "multi", "short"] as const).map((ty) => (
                <option key={ty} value={ty}>
                  {x.form.types[ty]}
                </option>
              ))}
            </Select>
            {q.type === "short" ? (
              <div>
                <Label htmlFor={`sa-${i}`} className="text-xs text-muted-foreground">
                  {x.form.shortAnswers}
                </Label>
                <textarea
                  id={`sa-${i}`}
                  className="mt-1 w-full rounded-md border bg-background px-3 py-2 text-sm"
                  rows={2}
                  value={q.answer.join("\n")}
                  onChange={(e) => upd(i, { answer: e.target.value.split("\n") })}
                />
              </div>
            ) : (
              <ul className="space-y-1.5">
                {q.options.map((o, oi) => {
                  const checked = q.answer.includes(String(oi));
                  return (
                    <li key={oi} className="flex items-center gap-2">
                      <input
                        type={q.type === "single" ? "radio" : "checkbox"}
                        name={`q-${i}`}
                        aria-label={`${x.form.correct}: ${x.form.option(oi + 1)}`}
                        checked={checked}
                        onChange={() =>
                          upd(i, {
                            answer:
                              q.type === "single"
                                ? [String(oi)]
                                : checked
                                  ? q.answer.filter((a) => a !== String(oi))
                                  : [...q.answer, String(oi)],
                          })
                        }
                      />
                      <Input
                        aria-label={x.form.option(oi + 1)}
                        placeholder={x.form.option(oi + 1)}
                        value={o}
                        onChange={(e) =>
                          upd(i, {
                            options: q.options.map((v, k) => (k === oi ? e.target.value : v)),
                          })
                        }
                        required
                      />
                    </li>
                  );
                })}
                {q.options.length < 6 && (
                  <li>
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      onClick={() => upd(i, { options: [...q.options, ""] })}
                    >
                      <Plus /> {x.form.addOption}
                    </Button>
                  </li>
                )}
              </ul>
            )}
          </fieldset>
        ))}
        {err.questions && <p className="text-xs text-destructive">{err.questions}</p>}
        <Button
          type="button"
          variant="outline"
          disabled={qs.length >= 50}
          onClick={() => setQs((all) => [...all, newQ()])}
        >
          <Plus /> {x.form.addQuestion}
        </Button>
        <div className="flex justify-end gap-2">
          <Button type="button" variant="outline" onClick={onClose}>
            {t.common.cancel}
          </Button>
          <Button type="submit" disabled={m.busy}>
            {x.form.save}
          </Button>
        </div>
      </form>
    </Modal>
  );
}

function ResultsDialog({ test, onClose }: { test: TestListItem | null; onClose: () => void }) {
  const q = useApi<{ items: TestAttemptRow[] }>(test ? `/api/tests/${test.id}/results` : "");
  const items = q.data?.items ?? [];
  return (
    <Modal
      open={!!test}
      onOpenChange={(o) => !o && onClose()}
      title={x.results}
      description={test?.title}
    >
      <div className="overflow-y-auto px-5 py-4">
        <LoadState
          loading={q.loading}
          error={q.error}
          empty={items.length === 0}
          emptyTitle={x.noResults}
          onRetry={q.reload}
        >
          <ul className="divide-y text-sm">
            {items.map((r) => (
              <li key={r.id} className="flex items-center justify-between gap-3 py-2">
                <div>
                  <p className="font-medium">{r.studentName}</p>
                  <p className="text-xs text-muted-foreground">
                    {r.className ?? "—"} · {dateLabel(r.submittedAt)} · {r.minutes}′
                  </p>
                </div>
                <span
                  className={cn(
                    "font-bold tabular-nums",
                    r.score < 60 ? "text-destructive" : "text-success",
                  )}
                >
                  {r.score}%{" "}
                  <span className="text-xs font-normal text-muted-foreground">
                    ({r.correct}/{r.total})
                  </span>
                </span>
              </li>
            ))}
          </ul>
        </LoadState>
      </div>
    </Modal>
  );
}

// ================= O'quvchi: testlar va topshirish =================

export function StudentTests() {
  const q = useApi<{ items: TestListItem[] }>("/api/tests");
  const [active, setActive] = useState<string | null>(null);
  const items = q.data?.items ?? [];
  if (active)
    return (
      <TakeTest
        id={active}
        onBack={() => {
          setActive(null);
          void q.reload();
        }}
      />
    );
  return (
    <div className="space-y-4">
      <LoadState
        loading={q.loading}
        error={q.error}
        empty={items.length === 0}
        emptyTitle={x.studentEmpty}
        emptyHint={x.studentEmptyHint}
        onRetry={q.reload}
      >
        <ul className="grid gap-3 md:grid-cols-2">
          {items.map((it) => (
            <li key={it.id} className="rounded-lg border bg-card p-4">
              <p className="font-semibold">{it.title}</p>
              <p className="mt-0.5 text-xs text-muted-foreground">
                {it.subject} · {it.topic} · {x.questionsCount(it.questions)} ·{" "}
                {x.minutes(it.minutes)}
              </p>
              <div className="mt-3">
                {it.mine?.status === "topshirildi" ? (
                  <Badge variant={(it.mine.score ?? 0) >= 60 ? "success" : "warning"}>
                    {x.take.done(it.mine.score ?? 0)}
                  </Badge>
                ) : (
                  <Button size="sm" onClick={() => setActive(it.id)}>
                    <Clock /> {it.mine ? x.take.continue : x.take.start}
                  </Button>
                )}
              </div>
            </li>
          ))}
        </ul>
      </LoadState>
    </div>
  );
}

function TakeTest({ id, onBack }: { id: string; onBack: () => void }) {
  const [session, setSession] = useState<TestSession | null>(null);
  const [answers, setAnswers] = useState<Record<string, string[]>>({});
  const [result, setResult] = useState<TestResult | null>(null);
  const [confirm, setConfirm] = useState(false);
  const [now, setNow] = useState(Date.now());
  const m = useMutation();

  useEffect(() => {
    void (async () => {
      const r = await m.run(
        () => api<TestSession>(`/api/tests/${id}/start`, { method: "POST", body: {} }),
        x.take.start,
      );
      if (r.ok && r.data) {
        setSession(r.data);
        setAnswers(r.data.answers);
      } else onBack();
    })();
  }, [id]);

  const submit = useCallback(async () => {
    setConfirm(false);
    const r = await m.run(
      () => api<TestResult>(`/api/tests/${id}/submit`, { method: "POST", body: { answers } }),
      x.take.submit,
    );
    if (r.ok && r.data) setResult(r.data);
  }, [answers, id, m]);

  const left = session ? Math.max(0, new Date(session.deadline).getTime() - now) : 0;
  useEffect(() => {
    if (!session || result) return;
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [session, result]);
  useEffect(() => {
    if (session && !result && left === 0 && !m.busy) void submit();
  }, [left, session, result, m.busy, submit]);

  if (!session) return null;
  const mm = `${String(Math.floor(left / 60000)).padStart(2, "0")}:${String(Math.floor((left % 60000) / 1000)).padStart(2, "0")}`;

  if (result)
    return (
      <Card>
        <CardHeader
          title={`${x.take.result}: ${session.test.title}`}
          description={x.take.score(result.score, result.correct, result.total)}
        />
        <CardContent>
          <ol className="space-y-3">
            {session.test.questions.map((q, i) => {
              const r = result.review.find((v) => v.questionId === q.id);
              const show = (vals: string[]) =>
                q.type === "short"
                  ? vals.join(", ")
                  : vals.map((v) => q.options[Number(v)]).join(", ");
              return (
                <li key={q.id} className="rounded-md border p-3 text-sm">
                  <p className="flex items-start gap-2 font-medium">
                    {r?.correct ? (
                      <CheckCircle2 className="mt-0.5 size-4 text-success" aria-hidden />
                    ) : (
                      <XCircle className="mt-0.5 size-4 text-destructive" aria-hidden />
                    )}
                    {i + 1}. {q.text}
                  </p>
                  <p className="mt-1 text-xs text-muted-foreground">
                    {x.take.yourAnswer}: {r?.given.length ? show(r.given) : "—"}
                  </p>
                  {!r?.correct && (
                    <p className="text-xs text-success">
                      {x.take.correctAnswer}: {r ? show(r.answer) : "—"}
                    </p>
                  )}
                </li>
              );
            })}
          </ol>
          <Button className="mt-4" variant="outline" onClick={onBack}>
            {x.take.back}
          </Button>
        </CardContent>
      </Card>
    );

  return (
    <div className="space-y-4">
      <div className="sticky top-2 z-10 flex items-center justify-between gap-3 rounded-lg border bg-card px-4 py-3 shadow-sm">
        <div>
          <p className="font-semibold">{session.test.title}</p>
          <p className="text-xs text-muted-foreground">
            {session.test.subject} · {session.test.topic}
          </p>
        </div>
        <span
          role="timer"
          className={cn("font-bold tabular-nums", left < 60_000 ? "text-destructive" : "")}
        >
          {x.take.timeLeft(mm)}
        </span>
      </div>
      <ol className="space-y-3">
        {session.test.questions.map((q, i) => (
          <li key={q.id} className="rounded-lg border bg-card p-4">
            <p className="font-medium">
              {i + 1}. {q.text}
            </p>
            {q.type === "short" ? (
              <Input
                className="mt-2"
                aria-label={x.take.answerPlaceholder}
                placeholder={x.take.answerPlaceholder}
                value={answers[q.id]?.[0] ?? ""}
                onChange={(e) => setAnswers((a) => ({ ...a, [q.id]: [e.target.value] }))}
              />
            ) : (
              <ul className="mt-2 space-y-1.5">
                {q.options.map((o, oi) => {
                  const v = String(oi);
                  const checked = (answers[q.id] ?? []).includes(v);
                  return (
                    <li key={oi}>
                      <label className="flex cursor-pointer items-center gap-2 rounded-md border px-3 py-2 text-sm has-[:checked]:border-primary has-[:checked]:bg-surface-soft/50">
                        <input
                          type={q.type === "single" ? "radio" : "checkbox"}
                          name={`ans-${q.id}`}
                          checked={checked}
                          onChange={() =>
                            setAnswers((a) => ({
                              ...a,
                              [q.id]:
                                q.type === "single"
                                  ? [v]
                                  : checked
                                    ? (a[q.id] ?? []).filter((y) => y !== v)
                                    : [...(a[q.id] ?? []), v],
                            }))
                          }
                        />
                        {o}
                      </label>
                    </li>
                  );
                })}
              </ul>
            )}
          </li>
        ))}
      </ol>
      <div className="flex justify-end">
        <Button disabled={m.busy} onClick={() => setConfirm(true)}>
          <Send /> {x.take.submit}
        </Button>
      </div>
      <Modal
        open={confirm}
        onOpenChange={setConfirm}
        title={x.take.submit}
        description={x.take.confirm}
      >
        <div className="flex justify-end gap-2 px-5 py-4">
          <Button variant="outline" onClick={() => setConfirm(false)}>
            {t.common.cancel}
          </Button>
          <Button disabled={m.busy} onClick={() => void submit()}>
            {x.take.submit}
          </Button>
        </div>
      </Modal>
    </div>
  );
}
