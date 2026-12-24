"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  FileText,
  Loader2,
  Pencil,
  RefreshCw,
  Shapes,
  Sparkles,
  Trash2,
  Upload,
  ImagePlus,
  PenLine,
} from "lucide-react";
import {
  AI_DEFAULT_QUESTIONS,
  AI_MAX_QUESTIONS,
  AI_PDF_MAX_BYTES,
  AI_QUESTION_PRESETS,
  type AiDraftQuestion,
  type AiJobDetail,
  type AiJobListItem,
  type AiUploadTicket,
  type AiUsageInfo,
  type TestImageInfo,
  type TestListItem,
  splitEvenly,
} from "@toshbekov/shared";
import { LoadState, useMutation } from "@/components/api/api-state";
import { useToast } from "@/components/ui/toast";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Input, Label, Select } from "@/components/ui/form";
import { Modal } from "@/components/ui/modal";
import { API_BASE } from "@/config/api";
import { t } from "@/i18n";
import { api, ApiRequestError, useApi } from "@/lib/api";
import { cn } from "@/lib/utils";
import { MarkupField } from "./markup-field";
import { MathContent } from "./math-content";

const a = t.testsAi;
const LETTERS = "ABCDEF";
const RUNNING = new Set(["topics_queued", "topics_running", "gen_queued", "generating"]);
const POLL_MS = 3000;

const statusVariant = (s: string) =>
  s === "failed"
    ? "danger"
    : s === "review" || s === "topics_ready"
      ? "warning"
      : s === "added"
        ? "success"
        : "info";

// ================= Yuklash oynasi =================

/** PDF ni brauzerda oldindan tekshirish: turi, hajmi va fayl boshidagi `%PDF-` */
async function precheck(file: File): Promise<string | null> {
  const isPdf = file.type === "application/pdf" || /\.pdf$/i.test(file.name);
  if (!isPdf) return a.errNotPdf;
  if (file.size > AI_PDF_MAX_BYTES) return a.errTooBig(AI_PDF_MAX_BYTES / 1024 / 1024);
  const head = await file.slice(0, 1024).text();
  return head.includes("%PDF-") ? null : a.errNotPdf;
}

/** XHR bilan yuklash (foiz ko'rsatish uchun); xato bo'lsa ApiRequestError */
function sendPdf(url: string, ticket: string, file: File, onProgress: (p: number) => void) {
  return new Promise<{ id: string }>((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("POST", url);
    xhr.setRequestHeader("content-type", "application/pdf");
    xhr.setRequestHeader("x-upload-ticket", ticket);
    xhr.upload.onprogress = (e) =>
      e.lengthComputable && onProgress(Math.round((e.loaded / e.total) * 100));
    xhr.onerror = () => reject(new ApiRequestError("NETWORK", a.errUpload, 0));
    xhr.onload = () => {
      let json: {
        id?: string;
        error?: { code: string; message: string; details?: Record<string, string> };
      } = {};
      try {
        json = JSON.parse(xhr.responseText);
      } catch {
        /* bo'sh javob */
      }
      if (xhr.status >= 200 && xhr.status < 300 && json.id) return resolve({ id: json.id });
      const detail = json.error?.details ? Object.values(json.error.details)[0] : undefined;
      reject(
        new ApiRequestError(
          "INTERNAL",
          detail ?? json.error?.message ?? (xhr.status === 413 ? a.errTooBig(20) : a.errUpload),
          xhr.status,
        ),
      );
    };
    xhr.send(file);
  });
}

