"use client";

import { type ReactNode, useCallback, useEffect, useRef, useState } from "react";
import {
  ChevronDown,
  ChevronUp,
  Clock,
  Eye,
  ImagePlus,
  Pencil,
  Plus,
  Send,
  Sigma,
  Trash2,
  Undo2,
  Users,
} from "lucide-react";
import type {
  QuestionType,
  TestAttemptRow,
  TestDetail,
  TestImageInfo,
  TestListItem,
  TestQuestion,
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
import { hasMarkup } from "@/lib/math-markup";
import { cn } from "@/lib/utils";
import { MathContent } from "./math-content";

const x = t.testsLive;
const dateLabel = (iso: string) => iso.slice(0, 10).split("-").reverse().join(".");

// ================= Xodimlar: test tuzish, nashr, natijalar =================

type QDraft = {
  text: string;
  type: QuestionType;
  options: string[];
  answer: string[];
  explanation: string;
};
const newQ = (): QDraft => ({
  text: "",
  type: "single",
  options: ["", "", "", ""],
  answer: ["0"],
  explanation: "",
});

export function TestsManager() {
  const q = useApi<{ items: TestListItem[] }>("/api/tests");
  const stats = useApi<{ items: TopicStat[] }>("/api/tests/stats");
  const [edit, setEdit] = useState<string | "new" | null>(null);
  const [results, setResults] = useState<TestListItem | null>(null);
  const [viewing, setViewing] = useState<TestListItem | null>(null);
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
                      <Button size="sm" variant="outline" onClick={() => setViewing(it)}>
                        <Eye /> {x.view}
                      </Button>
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
      <ViewDialog test={viewing} onClose={() => setViewing(null)} />
      <Modal
        open={!!removing}
        onOpenChange={(o) => !o && setRemoving(null)}
        title={x.remove}
        description={removing?.title}
      >
        <div className="flex justify-end gap-2">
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

/** Matn maydoni + chizma yuklash + oldindan ko'rish (formula, jadval, rasm) */
function MarkupField({
  id,
  label,
  value,
  onChange,
  rows = 3,
  required,
  single,
}: {
  id: string;
  label: string;
  value: string;
  onChange: (v: string) => void;
  rows?: number;
  required?: boolean;
  /** Variant: bir qatorli ko'rinish, rasm tugmasisiz */
  single?: boolean;
}) {
  const ref = useRef<HTMLTextAreaElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const m = useMutation();
  const showPreview = !single || hasMarkup(value);

  const upload = async (file: File) => {
    const data = await new Promise<string>((res, rej) => {
      const r = new FileReader();
      r.onload = () => res(String(r.result));
      r.onerror = () => rej(r.error);
      r.readAsDataURL(file);
    });
    const out = await m.run(
      () =>
        api<TestImageInfo>("/api/tests/images", {
          method: "POST",
          body: { mime: file.type, data },
        }),
      x.form.imageAdded,
    );
    if (!out.ok || !out.data) return;
    const el = ref.current;
    const at = el ? el.selectionEnd : value.length;
    const before = value.slice(0, at);
    const sep = before && !before.endsWith("\n") ? "\n" : "";
    onChange(`${before}${sep}${out.data.token}\n${value.slice(at)}`);
  };

  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between gap-2">
        <Label htmlFor={id} className={single ? "sr-only" : "text-xs text-muted-foreground"}>
          {label}
        </Label>
        {!single && (
          <>
            <Button
              type="button"
              size="sm"
              variant="ghost"
              disabled={m.busy}
              onClick={() => fileRef.current?.click()}
            >
              <ImagePlus /> {m.busy ? x.form.imageUploading : x.form.addImage}
            </Button>
            <input
              ref={fileRef}
              type="file"
              accept="image/png,image/jpeg,image/webp"
              className="hidden"
              aria-label={x.form.addImage}
              onChange={(e) => {
                const file = e.target.files?.[0];
                e.target.value = "";
                if (file) void upload(file);
              }}
            />
          </>
        )}
      </div>
      <textarea
        ref={ref}
        id={id}
        rows={single ? 1 : rows}
        placeholder={label}
        className="w-full rounded-md border bg-background px-3 py-2 font-mono text-sm leading-relaxed"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        required={required}
      />
      {m.fieldErrors.image && <p className="text-xs text-destructive">{m.fieldErrors.image}</p>}
      {showPreview && (
        <div className="rounded-md border border-dashed bg-muted/30 px-3 py-2 text-sm">
          <p className="mb-1 text-[11px] font-medium tracking-wide text-muted-foreground uppercase">
            {x.form.preview}
          </p>
          {value.trim() ? (
            <MathContent text={value} />
          ) : (
            <p className="text-xs text-muted-foreground">{x.form.previewEmpty}</p>
          )}
        </div>
      )}
    </div>
  );
}

function FormulaHelp() {
  return (
    <details className="rounded-md border bg-surface-soft/30 px-3 py-2 text-sm">
      <summary className="cursor-pointer font-medium">
        <Sigma className="mr-1 inline size-4 align-[-3px]" aria-hidden /> {x.form.help}
      </summary>
      <p className="mt-2 text-xs text-muted-foreground">{x.form.imageHint}</p>
      <div className="mt-2 overflow-x-auto">
        <table className="w-full text-xs">
          <tbody>
            {x.form.helpRows.map(([name, code]) => (
              <tr key={name} className="border-t align-top">
                <td className="py-1.5 pr-3 font-medium whitespace-nowrap">{name}</td>
                <td className="py-1.5 pr-3">
                  <code className="font-mono break-all whitespace-pre-wrap">{code}</code>
                </td>
                <td className="py-1.5">
                  <MathContent text={code} compact />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </details>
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
          explanation: q.explanation ?? "",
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
      size="xl"
    >
      <form
        className="space-y-4"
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
              explanation: q.explanation.trim() || undefined,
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
        <div className="grid gap-3 sm:grid-cols-2">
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

        <FormulaHelp />

        {qs.map((q, i) => (
          <fieldset key={i} className="space-y-3 rounded-md border p-3">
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
            <MarkupField
              id={`q-text-${i}`}
              label={x.form.text}
              value={q.text}
              onChange={(text) => upd(i, { text })}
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
              <ul className="space-y-2">
                {q.options.map((o, oi) => {
                  const checked = q.answer.includes(String(oi));
                  return (
                    <li key={oi} className="flex items-start gap-2">
                      <input
                        type={q.type === "single" ? "radio" : "checkbox"}
                        name={`q-${i}`}
                        className="mt-3"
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
                      <span className="mt-2.5 w-5 shrink-0 text-sm font-semibold text-muted-foreground">
                        {LETTERS[oi]}
                      </span>
                      <div className="min-w-0 flex-1">
                        <MarkupField
                          id={`q-${i}-o-${oi}`}
                          label={x.form.option(oi + 1)}
                          value={o}
                          onChange={(v) =>
                            upd(i, { options: q.options.map((val, k) => (k === oi ? v : val)) })
                          }
                          required
                          single
                        />
                      </div>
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
            <MarkupField
              id={`q-exp-${i}`}
              label={x.form.explanation}
              value={q.explanation}
              onChange={(explanation) => upd(i, { explanation })}
              rows={2}
            />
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
        <div className="sticky -bottom-4 -mx-5 -mb-4 flex justify-end gap-2 border-t bg-card px-5 py-3">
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

/** Xodimlar: test savollarini to'g'ri javob va tushuntirish bilan ko'rish */
function ViewDialog({ test, onClose }: { test: TestListItem | null; onClose: () => void }) {
  const q = useApi<TestDetail>(test ? `/api/tests/${test.id}` : "");
  return (
    <Modal
      open={!!test}
      onOpenChange={(o) => !o && onClose()}
      title={x.viewTitle}
      description={test?.title}
      size="xl"
    >
      <LoadState
        loading={q.loading}
        error={q.error}
        empty={!!q.data && q.data.questions.length === 0}
        emptyTitle={x.empty}
        onRetry={q.reload}
      >
        <ol className="space-y-4">
          {(q.data?.questions ?? []).map((qq, i) => (
            <QuestionCard key={qq.id} index={i} q={qq}>
              <OptionList q={qq} value={[]} correct={qq.answer ?? []} />
              {qq.type === "short" && (
                <p className="text-sm text-success">
                  {x.take.correctAnswer}: {(qq.answer ?? []).join(", ")}
                </p>
              )}
              {qq.explanation && <Explanation text={qq.explanation} />}
            </QuestionCard>
          ))}
        </ol>
      </LoadState>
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
      <div>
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

const LETTERS = ["A", "B", "C", "D", "E", "F"];

/** Savol kartasi: raqam belgisi + savol matni (formula/jadval/chizma) + bola elementlar */
function QuestionCard({
  index,
  q,
  children,
  id,
  status,
}: {
  index: number;
  q: TestQuestion;
  children: ReactNode;
  id?: string;
  status?: "correct" | "wrong";
}) {
  return (
    <li
      id={id}
      data-q={index}
      className={cn(
        "scroll-mt-20 rounded-xl border bg-card p-4 shadow-sm sm:p-5",
        status === "correct" && "border-success/50",
        status === "wrong" && "border-destructive/40",
      )}
    >
      <div className="flex items-start gap-3">
        <span
          className={cn(
            "flex size-8 shrink-0 items-center justify-center rounded-full text-sm font-bold tabular-nums",
            status === "correct"
              ? "bg-success text-white"
              : status === "wrong"
                ? "bg-destructive text-white"
                : "bg-primary text-primary-foreground",
          )}
          aria-hidden
        >
          {index + 1}
        </span>
        <div className="min-w-0 flex-1 space-y-3">
          <h3 className="sr-only">{x.form.question(index + 1)}</h3>
          <MathContent text={q.text} className="text-[15px] leading-relaxed" />
          {children}
        </div>
      </div>
    </li>
  );
}

/**
 * Variant kartalari. `onToggle` bo'lsa — tanlanadi; `correct` bo'lsa — natija ko'rinishi
 * (to'g'ri — yashil, noto'g'ri tanlangan — qizil).
 */
function OptionList({
  q,
  value,
  onToggle,
  correct,
}: {
  q: TestQuestion;
  value: string[];
  onToggle?: (v: string) => void;
  correct?: string[];
}) {
  if (q.type === "short") return null;
  return (
    <ul
      className="grid gap-2"
      role={onToggle ? (q.type === "single" ? "radiogroup" : "group") : undefined}
    >
      {q.options.map((o, oi) => {
        const v = String(oi);
        const chosen = value.includes(v);
        const isRight = correct?.includes(v);
        const tone = correct
          ? isRight
            ? "border-success bg-success/10"
            : chosen
              ? "border-destructive bg-destructive/10"
              : ""
          : chosen
            ? "border-primary bg-surface-soft/60 ring-1 ring-primary"
            : "hover:border-primary/50 hover:bg-muted/40";
        const body = (
          <>
            <span
              className={cn(
                "flex size-7 shrink-0 items-center justify-center rounded-md border text-xs font-bold",
                chosen && !correct && "border-primary bg-primary text-primary-foreground",
                correct && isRight && "border-success bg-success text-white",
                correct && chosen && !isRight && "border-destructive bg-destructive text-white",
              )}
              aria-hidden
            >
              {LETTERS[oi]}
            </span>
            <MathContent text={o} compact className="flex-1 pt-0.5 text-sm" />
          </>
        );
        return (
          <li key={oi}>
            {onToggle ? (
              <label
                className={cn(
                  "flex cursor-pointer items-start gap-3 rounded-lg border px-3 py-2.5 transition-colors has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-primary",
                  tone,
                )}
              >
                <input
                  type={q.type === "single" ? "radio" : "checkbox"}
                  name={`ans-${q.id}`}
                  className="sr-only"
                  checked={chosen}
                  aria-label={`${LETTERS[oi]}`}
                  onChange={() => onToggle(v)}
                />
                {body}
              </label>
            ) : (
              <div className={cn("flex items-start gap-3 rounded-lg border px-3 py-2.5", tone)}>
                {body}
              </div>
            )}
          </li>
        );
      })}
    </ul>
  );
}

function Explanation({ text }: { text: string }) {
  return (
    <div className="rounded-lg border-l-4 border-accent bg-accent-soft/30 px-3 py-2 text-sm">
      <p className="mb-1 text-xs font-semibold text-accent">{x.take.explanation}</p>
      <MathContent text={text} compact />
    </div>
  );
}

const draftKey = (attemptId: string) => `test-answers:${attemptId}`;

const answeredOf = (q: TestQuestion, a: Record<string, string[]>) =>
  (a[q.id] ?? []).some((v) => v.trim() !== "");

function TakeTest({ id, onBack }: { id: string; onBack: () => void }) {
  const [session, setSession] = useState<TestSession | null>(null);
  const [answers, setAnswers] = useState<Record<string, string[]>>({});
  const [result, setResult] = useState<TestResult | null>(null);
  const [confirm, setConfirm] = useState(false);
  const [now, setNow] = useState(Date.now());
  const [current, setCurrent] = useState(0);
  const [panelOpen, setPanelOpen] = useState(false);
  /** Raqam bosilgandan keyin kuzatuvchi «hozirgi»ni o'zgartirmaydi (foydalanuvchi skroll qilguncha) */
  const lockUntil = useRef(0);
  const m = useMutation();

  useEffect(() => {
    void (async () => {
      const r = await m.run(
        () => api<TestSession>(`/api/tests/${id}/start`, { method: "POST", body: {} }),
        "",
      );
      if (r.ok && r.data) {
        setSession(r.data);
        // Sahifa yangilansa javoblar yo'qolmasin: shu qurilmadagi qoralama bilan birlashtiriladi
        let local: Record<string, string[]> = {};
        try {
          local = JSON.parse(localStorage.getItem(draftKey(r.data.attemptId)) ?? "{}");
        } catch {
          local = {};
        }
        setAnswers({ ...r.data.answers, ...local });
      } else onBack();
    })();
  }, [id]);

  useEffect(() => {
    if (!session || result) return;
    try {
      localStorage.setItem(draftKey(session.attemptId), JSON.stringify(answers));
    } catch {
      /* xotira to'la yoki o'chirilgan — muhim emas */
    }
  }, [answers, session, result]);

  const submit = useCallback(async () => {
    setConfirm(false);
    const r = await m.run(
      () => api<TestResult>(`/api/tests/${id}/submit`, { method: "POST", body: { answers } }),
      x.take.submit,
    );
    if (r.ok && r.data) {
      setResult(r.data);
      if (session) localStorage.removeItem(draftKey(session.attemptId));
      window.scrollTo({ top: 0 });
    }
  }, [answers, id, m, session]);

  const left = session ? Math.max(0, new Date(session.deadline).getTime() - now) : 0;
  useEffect(() => {
    if (!session || result) return;
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [session, result]);
  useEffect(() => {
    if (session && !result && left === 0 && !m.busy) void submit();
  }, [left, session, result, m.busy, submit]);

  // Test yechilayotganini belgilash (dev «Rol» tugmasi pastki panelni to'smasin)
  useEffect(() => {
    if (!session || result) return;
    document.body.dataset.takingTest = "1";
    return () => {
      delete document.body.dataset.takingTest;
    };
  }, [session, result]);

  // Hozirgi savol — ekranda ko'rinib turgan eng yuqoridagisi
  useEffect(() => {
    if (!session || result) return;
    const els = [...document.querySelectorAll<HTMLElement>("[data-q]")];
    const seen = new Map<number, boolean>();
    const io = new IntersectionObserver(
      (entries) => {
        for (const e of entries)
          seen.set(Number(e.target.getAttribute("data-q")), e.isIntersecting);
        const first = [...seen.entries()]
          .filter(([, v]) => v)
          .map(([k]) => k)
          .sort((a, b) => a - b)[0];
        if (first !== undefined && Date.now() > lockUntil.current) setCurrent(first);
      },
      { rootMargin: "-20% 0px -50% 0px" },
    );
    els.forEach((el) => io.observe(el));
    return () => io.disconnect();
  }, [session, result]);

  if (!session) return null;
  const qs = session.test.questions;
  const mm = `${String(Math.floor(left / 60000)).padStart(2, "0")}:${String(Math.floor((left % 60000) / 1000)).padStart(2, "0")}`;
  const answered = qs.filter((q) => answeredOf(q, answers)).length;
  const goTo = (i: number) => {
    setPanelOpen(false);
    setCurrent(i);
    // Raqam bosilgach «hozirgi» shu savolda qoladi — foydalanuvchi o'zi skroll qilguncha
    // (oxirgi savollar ekran tepasiga chiqa olmaydi, kuzatuvchi boshqasini tanlab qo'yardi)
    lockUntil.current = Number.POSITIVE_INFINITY;
    const unlock = () => {
      lockUntil.current = 0;
      for (const ev of ["wheel", "touchmove", "keydown"] as const)
        window.removeEventListener(ev, unlock);
    };
    for (const ev of ["wheel", "touchmove", "keydown"] as const)
      window.addEventListener(ev, unlock, { passive: true });
    document
      .getElementById(`q-${qs[i]!.id}`)
      ?.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  if (result) {
    const review = new Map(result.review.map((r) => [r.questionId, r]));
    return (
      <div className="space-y-4">
        <Card>
          <CardHeader
            title={`${x.take.result}: ${session.test.title}`}
            description={x.take.score(result.score, result.correct, result.total)}
          />
          <CardContent>
            <Button variant="outline" onClick={onBack}>
              {x.take.back}
            </Button>
          </CardContent>
        </Card>
        <ol className="space-y-3">
          {qs.map((q, i) => {
            const r = review.get(q.id);
            return (
              <QuestionCard key={q.id} index={i} q={q} status={r?.correct ? "correct" : "wrong"}>
                <OptionList q={q} value={r?.given ?? []} correct={r?.answer ?? []} />
                {q.type === "short" && (
                  <div className="space-y-0.5 text-sm">
                    <p className="text-muted-foreground">
                      {x.take.yourAnswer}: {r?.given.length ? r.given.join(", ") : "—"}
                    </p>
                    {!r?.correct && (
                      <p className="text-success">
                        {x.take.correctAnswer}: {r ? r.answer.join(", ") : "—"}
                      </p>
                    )}
                  </div>
                )}
                {r?.explanation && <Explanation text={r.explanation} />}
              </QuestionCard>
            );
          })}
        </ol>
        <Button variant="outline" onClick={onBack}>
          {x.take.back}
        </Button>
      </div>
    );
  }

  const timer = (
    <span
      role="timer"
      aria-live="off"
      className={cn(
        "inline-flex items-center gap-1.5 font-bold tabular-nums",
        left < 60_000 ? "text-destructive" : "text-primary",
      )}
    >
      <Clock className="size-4" aria-hidden /> {mm}
    </span>
  );

  const grid = (
    <div className="grid grid-cols-6 gap-1.5 sm:grid-cols-8 lg:grid-cols-5">
      {qs.map((q, i) => {
        const done = answeredOf(q, answers);
        return (
          <button
            key={q.id}
            type="button"
            onClick={() => goTo(i)}
            aria-label={x.take.goTo(i + 1)}
            aria-current={current === i ? "step" : undefined}
            className={cn(
              "flex h-9 items-center justify-center rounded-md border text-sm font-semibold tabular-nums transition-colors",
              done
                ? "border-primary bg-primary text-primary-foreground"
                : "bg-background hover:bg-muted",
              current === i && "ring-2 ring-accent ring-offset-1",
            )}
          >
            {i + 1}
          </button>
        );
      })}
    </div>
  );

  const legend = (
    <ul className="flex flex-wrap gap-x-3 gap-y-1 text-[11px] text-muted-foreground">
      <li className="flex items-center gap-1">
        <span className="size-3 rounded-sm bg-primary" aria-hidden /> {x.take.legendAnswered}
      </li>
      <li className="flex items-center gap-1">
        <span className="size-3 rounded-sm border bg-background" aria-hidden /> {x.take.legendEmpty}
      </li>
      <li className="flex items-center gap-1">
        <span className="size-3 rounded-sm ring-2 ring-accent" aria-hidden /> {x.take.legendCurrent}
      </li>
    </ul>
  );

  const progress = (
    <div>
      <p className="text-xs font-medium">{x.take.answered(answered, qs.length)}</p>
      <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-muted">
        <div
          className="h-full rounded-full bg-primary transition-all"
          style={{ width: `${qs.length ? (answered / qs.length) * 100 : 0}%` }}
        />
      </div>
    </div>
  );

  const finish = (
    <Button className="w-full" disabled={m.busy} onClick={() => setConfirm(true)}>
      <Send /> {x.take.finish}
    </Button>
  );

  return (
    <div className="grid gap-6 pb-28 lg:grid-cols-[minmax(0,1fr)_280px] lg:pb-0">
      <div className="min-w-0 space-y-4">
        <div className="rounded-xl border bg-card px-4 py-3 shadow-sm">
          <p className="font-semibold">{session.test.title}</p>
          <p className="text-xs text-muted-foreground">
            {session.test.subject} · {session.test.topic} · {x.questionsCount(qs.length)}
          </p>
        </div>
        <ol className="space-y-4">
          {qs.map((q, i) => (
            <QuestionCard key={q.id} id={`q-${q.id}`} index={i} q={q}>
              {q.type === "short" ? (
                <Input
                  aria-label={x.take.answerPlaceholder}
                  placeholder={x.take.answerPlaceholder}
                  value={answers[q.id]?.[0] ?? ""}
                  onChange={(e) => setAnswers((a) => ({ ...a, [q.id]: [e.target.value] }))}
                />
              ) : (
                <OptionList
                  q={q}
                  value={answers[q.id] ?? []}
                  onToggle={(v) =>
                    setAnswers((a) => {
                      const cur = a[q.id] ?? [];
                      return {
                        ...a,
                        [q.id]:
                          q.type === "single"
                            ? [v]
                            : cur.includes(v)
                              ? cur.filter((y) => y !== v)
                              : [...cur, v],
                      };
                    })
                  }
                />
              )}
            </QuestionCard>
          ))}
        </ol>
      </div>

      {/* Katta ekran: o'ng tomonda yopishqoq panel */}
      <aside className="hidden lg:block" aria-label={x.take.panel}>
        <div className="sticky top-20 space-y-4 rounded-xl border bg-card p-4 shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-xs text-muted-foreground">{x.take.timeLabel}</span>
            <span className="text-xl">{timer}</span>
          </div>
          {progress}
          {grid}
          {legend}
          {finish}
        </div>
      </aside>

      {/* Mobil/planshet: pastda yig'iladigan panel */}
      <div
        className="fixed inset-x-0 bottom-[calc(4rem+env(safe-area-inset-bottom))] z-30 border-t bg-card shadow-overlay md:bottom-0 lg:hidden"
        role="region"
        aria-label={x.take.panel}
      >
        {panelOpen && (
          <div
            id="take-panel"
            className="max-h-[50vh] space-y-3 overflow-y-auto border-b px-4 py-3"
          >
            {progress}
            {grid}
            {legend}
          </div>
        )}
        <div className="flex items-center gap-3 px-4 py-2.5">
          {timer}
          <button
            type="button"
            className="flex flex-1 items-center justify-center gap-1 rounded-md border px-2 py-1.5 text-xs font-medium tabular-nums"
            aria-expanded={panelOpen}
            aria-controls="take-panel"
            aria-label={panelOpen ? x.take.hidePanel : x.take.showPanel}
            onClick={() => setPanelOpen((o) => !o)}
          >
            {answered}/{qs.length}
            {panelOpen ? <ChevronDown className="size-4" /> : <ChevronUp className="size-4" />}
          </button>
          <Button size="sm" disabled={m.busy} onClick={() => setConfirm(true)}>
            <Send /> {x.take.finish}
          </Button>
        </div>
      </div>

      <Modal
        open={confirm}
        onOpenChange={setConfirm}
        title={x.take.finish}
        description={x.take.confirmUnanswered(qs.length - answered)}
      >
        <div className="flex justify-end gap-2">
          <Button variant="outline" onClick={() => setConfirm(false)}>
            {t.common.cancel}
          </Button>
          <Button disabled={m.busy} onClick={() => void submit()}>
            {x.take.finish}
          </Button>
        </div>
      </Modal>
    </div>
  );
}
