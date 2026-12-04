"use client";

import { useEffect, useRef, useState } from "react";
import { BedDouble, Moon, RotateCw, School, Sun, Users } from "lucide-react";
import type {
  DeliveryStatusKey,
  DormAction,
  DormBoard,
  DormBoardStudent,
  DormGroupKey,
  DormShiftItem,
  MessageLogItem,
} from "@toshbekov/shared";
import { LoadState, useMutation } from "@/components/api/api-state";
import { PageHeader } from "@/components/layout/page-header";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Input, Label, Select } from "@/components/ui/form";
import { Modal } from "@/components/ui/modal";
import { StatCard } from "@/components/ui/stat-card";
import { t } from "@/i18n";
import { api, useApi } from "@/lib/api";
import { cn } from "@/lib/utils";

const d = t.dormLive;
const dateLabel = (iso: string) => iso.slice(0, 10).split("-").reverse().join(".");
const timeLabel = (iso: string) =>
  new Date(new Date(iso).getTime() + 5 * 3600 * 1000).toISOString().slice(11, 16);
const today = () => new Date(Date.now() + 5 * 3600 * 1000).toISOString().slice(0, 10);

const deliveryVariant: Record<
  DeliveryStatusKey,
  "success" | "warning" | "danger" | "default" | "info"
> = {
  kutilmoqda: "info",
  yetkazildi: "success",
  navbatda: "warning",
  xato: "danger",
  bekor: "default",
};

// ---------------- Smena taxtasi (belgilar) ----------------