function UploadDialog({
  open,
  onClose,
  onCreated,
}: {
  open: boolean;
  onClose: () => void;
  onCreated: (id: string) => void;
}) {
  const subjects = useApi<{ items: { id: string; name: string }[] }>(
    open ? "/api/tests/subjects" : "",
  );
  const usage = useApi<AiUsageInfo>(open ? "/api/tests/ai/usage" : "");
  const [subjectId, setSubjectId] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [progress, setProgress] = useState<number | null>(null);
  const { push } = useToast();
  const items = subjects.data?.items ?? [];
  const sid = subjectId || items[0]?.id || "";
  const u = usage.data;
  const limitReached = !!u && u.todayUsed >= u.dailyLimit;

  const reset = () => {
    setFile(null);
    setError(null);
    setProgress(null);
  };

  const submit = async () => {
    if (!file || !sid) return;
    const bad = await precheck(file);
    if (bad) return setError(bad);
    setError(null);
    setProgress(0);
    try {
      const tk = await api<AiUploadTicket>("/api/tests/ai/upload-ticket", {
        method: "POST",
        body: { subjectId: sid, fileName: file.name, size: file.size },
      });
      const url = tk.uploadUrl ?? `${API_BASE}/api/tests/ai/upload`;
      const out = await sendPdf(url, tk.ticket, file, setProgress);
      push({ kind: "success", title: a.uploaded });
      reset();
      onCreated(out.id);
    } catch (e) {
      setProgress(null);
      setError(e instanceof ApiRequestError ? e.message : a.errUpload);
    }
  };

  return (
    <Modal
      open={open}
      onOpenChange={(o) => {
        if (!o && progress === null) {
          reset();
          onClose();
        }
      }}
      title={a.title}
      description={a.description}
    >
      <div className="space-y-4">
        <p className="rounded-md border border-warning/40 bg-warning-soft px-3 py-2 text-sm text-warning">
          {a.rights}
        </p>
        {u && !u.configured && (
          <p className="rounded-md bg-destructive-soft px-3 py-2 text-sm text-destructive">
            {a.notConfigured}
          </p>
        )}
        <div className="space-y-1.5">
          <Label htmlFor="ai-subject">{a.subject}</Label>
          <Select id="ai-subject" value={sid} onChange={(e) => setSubjectId(e.target.value)}>
            {items.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </Select>
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="ai-file">{a.file}</Label>
          <input
            id="ai-file"
            type="file"
            accept="application/pdf,.pdf"
            className="block w-full rounded-md border bg-background text-sm file:mr-3 file:border-0 file:bg-secondary file:px-3 file:py-2 file:font-medium"
            onChange={async (e) => {
              const f = e.target.files?.[0] ?? null;
              setFile(f);
              setError(f ? await precheck(f) : null);
            }}
          />
          <p className="text-xs text-muted-foreground">
            {a.fileHint(u?.maxMb ?? 20, u?.maxPages ?? 100)}
          </p>
          {error && (
            <p role="alert" className="text-sm text-destructive">
              {error}
            </p>
          )}
        </div>
        {u && (
          <p className="text-xs text-muted-foreground">
            {a.usage(u.todayUsed, u.dailyLimit)} · {a.budget(u.monthSpendUsd, u.monthBudgetUsd)}
          </p>
        )}
        {progress !== null && (
          <div className="space-y-1" aria-live="polite">
            <div className="h-2 overflow-hidden rounded-full bg-muted">
              <div className="h-full bg-primary transition-all" style={{ width: `${progress}%` }} />
            </div>
            <p className="text-xs text-muted-foreground">{a.uploading(progress)}</p>
          </div>
        )}
        <div className="flex flex-wrap justify-end gap-2">
          <Button variant="outline" disabled={progress !== null} onClick={onClose}>
            {t.common.cancel}
          </Button>
          <Button
            disabled={
              !file ||
              !sid ||
              !!error ||
              progress !== null ||
              limitReached ||
              (u ? !u.configured : true)
            }
            onClick={() => void submit()}
          >
            {progress !== null ? <Loader2 className="animate-spin" /> : <Upload />} {a.upload}
          </Button>
        </div>
      </div>
    </Modal>
  );
}

// ================= Oxirgi ishlar =================

export function AiJobsCard({
  onOpen,
  refreshKey,
}: {
  onOpen: (id: string) => void;
  refreshKey: number;
}) {
  const q = useApi<{ items: AiJobListItem[] }>("/api/tests/ai/jobs");
  const { reload } = q;
  useEffect(() => {
    if (refreshKey) void reload();
  }, [refreshKey, reload]);
  const items = q.data?.items ?? [];
  if (q.error?.status === 403) return null;
  return (
    <Card>
      <CardHeader title={a.recent} />
      <CardContent>
        {items.length === 0 ? (
          <p className="text-sm text-muted-foreground">{a.recentEmpty}</p>
        ) : (
          <ul className="divide-y text-sm">
            {items.slice(0, 6).map((j) => (
              <li key={j.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2">
                <FileText className="size-4 shrink-0 text-muted-foreground" aria-hidden />
                <div className="min-w-0 flex-1">
                  <p className="truncate font-medium" title={j.fileName}>
                    {j.fileName}
                  </p>
                  <p className="text-xs text-muted-foreground">
                    {j.subject} · {a.pages(j.pages)} {j.createdBy ? a.by(j.createdBy) : ""}
                  </p>
                </div>
                <Badge variant={statusVariant(j.status)}>{a.status[j.status]}</Badge>
                <Button size="sm" variant="ghost" onClick={() => onOpen(j.id)}>
                  {a.openJob}
                </Button>
              </li>
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}

export function AiOpenButton({ onCreated }: { onCreated: (id: string) => void }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button variant="outline" onClick={() => setOpen(true)}>
        <Sparkles /> {a.open}
      </Button>
      <UploadDialog
        open={open}
        onClose={() => setOpen(false)}
        onCreated={(id) => {
          setOpen(false);
          onCreated(id);
        }}
      />
    </>
  );
}

// ================= Ish sahifasi =================

export function AiJobView({ id, onBack }: { id: string; onBack: () => void }) {
  const q = useApi<AiJobDetail>(`/api/tests/ai/jobs/${id}`);
  const { setData } = q;
  const job = q.data;
  const busy =
    !!job && (RUNNING.has(job.status) || job.drafts.some((d) => d.regenerating || d.diagramBusy));

  // Fon ishi davomida so'rab turish (sahifa yopilsa ham ish serverda davom etadi)
  useEffect(() => {
    if (!busy) return;
    const timer = window.setInterval(async () => {
      try {
        setData(await api<AiJobDetail>(`/api/tests/ai/jobs/${id}`));
      } catch {
        /* keyingi urinishda */
      }
    }, POLL_MS);
    return () => window.clearInterval(timer);
  }, [busy, id, setData]);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <Button variant="ghost" onClick={onBack}>
          <ArrowLeft /> {a.back}
        </Button>
      </div>
      <LoadState
        loading={q.loading && !job}
        error={q.error}
        empty={false}
        emptyTitle=""
        onRetry={q.reload}
      >
        {job && (
          <>
            <Card>
              <CardContent className="flex flex-wrap items-center gap-3 py-4">
                <FileText className="size-5 text-muted-foreground" aria-hidden />
                <div className="min-w-0 flex-1">
                  <p className="truncate font-semibold">{job.fileName}</p>
                  <p className="text-xs text-muted-foreground">
                    {job.subject} · {a.pages(job.pages)} · {a.cost(job.costUsd)}
                  </p>
                </div>
                <Badge variant={statusVariant(job.status)}>{a.status[job.status]}</Badge>
              </CardContent>
            </Card>
            <JobBody job={job} setJob={setData} onBack={onBack} />
          </>
        )}
      </LoadState>
    </div>
  );
}

function JobBody({
  job,
  setJob,
  onBack,
}: {
  job: AiJobDetail;
  setJob: (j: AiJobDetail) => void;
  onBack: () => void;
}) {
  const m = useMutation();
  if (job.status === "topics_queued" || job.status === "topics_running")
    return <Progress text={a.reading} />;
  if (job.status === "gen_queued" || job.status === "generating")
    return (
      <Progress
        text={a.generatingHint}
        title={a.generating(job.generated, job.requested)}
        value={job.requested ? job.generated / job.requested : 0}
      />
    );
  if (job.status === "failed")
    return (
      <Card>
        <CardContent className="space-y-3 py-5">
          <p className="flex items-center gap-2 font-semibold text-destructive">
            <AlertTriangle className="size-5" /> {a.failedTitle}
          </p>
          <p className="text-sm">{job.error}</p>
          {job.canRetry ? (
            <Button
              disabled={m.busy}
              onClick={async () => {
                const r = await m.run(
                  () =>
                    api<AiJobDetail>(`/api/tests/ai/jobs/${job.id}/retry`, {
                      method: "POST",
                      body: {},
                    }),
                  "",
                );
                if (r.data) setJob(r.data);
              }}
            >
              <RefreshCw /> {a.retry}
            </Button>
          ) : (
            <p className="text-sm text-muted-foreground">{a.reupload}</p>
          )}
        </CardContent>
      </Card>
    );
  if (job.status === "topics_ready") return <TopicPicker job={job} setJob={setJob} />;
  if (job.status === "added")
    return (
      <Card>
        <CardContent className="space-y-3 py-5">
          <p className="flex items-center gap-2 font-semibold text-success">
            <CheckCircle2 className="size-5" /> {a.addedTitle}
          </p>
          <p className="text-sm text-muted-foreground">{a.addedHint}</p>
          <Button onClick={onBack}>{a.back}</Button>
        </CardContent>
      </Card>
    );
  return <Review job={job} setJob={setJob} />;
}

function Progress({ text, title, value }: { text: string; title?: string; value?: number }) {
  return (
    <Card>
      <CardContent className="space-y-3 py-6" aria-live="polite">
        <p className="flex items-center gap-2 font-semibold">
          <Loader2 className="size-5 animate-spin text-primary" />{" "}
          {title ?? a.status.topics_running}
        </p>
        {value !== undefined && (
          <div className="h-2 overflow-hidden rounded-full bg-muted">
            <div
              className="h-full bg-primary transition-all"
              style={{ width: `${Math.round(value * 100)}%` }}
            />
          </div>
        )}
        <p className="text-sm text-muted-foreground">{text}</p>
      </CardContent>
    </Card>
  );
}

// ================= Mavzu va son tanlash =================

function TopicPicker({ job, setJob }: { job: AiJobDetail; setJob: (j: AiJobDetail) => void }) {
  const [selected, setSelected] = useState<string[]>(() => job.topics.map((x) => x.name));
  const [preset, setPreset] = useState<number | "custom">(AI_DEFAULT_QUESTIONS);
  const [custom, setCustom] = useState("30");
  const m = useMutation();
  const count = preset === "custom" ? Number(custom) : preset;
  const valid =
    Number.isInteger(count) && count >= Math.max(1, selected.length) && count <= AI_MAX_QUESTIONS;
  const parts = selected.length && valid ? splitEvenly(count, selected.length) : [];
  const toggle = (name: string) =>
    setSelected((s) => (s.includes(name) ? s.filter((x) => x !== name) : [...s, name]));

  return (
    <Card>
      <CardHeader title={a.topicsTitle} description={a.topicsHint} />
      <CardContent className="space-y-5">
        <div className="flex gap-2">
          <Button
            size="sm"
            variant="outline"
            onClick={() => setSelected(job.topics.map((x) => x.name))}
          >
            {a.selectAll}
          </Button>
          <Button size="sm" variant="ghost" onClick={() => setSelected([])}>
            {a.selectNone}
          </Button>
        </div>
        <ul className="grid gap-2 sm:grid-cols-2">
          {job.topics.map((tp) => {
            const on = selected.includes(tp.name);
            return (
              <li key={tp.name}>
                <label
                  className={cn(
                    "flex cursor-pointer gap-3 rounded-lg border p-3 transition-colors",
                    on ? "border-primary bg-surface-soft/40" : "hover:bg-muted/40",
                  )}
                >
                  <input
                    type="checkbox"
                    className="mt-1 size-4 accent-primary"
                    checked={on}
                    onChange={() => toggle(tp.name)}
                  />
                  <span className="min-w-0">
                    <span className="block font-medium">{tp.name}</span>
                    {(tp.summary || tp.pages) && (
                      <span className="block text-xs text-muted-foreground">
                        {tp.summary}
                        {tp.pages ? ` · ${tp.pages}` : ""}
                      </span>
                    )}
                  </span>
                </label>
              </li>
            );
          })}
        </ul>
        <fieldset className="space-y-2">
          <legend className="text-sm font-medium">{a.count}</legend>
          <div className="flex flex-wrap items-center gap-2">
            {AI_QUESTION_PRESETS.map((n) => (
              <Button
                key={n}
                size="sm"
                variant={preset === n ? "default" : "outline"}
                aria-pressed={preset === n}
                onClick={() => setPreset(n)}
              >
                {n}
              </Button>
            ))}
            <Button
              size="sm"
              variant={preset === "custom" ? "default" : "outline"}
              aria-pressed={preset === "custom"}
              onClick={() => setPreset("custom")}
            >
              {a.countCustom}
            </Button>
            {preset === "custom" && (
              <Input
                aria-label={a.count}
                type="number"
                min={1}
                max={AI_MAX_QUESTIONS}
                className="w-24"
                value={custom}
                onChange={(e) => setCustom(e.target.value)}
              />
            )}
          </div>
          <p className="text-xs text-muted-foreground">
            {a.countMax(AI_MAX_QUESTIONS)}
            {parts.length > 1 ? ` · ${a.split(parts)}` : ""}
          </p>
          {(m.fieldErrors.count || m.fieldErrors.topics) && (
            <p className="text-sm text-destructive">
              {m.fieldErrors.count ?? m.fieldErrors.topics}
            </p>
          )}
        </fieldset>
        <Button
          disabled={!selected.length || !valid || m.busy}
          onClick={async () => {
            const r = await m.run(
              () =>
                api<AiJobDetail>(`/api/tests/ai/jobs/${job.id}/generate`, {
                  method: "POST",
                  body: { topics: selected, count },
                }),
              "",
            );
            if (r.data) setJob(r.data);
          }}
        >
          <Sparkles /> {a.generate}
        </Button>
      </CardContent>
    </Card>
  );
}

// ================= Ko'rib chiqish =================

type Filter = "all" | "unsure" | "diagram" | "edited";

function Review({ job, setJob }: { job: AiJobDetail; setJob: (j: AiJobDetail) => void }) {
  const [filter, setFilter] = useState<Filter>("all");
  const [topic, setTopic] = useState("");
  const [adding, setAdding] = useState<string[] | null>(null);
  const [picked, setPicked] = useState<Set<string>>(() => new Set());
  const drafts = job.drafts;
  const pickedIds = drafts.filter((d) => picked.has(d.id)).map((d) => d.id);
  const togglePick = useCallback(
    (id: string) =>
      setPicked((cur) => {
        const next = new Set(cur);
        if (next.has(id)) next.delete(id);
        else next.add(id);
        return next;
      }),
    [],
  );
  const topics = useMemo(() => [...new Set(drafts.map((d) => d.topic))], [drafts]);
  const shown = drafts.filter(
    (d) =>
      (!topic || d.topic === topic) &&
      (filter === "all" ||
        (filter === "unsure" && d.unsure) ||
        (filter === "diagram" && d.diagramCheck) ||
        (filter === "edited" && d.edited)),
  );
  const unsure = drafts.filter((d) => d.unsure).length;
  const diagram = drafts.filter((d) => d.diagramCheck).length;
  const replace = useCallback(
    (d: AiDraftQuestion | null, removeId?: string) =>
      setJob({
        ...job,
        drafts: removeId
          ? job.drafts.filter((x) => x.id !== removeId)
          : job.drafts.map((x) => (d && x.id === d.id ? d : x)),
      }),
    [job, setJob],
  );

  const filters: [Filter, string, number][] = [
    ["all", a.filterAll, drafts.length],
    ["unsure", a.filterUnsure, unsure],
    ["diagram", a.filterDiagram, diagram],
    ["edited", a.filterEdited, drafts.filter((d) => d.edited).length],
  ];

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader title={a.reviewTitle(drafts.length)} description={a.reviewHint} />
        <CardContent className="space-y-3">
          {job.error && (
            <p className="rounded-md bg-warning-soft px-3 py-2 text-sm text-warning">{job.error}</p>
          )}
          <div className="flex flex-wrap items-center gap-2" role="group" aria-label={a.filterAll}>
            {filters.map(([k, label, n]) => (
              <Button
                key={k}
                size="sm"
                variant={filter === k ? "default" : "outline"}
                aria-pressed={filter === k}
                onClick={() => setFilter(k)}
              >
                {label} <span className="tabular-nums opacity-70">{n}</span>
              </Button>
            ))}
            <Button
              size="sm"
              variant="ghost"
              onClick={() =>
                setPicked(pickedIds.length ? new Set() : new Set(shown.map((d) => d.id)))
              }
            >
              {pickedIds.length ? a.pickNone : a.pickAll}
            </Button>
            {topics.length > 1 && (
              <Select
                aria-label={a.allTopics}
                className="w-auto min-w-48"
                value={topic}
                onChange={(e) => setTopic(e.target.value)}
              >
                <option value="">{a.allTopics}</option>
                {topics.map((tp) => (
                  <option key={tp} value={tp}>
                    {tp}
                  </option>
                ))}
              </Select>
            )}
          </div>
        </CardContent>
      </Card>

      {shown.length === 0 ? (
        <p className="py-8 text-center text-sm text-muted-foreground">{a.nothing}</p>
      ) : (
        <ol className="space-y-3">
          {shown.map((d) => (
            <DraftCard
              key={d.id}
              d={d}
              n={drafts.indexOf(d) + 1}
              onChange={replace}
              picked={picked.has(d.id)}
              onPick={togglePick}
            />
          ))}
        </ol>
      )}

      <div className="sticky bottom-0 z-20 -mx-1 rounded-t-lg border bg-card/95 px-4 py-3 shadow-overlay backdrop-blur">
        <div className="flex flex-wrap items-center justify-end gap-3">
          <p className="mr-auto text-sm text-muted-foreground">
            {a.questions(drafts.length)}
            {unsure ? ` · ${a.unsure}: ${unsure}` : ""}
          </p>
          {pickedIds.length > 0 && (
            <Button
              variant="outline"
              disabled={drafts.some((d) => d.regenerating)}
              onClick={() => setAdding(pickedIds)}
            >
              <CheckCircle2 /> {a.addSelected(pickedIds.length)}
            </Button>
          )}
          <Button
            disabled={!drafts.length || drafts.some((d) => d.regenerating)}
            onClick={() => setAdding([])}
          >
            <CheckCircle2 /> {a.addAll}
          </Button>
        </div>
      </div>
      <AddDialog
        job={job}
        ids={adding}
        onClose={() => setAdding(null)}
        onAdded={(j) => {
          setPicked(new Set());
          setJob(j);
        }}
      />
    </div>
  );
}

function DraftCard({
  d,
  n,
  onChange,
  picked,
  onPick,
}: {
  d: AiDraftQuestion;
  n: number;
  onChange: (d: AiDraftQuestion | null, removeId?: string) => void;
  picked: boolean;
  onPick: (id: string) => void;
}) {
  const [editing, setEditing] = useState(false);
  const m = useMutation();
  const correct = new Set(d.answer.map(Number));

  return (
    <li
      className={cn(
        "rounded-lg border bg-card p-4 shadow-xs",
        d.unsure && "border-warning/60",
        d.regenerating && "opacity-60",
      )}
    >
      <div className="mb-2 flex flex-wrap items-center gap-2">
        <input
          type="checkbox"
          className="size-4 accent-primary"
          checked={picked}
          onChange={() => onPick(d.id)}
          aria-label={a.pick(n)}
        />
        <span className="flex size-7 items-center justify-center rounded-full bg-primary text-xs font-bold text-primary-foreground">
          {n}
        </span>
        <span className="text-xs text-muted-foreground">
          {[
            d.topic,
            d.label ? a.label(d.label) : null,
            d.sourcePage ? a.page(d.sourcePage) : null,
            d.difficulty ? a.difficulty[d.difficulty] : null,
          ]
            .filter(Boolean)
            .join(" · ")}
        </span>
        {d.unsure && (
          <Badge variant="warning">
            <AlertTriangle className="size-3" /> {a.unsure}
          </Badge>
        )}
        {d.diagramCheck && (
          <Badge variant="accent">
            <Shapes className="size-3" /> {a.needsDiagram}
          </Badge>
        )}
        {d.edited && <Badge variant="info">{a.edited}</Badge>}
        {d.regenerating && (
          <Badge>
            <Loader2 className="size-3 animate-spin" /> {a.regenerating}
          </Badge>
        )}
        <div className="ml-auto flex gap-1">
          <Button
            size="sm"
            variant="ghost"
            disabled={d.regenerating}
            onClick={() => setEditing((v) => !v)}
            aria-label={`${a.edit}: ${n}`}
          >
            <Pencil /> <span className="hidden sm:inline">{a.edit}</span>
          </Button>
          <Button
            size="sm"
            variant="ghost"
            disabled={d.regenerating || m.busy}
            aria-label={`${a.regenerate}: ${n}`}
            onClick={async () => {
              const r = await m.run(
                () =>
                  api<AiDraftQuestion>(`/api/tests/ai/drafts/${d.id}/regenerate`, {
                    method: "POST",
                    body: {},
                  }),
                a.regenerateStarted,
              );
              if (r.data) onChange(r.data);
            }}
          >
            <RefreshCw /> <span className="hidden sm:inline">{a.regenerate}</span>
          </Button>
          <Button
            size="sm"
            variant="ghost"
            disabled={d.regenerating || m.busy}
            aria-label={`${a.remove}: ${n}`}
            onClick={async () => {
              if (
                await m.act(
                  () => api(`/api/tests/ai/drafts/${d.id}`, { method: "DELETE" }),
                  a.removed,
                )
              )
                onChange(null, d.id);
            }}
          >
            <Trash2 />
          </Button>
        </div>
      </div>

      {editing ? (
        <DraftEditor
          d={d}
          onCancel={() => setEditing(false)}
          onSaved={(x) => {
            setEditing(false);
            onChange(x);
          }}
        />
      ) : (
        <div className="space-y-2">
          <MathContent text={d.text} />
          {(d.needsDiagram || d.diagram) && <DraftDiagram d={d} onChange={(x) => onChange(x)} />}
          <ul className="grid gap-1.5 sm:grid-cols-2">
            {d.options.map((o, i) => (
              <li
                key={i}
                className={cn(
                  "flex items-start gap-2 rounded-md border px-3 py-2 text-sm",
                  correct.has(i) && "border-success bg-success-soft/50",
                )}
              >
                <span
                  className={cn(
                    "mt-0.5 flex size-5 shrink-0 items-center justify-center rounded text-[11px] font-bold",
                    correct.has(i) ? "bg-success text-white" : "bg-muted",
                  )}
                  aria-label={correct.has(i) ? a.correct : undefined}
                >
                  {LETTERS[i]}
                </span>
                <MathContent text={o} compact />
              </li>
            ))}
          </ul>
          {d.explanation && (
            <div className="rounded-md bg-accent-soft/40 px-3 py-2 text-sm">
              <MathContent text={d.explanation} compact />
            </div>
          )}
          {d.verifyNote && (
            <p className="text-xs text-warning">
              <span className="font-semibold">{a.verifyNote}:</span> {d.verifyNote}
            </p>
          )}
          {d.diagramNote && (
            <p className="text-xs text-muted-foreground">
              <span className="font-semibold">{a.diagramNote}:</span> {d.diagramNote}
            </p>
          )}
        </div>
      )}
    </li>
  );
}

/**
 * Qoralama chizmasi: mavjud ko'rsatish yo'li (MathContent — rasm belgisi, kattalashadi, alt matn),
 * manbasi, almashtirish (rasm yuklash), AI bilan qayta chizish, o'chirish.
 */
function DraftDiagram({
  d,
  onChange,
}: {
  d: AiDraftQuestion;
  onChange: (d: AiDraftQuestion) => void;
}) {
  const g = a.diagram;
  const m = useMutation();
  const fileRef = useRef<HTMLInputElement>(null);
  const locked = d.regenerating || d.diagramBusy || m.busy;

  const upload = async (file: File) => {
    const data = await new Promise<string>((res, rej) => {
      const r = new FileReader();
      r.onload = () => res(String(r.result));
      r.onerror = () => rej(r.error);
      r.readAsDataURL(file);
    });
    const img = await m.run(
      () =>
        api<TestImageInfo>("/api/tests/images", {
          method: "POST",
          body: { mime: file.type, data },
        }),
      "",
    );
    if (!img.ok || !img.data) return;
    const token = img.data.token;
    const r = await m.run(
      () =>
        api<AiDraftQuestion>(`/api/tests/ai/drafts/${d.id}/diagram`, {
          method: "PUT",
          body: { diagram: token },
        }),
      g.uploaded,
    );
    if (r.data) onChange(r.data);
  };

  return (
    <div className="space-y-2 rounded-md border border-dashed p-2 sm:p-3">
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-xs font-semibold text-muted-foreground">{g.title}</span>
        {d.diagramBusy ? (
          <Badge>
            <Loader2 className="size-3 animate-spin" /> {g.busy}
          </Badge>
        ) : d.diagramSource ? (
          <Badge
            variant={d.diagramSource === "ai" || d.diagramSource === "upload" ? "info" : "warning"}
          >
            {g.source[d.diagramSource]}
          </Badge>
        ) : null}
        <div className="ml-auto flex flex-wrap gap-1">
          <Button
            size="sm"
            variant="ghost"
            disabled={locked}
            onClick={() => fileRef.current?.click()}
          >
            <ImagePlus /> {m.busy ? g.uploading : d.diagram ? g.replace : g.upload}
          </Button>
          <input
            ref={fileRef}
            type="file"
            accept="image/png,image/jpeg,image/webp"
            className="hidden"
            aria-label={g.upload}
            onChange={(e) => {
              const file = e.target.files?.[0];
              e.target.value = "";
              if (file) void upload(file);
            }}
          />
          <Button
            size="sm"
            variant="ghost"
            disabled={locked}
            onClick={async () => {
              const r = await m.run(
                () =>
                  api<AiDraftQuestion>(`/api/tests/ai/drafts/${d.id}/diagram/redraw`, {
                    method: "POST",
                    body: {},
                  }),
                g.redrawStarted,
              );
              if (r.data) onChange(r.data);
            }}
          >
            <PenLine /> {g.redraw}
          </Button>
          {d.diagram && (
            <Button
              size="sm"
              variant="ghost"
              disabled={locked}
              aria-label={g.remove}
              onClick={async () => {
                const r = await m.run(
                  () =>
                    api<AiDraftQuestion>(`/api/tests/ai/drafts/${d.id}/diagram`, {
                      method: "PUT",
                      body: { diagram: null },
                    }),
                  g.removed,
                );
                if (r.data) onChange(r.data);
              }}
            >
              <Trash2 />
            </Button>
          )}
        </div>
      </div>
      {m.fieldErrors.image && <p className="text-xs text-destructive">{m.fieldErrors.image}</p>}
      {d.diagram ? (
        <div className={cn(d.diagramBusy && "opacity-50")}>
          <MathContent text={d.diagram} />
        </div>
      ) : (
        !d.diagramBusy && <p className="text-xs text-warning">{g.missing}</p>
      )}
    </div>
  );
}

function DraftEditor({
  d,
  onCancel,
  onSaved,
}: {
  d: AiDraftQuestion;
  onCancel: () => void;
  onSaved: (d: AiDraftQuestion) => void;
}) {
  const [text, setText] = useState(d.text);
  const [type, setType] = useState(d.type);
  const [options, setOptions] = useState(d.options);
  const [answer, setAnswer] = useState(d.answer);
  const [explanation, setExplanation] = useState(d.explanation ?? "");
  const m = useMutation();
  const pick = (i: number) => {
    const k = String(i);
    setAnswer((cur) =>
      type === "single" ? [k] : cur.includes(k) ? cur.filter((x) => x !== k) : [...cur, k],
    );
  };
  const err = Object.values(m.fieldErrors)[0];

  return (
    <div className="space-y-3">
      <MarkupField
        id={`d-${d.id}-text`}
        label={t.testsLive.form.text}
        value={text}
        onChange={setText}
        rows={3}
      />
      <div className="flex items-center gap-2">
        <Label htmlFor={`d-${d.id}-type`} className="text-xs text-muted-foreground">
          {t.testsLive.form.type}
        </Label>
        <Select
          id={`d-${d.id}-type`}
          className="w-auto"
          value={type}
          onChange={(e) => {
            const v = e.target.value as "single" | "multi";
            setType(v);
            if (v === "single") setAnswer((c) => c.slice(0, 1));
          }}
        >
          <option value="single">{t.testsLive.form.types.single}</option>
          <option value="multi">{t.testsLive.form.types.multi}</option>
        </Select>
      </div>
      <ul className="space-y-2">
        {options.map((o, i) => (
          <li key={i} className="flex items-start gap-2">
            <input
              type={type === "single" ? "radio" : "checkbox"}
              name={`d-${d.id}-ans`}
              className="mt-3 size-4 accent-primary"
              checked={answer.includes(String(i))}
              onChange={() => pick(i)}
              aria-label={`${a.correct}: ${LETTERS[i]}`}
            />
            <span className="mt-2.5 w-4 text-sm font-semibold">{LETTERS[i]}</span>
            <div className="min-w-0 flex-1">
              <MarkupField
                id={`d-${d.id}-o-${i}`}
                label={`${LETTERS[i]}`}
                value={o}
                single
                onChange={(v) => setOptions((cur) => cur.map((x, j) => (j === i ? v : x)))}
              />
            </div>
          </li>
        ))}
      </ul>
      <MarkupField
        id={`d-${d.id}-exp`}
        label={t.testsLive.form.explanation}
        value={explanation}
        onChange={setExplanation}
        rows={2}
      />
      {err && <p className="text-sm text-destructive">{err}</p>}
      <div className="flex flex-wrap justify-end gap-2">
        <Button variant="outline" onClick={onCancel}>
          {t.common.cancel}
        </Button>
        <Button
          disabled={m.busy}
          onClick={async () => {
            const r = await m.run(
              () =>
                api<AiDraftQuestion>(`/api/tests/ai/drafts/${d.id}`, {
                  method: "PATCH",
                  body: { text, type, options, answer, explanation },
                }),
              a.saved,
            );
            if (r.data) onSaved(r.data);
          }}
        >
          {a.save}
        </Button>
      </div>
    </div>
  );
}

function AddDialog({
  job,
  ids,
  onClose,
  onAdded,
}: {
  job: AiJobDetail;
  /** null — yopiq; [] — hammasi; aks holda tanlanganlar */
  ids: string[] | null;
  onClose: () => void;
  onAdded: (j: AiJobDetail) => void;
}) {
  const open = ids !== null;
  const chosen = ids?.length ? job.drafts.filter((d) => ids.includes(d.id)) : job.drafts;
  const unsure = chosen.filter((d) => d.unsure).length;
  const diagram = chosen.filter((d) => d.diagramCheck).length;
  const tests = useApi<{ items: TestListItem[] }>(open ? "/api/tests" : "");
  const { push } = useToast();
  const [kind, setKind] = useState<"new" | "existing">("new");
  const [title, setTitle] = useState(() => job.fileName.replace(/\.pdf$/i, "").slice(0, 160));
  const [topic, setTopic] = useState(() => (job.selectedTopics[0] ?? job.subject).slice(0, 120));
  const [minutes, setMinutes] = useState(() =>
    String(Math.min(180, Math.max(10, Math.round(job.drafts.length * 1.5)))),
  );
  const [testId, setTestId] = useState("");
  const m = useMutation();
  const existing = (tests.data?.items ?? []).filter(
    (x) => x.subjectId === job.subjectId && x.attempts === 0,
  );
  const firstRef = useRef<HTMLInputElement>(null);

  return (
    <Modal
      open={open}
      onOpenChange={(o) => !o && onClose()}
      title={a.addTitle}
      description={a.questions(chosen.length)}
    >
      <div className="space-y-4">
        {unsure > 0 && (
          <p className="rounded-md bg-warning-soft px-3 py-2 text-sm text-warning">
            {a.warnUnsure(unsure)}
          </p>
        )}
        {diagram > 0 && (
          <p className="rounded-md bg-accent-soft px-3 py-2 text-sm text-accent">
            {a.warnDiagram(diagram)}
          </p>
        )}
        <div className="flex gap-2" role="radiogroup" aria-label={a.target}>
          {(["new", "existing"] as const).map((k) => (
            <Button
              key={k}
              size="sm"
              role="radio"
              aria-checked={kind === k}
              variant={kind === k ? "default" : "outline"}
              onClick={() => setKind(k)}
            >
              {k === "new" ? a.addNew : a.addExisting}
            </Button>
          ))}
        </div>
        {kind === "new" ? (
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5 sm:col-span-2">
              <Label htmlFor="ai-title">{a.testTitle}</Label>
              <Input
                id="ai-title"
                ref={firstRef}
                value={title}
                onChange={(e) => setTitle(e.target.value)}
              />
              {m.fieldErrors.title && (
                <p className="text-xs text-destructive">{m.fieldErrors.title}</p>
              )}
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="ai-topic">{a.testTopic}</Label>
              <Input id="ai-topic" value={topic} onChange={(e) => setTopic(e.target.value)} />
              {m.fieldErrors.topic && (
                <p className="text-xs text-destructive">{m.fieldErrors.topic}</p>
              )}
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="ai-min">{a.minutes}</Label>
              <Input
                id="ai-min"
                type="number"
                min={1}
                max={180}
                value={minutes}
                onChange={(e) => setMinutes(e.target.value)}
              />
              {m.fieldErrors.minutes && (
                <p className="text-xs text-destructive">{m.fieldErrors.minutes}</p>
              )}
            </div>
          </div>
        ) : (
          <div className="space-y-1.5">
            <Label htmlFor="ai-test">{a.target}</Label>
            {existing.length ? (
              <Select id="ai-test" value={testId} onChange={(e) => setTestId(e.target.value)}>
                <option value="">—</option>
                {existing.map((x) => (
                  <option key={x.id} value={x.id}>
                    {x.title} · {t.testsLive.questionsCount(x.questions)}
                  </option>
                ))}
              </Select>
            ) : (
              <p className="text-sm text-muted-foreground">{a.noExisting}</p>
            )}
            <p className="text-xs text-muted-foreground">{a.addExistingHint}</p>
          </div>
        )}
        <div className="flex flex-wrap justify-end gap-2">
          <Button variant="outline" onClick={onClose}>
            {t.common.cancel}
          </Button>
          <Button
            disabled={m.busy || (kind === "existing" && !testId)}
            onClick={async () => {
              const pick = ids?.length ? { ids } : {};
              const body =
                kind === "new"
                  ? { kind, title, topic, minutes: Number(minutes), ...pick }
                  : { kind, testId, ...pick };
              const r = await m.run(
                () =>
                  api<{ testId: string; questions: number; remaining: number }>(
                    `/api/tests/ai/jobs/${job.id}/add`,
                    {
                      method: "POST",
                      body,
                    },
                  ),
                "",
              );
              if (r.ok && r.data) {
                const done = new Set(chosen.map((d) => d.id));
                push({
                  kind: "success",
                  title: r.data.remaining
                    ? a.addedPartial(r.data.questions, r.data.remaining)
                    : a.added(r.data.questions),
                });
                onClose();
                onAdded(
                  r.data.remaining
                    ? { ...job, drafts: job.drafts.filter((d) => !done.has(d.id)) }
                    : { ...job, status: "added", testId: r.data.testId },
                );
              }
            }}
          >
            <CheckCircle2 /> {a.addToTest}
          </Button>
        </div>
      </div>
    </Modal>
  );
}