export function DormBoardView({ title }: { title: string }) {
  const [group, setGroup] = useState<DormGroupKey | "">("");
  const q = useApi<DormBoard>(`/api/dorm/board${group ? `?group=${group}` : ""}`);
  const [reasonFor, setReasonFor] = useState<DormBoardStudent | null>(null);
  const m = useMutation();
  const [undo, setUndo] = useState<{ studentId: string; action: DormAction; until: number } | null>(
    null,
  );
  // Ota-ona Telegramga ulanmagan: xabar ketmaydi — tarbiyachiga shu aytiladi (bekor qilish oynasisiz)
  const [notLinkedFor, setNotLinkedFor] = useState<string | null>(null);
  useEffect(() => {
    if (!notLinkedFor) return;
    const id = setTimeout(() => setNotLinkedFor(null), 6000);
    return () => clearTimeout(id);
  }, [notLinkedFor]);
  const [, tick] = useState(0);
  const timer = useRef<ReturnType<typeof setInterval> | null>(null);
  useEffect(() => {
    if (!undo) return;
    timer.current = setInterval(() => {
      tick((x) => x + 1);
      if (Date.now() >= undo.until) setUndo(null);
    }, 250);
    return () => {
      if (timer.current) clearInterval(timer.current);
    };
  }, [undo]);
  const b = q.data;

  async function mark(s: DormBoardStudent, action: DormAction, extra?: object) {
    const r = await m.run(
      () =>
        api<{ queued: number; notLinked: number; undoUntil: string | null }>("/api/dorm/mark", {
          method: "POST",
          body: { studentId: s.id, action, ...extra },
        }),
      d.marked,
    );
    if (!r.ok) return;
    void q.reload();
    if (r.data?.undoUntil) {
      const until = new Date(r.data.undoUntil).getTime();
      setNotLinkedFor(null);
      setUndo({ studentId: s.id, action, until });
    } else if (r.data && r.data.notLinked > 0) {
      setUndo(null);
      setNotLinkedFor(s.fullName);
    }
  }

  async function revert() {
    if (!undo) return;
    const ok = await m.act(
      () =>
        api("/api/dorm/undo", {
          method: "POST",
          body: { studentId: undo.studentId, action: undo.action },
        }),
      d.undone,
    );
    setUndo(null);
    if (ok) void q.reload();
  }

  const secondsLeft = undo ? Math.max(0, Math.ceil((undo.until - Date.now()) / 1000)) : 0;

  return (
    <>
      <PageHeader
        title={title}
        description={b ? d.description(dateLabel(b.date)) : undefined}
        actions={
          <Button variant="outline" onClick={() => void q.reload()}>
            <RotateCw /> {t.api.retry}
          </Button>
        }
      />
      {b && (
        <p className="-mt-2 mb-4 text-sm text-muted-foreground">
          <span className={cn("font-semibold", b.live ? "text-success" : "")}>
            {b.live ? d.live : d.notLive(b.settings.shiftStart, b.settings.shiftEnd)}
          </span>
          {b.shift.length > 0
            ? b.shift.map((s) => ` · ${d.groups[s.group]}: ${d.duty(s.dutyName, s.assistantName)}`)
            : ` · ${d.noDuty}`}
        </p>
      )}

      <section className="mb-4 grid grid-cols-2 gap-3 sm:grid-cols-5" aria-label={d.title}>
        <StatCard label={d.totals.total} value={String(b?.totals.total ?? "—")} icon={Users} />
        <StatCard
          label={d.totals.slept}
          value={String(b?.totals.slept ?? "—")}
          icon={Moon}
          tone="success"
        />
        <StatCard
          label={d.totals.notSlept}
          value={String(b?.totals.notSlept ?? "—")}
          icon={BedDouble}
          tone="danger"
        />
        <StatCard
          label={d.totals.woke}
          value={String(b?.totals.woke ?? "—")}
          icon={Sun}
          tone="warning"
        />
        <StatCard
          label={d.totals.atLesson}
          value={String(b?.totals.atLesson ?? "—")}
          icon={School}
          tone="accent"
        />
      </section>

      <div className="mb-4 flex flex-wrap gap-2" role="tablist" aria-label={d.title}>
        {(["", "qiz", "ogil"] as const).map((g) => (
          <Button
            key={g || "all"}
            role="tab"
            aria-selected={group === g}
            variant={group === g ? "default" : "outline"}
            size="sm"
            onClick={() => setGroup(g)}
          >
            {g ? d.groups[g] : d.groups.all}
          </Button>
        ))}
      </div>

      {notLinkedFor && (
        <div
          role="status"
          className="sticky top-2 z-10 mb-4 rounded-lg border border-warning/40 bg-warning-soft px-4 py-3 text-sm font-medium text-warning shadow-sm"
        >
          {d.notLinkedNotice(notLinkedFor)}
        </div>
      )}
      {undo && secondsLeft > 0 && (
        <div
          role="status"
          className="sticky top-2 z-10 mb-4 flex items-center justify-between gap-3 rounded-lg border bg-surface-soft px-4 py-3 shadow-sm"
        >
          <span className="text-sm font-medium">{d.queued(secondsLeft)}</span>
          <Button size="sm" variant="outline" disabled={m.busy} onClick={() => void revert()}>
            {d.undo} ({secondsLeft})
          </Button>
        </div>
      )}

      <Card>
        <CardContent className="px-0 py-0">
          <LoadState
            loading={q.loading && !b}
            error={q.error}
            empty={!!b && b.students.length === 0}
            emptyTitle={d.empty}
            emptyHint={d.emptyHint}
            onRetry={q.reload}
          >
            <ul className="divide-y">
              {(b?.students ?? []).map((s) => (
                <li
                  key={s.id}
                  className="flex flex-col gap-3 px-4 py-3 sm:flex-row sm:items-center sm:px-5"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="font-semibold">{s.fullName}</p>
                      <Badge
                        variant={
                          s.status === "uxladi"
                            ? "success"
                            : s.status === "uxlamadi"
                              ? "danger"
                              : "default"
                        }
                      >
                        {d.status[s.status]}
                      </Badge>
                      {s.message && (
                        <Badge variant={deliveryVariant[s.message.status]}>
                          {d.messages.status[s.message.status]}
                        </Badge>
                      )}
                    </div>
                    <p className="mt-0.5 text-xs text-muted-foreground">
                      {d.room(s.room)} · {s.className ?? "—"} · {d.parentsLinked(s.parentsLinked)}
                    </p>
                    <p className="mt-1 text-xs tabular-nums">
                      {d.sleep}: {s.sleep ?? "—"} · {d.wake}: {s.wake ?? "—"} · {d.lesson}:{" "}
                      {s.lesson
                        ? `${s.lesson}${s.lessonSource === "davomat" ? ` (${d.fromAttendance})` : ""}`
                        : "—"}
                    </p>
                  </div>
                  <div className="grid grid-cols-4 gap-1.5 sm:flex">
                    <Button
                      size="sm"
                      variant={s.status === "uxladi" ? "default" : "outline"}
                      disabled={m.busy}
                      onClick={() => void mark(s, "uxladi")}
                    >
                      {d.actions.uxladi}
                    </Button>
                    <Button
                      size="sm"
                      variant={s.status === "uxlamadi" ? "destructive" : "outline"}
                      disabled={m.busy}
                      onClick={() => setReasonFor(s)}
                    >
                      {d.actions.uxlamadi}
                    </Button>
                    <Button
                      size="sm"
                      variant={s.wake ? "default" : "outline"}
                      disabled={m.busy}
                      onClick={() => void mark(s, "turdi")}
                    >
                      {d.actions.turdi}
                    </Button>
                    <Button
                      size="sm"
                      variant={s.lesson ? "default" : "outline"}
                      disabled={m.busy || s.lessonSource === "davomat"}
                      onClick={() => void mark(s, "darsga")}
                    >
                      {d.actions.darsga}
                    </Button>
                  </div>
                </li>
              ))}
            </ul>
          </LoadState>
        </CardContent>
      </Card>

      <ReasonDialog
        student={reasonFor}
        onClose={() => setReasonFor(null)}
        onSave={async (reason, reasonNote) => {
          if (!reasonFor) return;
          await mark(reasonFor, "uxlamadi", { reason, reasonNote: reasonNote || undefined });
          setReasonFor(null);
        }}
      />
    </>
  );
}

function ReasonDialog({
  student,
  onClose,
  onSave,
}: {
  student: DormBoardStudent | null;
  onClose: () => void;
  onSave: (reason: string, note: string) => Promise<void>;
}) {
  const [reason, setReason] = useState<string>(d.reasons[0]);
  const [note, setNote] = useState("");
  useEffect(() => {
    if (student) {
      setReason(d.reasons[0]);
      setNote("");
    }
  }, [student]);
  return (
    <Modal
      open={!!student}
      onOpenChange={(o) => !o && onClose()}
      title={d.reasonTitle}
      description={student?.fullName}
    >
      <form
        className="space-y-4 px-5 py-4"
        onSubmit={async (e) => {
          e.preventDefault();
          await onSave(reason, note);
        }}
      >
        <div>
          <Label htmlFor="dorm-reason">{d.reason}</Label>
          <Select
            id="dorm-reason"
            className="mt-1.5"
            value={reason}
            onChange={(e) => setReason(e.target.value)}
          >
            {d.reasons.map((r) => (
              <option key={r} value={r}>
                {r}
              </option>
            ))}
          </Select>
        </div>
        <div>
          <Label htmlFor="dorm-note">{d.reasonNote}</Label>
          <Input
            id="dorm-note"
            className="mt-1.5"
            value={note}
            maxLength={300}
            onChange={(e) => setNote(e.target.value)}
          />
        </div>
        <div className="flex justify-end gap-2">
          <Button type="button" variant="outline" onClick={onClose}>
            {t.common.cancel}
          </Button>
          <Button type="submit">{d.save}</Button>
        </div>
      </form>
    </Modal>
  );
}

// ---------------- Xabarlar jurnali ----------------

export function MessagesJournal() {
  const [date, setDate] = useState(today());
  const q = useApi<{ items: MessageLogItem[] }>(`/api/dorm/messages?date=${date}`);
  const m = useMutation();
  const items = q.data?.items ?? [];
  return (
    <Card>
      <CardHeader
        title={d.messages.title}
        description={d.messages.hint}
        action={
          <div>
            <Label htmlFor="msg-date" className="sr-only">
              {d.messages.date}
            </Label>
            <Input
              id="msg-date"
              type="date"
              value={date}
              max={today()}
              onChange={(e) => e.target.value && setDate(e.target.value)}
              className="w-40"
            />
          </div>
        }
      />
      <CardContent className="px-0 pb-2">
        <LoadState
          loading={q.loading}
          error={q.error}
          empty={items.length === 0}
          emptyTitle={d.messages.empty}
          onRetry={q.reload}
        >
          <ul className="divide-y">
            {items.map((x) => (
              <li
                key={x.id}
                className="flex flex-col gap-2 px-5 py-3 sm:flex-row sm:items-start sm:justify-between"
              >
                <div className="min-w-0">
                  <p className="text-sm font-semibold">
                    {x.parentName ?? "—"}{" "}
                    <span className="font-normal text-muted-foreground">
                      · {x.studentName ?? "—"}
                    </span>
                  </p>
                  <p className="mt-0.5 text-sm text-muted-foreground">{x.text}</p>
                  <p className="mt-1 text-xs text-muted-foreground tabular-nums">
                    {timeLabel(x.createdAt)}
                    {x.sentAt ? ` → ${timeLabel(x.sentAt)}` : ""} ·{" "}
                    {d.messages.attempts(x.attempts)}
                    {x.error ? ` · ${x.error}` : ""}
                  </p>
                </div>
                <div className="flex shrink-0 items-center gap-2">
                  <Badge variant={deliveryVariant[x.status]}>{d.messages.status[x.status]}</Badge>
                  {x.status === "xato" && (
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={m.busy}
                      onClick={async () => {
                        if (
                          await m.act(
                            () =>
                              api(`/api/dorm/messages/${x.id}/retry`, { method: "POST", body: {} }),
                            d.messages.retried,
                          )
                        )
                          void q.reload();
                      }}
                    >
                      <RotateCw /> {d.messages.retry}
                    </Button>
                  )}
                </div>
              </li>
            ))}
          </ul>
        </LoadState>
      </CardContent>
    </Card>
  );
}

// ---------------- Smena jadvali ----------------

const addDays = (date: string, n: number) => {
  const x = new Date(`${date}T00:00:00Z`);
  x.setUTCDate(x.getUTCDate() + n);
  return x.toISOString().slice(0, 10);
};

export function ShiftsView({ editable }: { editable: boolean }) {
  const from = today();
  const q = useApi<{ from: string; items: DormShiftItem[] }>(`/api/dorm/shifts?from=${from}`);
  const [edit, setEdit] = useState<{ date: string; group: DormGroupKey } | null>(null);
  const [form, setForm] = useState({ dutyName: "", assistantName: "" });
  const m = useMutation();
  const days = Array.from({ length: 7 }, (_, i) => addDays(from, i));
  const find = (date: string, group: DormGroupKey) =>
    q.data?.items.find((x) => x.date === date && x.group === group);

  return (
    <Card>
      <CardHeader title={d.shifts.title} description={d.shifts.hint} />
      <CardContent className="px-0 pb-2">
        <LoadState
          loading={q.loading}
          error={q.error}
          empty={false}
          emptyTitle=""
          onRetry={q.reload}
        >
          <div className="overflow-x-auto">
            <table className="w-full min-w-[520px] text-sm">
              <thead>
                <tr className="border-b text-left text-xs text-muted-foreground">
                  <th className="px-5 py-2 font-medium">{t.dormLive.messages.date}</th>
                  <th className="px-3 py-2 font-medium">{d.groups.qiz}</th>
                  <th className="px-3 py-2 font-medium">{d.groups.ogil}</th>
                </tr>
              </thead>
              <tbody>
                {days.map((day) => (
                  <tr key={day} className="border-b last:border-0">
                    <td className="px-5 py-2 font-medium tabular-nums">{dateLabel(day)}</td>
                    {(["qiz", "ogil"] as const).map((g) => {
                      const s = find(day, g);
                      return (
                        <td key={g} className="px-3 py-2">
                          <div className="flex items-center justify-between gap-2">
                            <span>
                              {s ? (
                                <>
                                  <span className="font-semibold">{s.dutyName}</span>
                                  {s.assistantName && (
                                    <span className="text-muted-foreground">
                                      {" "}
                                      · {s.assistantName}
                                    </span>
                                  )}
                                </>
                              ) : (
                                d.shifts.empty
                              )}
                            </span>
                            {editable && (
                              <Button
                                size="sm"
                                variant="ghost"
                                onClick={() => {
                                  setForm({
                                    dutyName: s?.dutyName ?? "",
                                    assistantName: s?.assistantName ?? "",
                                  });
                                  setEdit({ date: day, group: g });
                                }}
                              >
                                {d.shifts.edit}
                              </Button>
                            )}
                          </div>
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </LoadState>
      </CardContent>
      <Modal
        open={!!edit}
        onOpenChange={(o) => !o && setEdit(null)}
        title={d.shifts.title}
        description={edit ? `${dateLabel(edit.date)} · ${d.groups[edit.group]}` : undefined}
      >
        <form
          className="space-y-4 px-5 py-4"
          onSubmit={async (e) => {
            e.preventDefault();
            if (!edit) return;
            const ok = await m.act(
              () => api("/api/dorm/shifts", { method: "PUT", body: { ...edit, ...form } }),
              d.shifts.saved,
            );
            if (ok) {
              setEdit(null);
              void q.reload();
            }
          }}
        >
          <div>
            <Label htmlFor="sh-duty">{d.shifts.duty}</Label>
            <Input
              id="sh-duty"
              className="mt-1.5"
              value={form.dutyName}
              onChange={(e) => setForm((f) => ({ ...f, dutyName: e.target.value }))}
              required
            />
            {m.fieldErrors.dutyName && (
              <p className="mt-1 text-xs text-destructive">{m.fieldErrors.dutyName}</p>
            )}
          </div>
          <div>
            <Label htmlFor="sh-asst">{d.shifts.assistant}</Label>
            <Input
              id="sh-asst"
              className="mt-1.5"
              value={form.assistantName}
              onChange={(e) => setForm((f) => ({ ...f, assistantName: e.target.value }))}
            />
          </div>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setEdit(null)}>
              {t.common.cancel}
            </Button>
            <Button type="submit" disabled={m.busy}>
              {t.common.save}
            </Button>
          </div>
        </form>
      </Modal>
    </Card>
  );
}
