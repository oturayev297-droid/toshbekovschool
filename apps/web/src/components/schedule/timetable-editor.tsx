"use client";

import { type FormEvent, useEffect, useMemo, useState } from "react";
import { AlertTriangle, Trash2 } from "lucide-react";
import {
  DAYS,
  LESSONS,
  type ListResponse,
  type TimetableEntry,
  type TimetableLookups,
} from "@toshbekov/shared";
import { FieldError, LoadState, useMutation } from "@/components/api/api-state";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Label, Select } from "@/components/ui/form";
import { Modal } from "@/components/ui/modal";
import { t } from "@/i18n";
import { api, useApi } from "@/lib/api";
import { WeekGrid } from "./week-grid";

const s = t.scheduleApi;
type View = "class" | "teacher" | "room";
type Form = {
  day: string;
  lesson: string;
  classId: string;
  subjectId: string;
  teacherId: string;
  roomId: string;
};

const PARAM: Record<View, string> = { class: "classId", teacher: "teacherId", room: "roomId" };

/** Dars jadvali (haftalik shablon): sinf/o'qituvchi/xona bo'yicha ko'rish, qo'shish, tahrirlash, o'chirish */
export function TimetableEditor() {
  const lookups = useApi<TimetableLookups>("/api/timetable/lookups");
  const [view, setView] = useState<View>("class");
  const [target, setTarget] = useState("");
  const options = useMemo(() => {
    const l = lookups.data;
    if (!l) return [];
    return view === "class" ? l.classes : view === "teacher" ? l.teachers : l.rooms;
  }, [lookups.data, view]);
  // Ko'rinish o'zgarsa — birinchi variant
  useEffect(() => {
    if (options.length && !options.some((o) => o.id === target)) setTarget(options[0].id);
  }, [options, target]);

  const list = useApi<ListResponse<TimetableEntry>>(
    target ? `/api/timetable?${PARAM[view]}=${target}` : "",
  );
  const { run, act, busy, fieldErrors, setFieldErrors } = useMutation();
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<TimetableEntry | null>(null);
  const [form, setForm] = useState<Form>({
    day: "",
    lesson: "",
    classId: "",
    subjectId: "",
    teacherId: "",
    roomId: "",
  });
  const [clash, setClash] = useState<{ message: string; id?: string } | null>(null);
  const [askDelete, setAskDelete] = useState(false);

  const startAdd = (day: number, lesson: number) => {
    setEditing(null);
    setForm({
      day: String(day),
      lesson: String(lesson),
      classId: view === "class" ? target : "",
      teacherId: view === "teacher" ? target : "",
      roomId: view === "room" ? target : "",
      subjectId:
        view === "teacher"
          ? (lookups.data?.teachers.find((x) => x.id === target)?.subjectId ?? "")
          : "",
    });
    setClash(null);
    setAskDelete(false);
    setFieldErrors({});
    setOpen(true);
  };
  const startEdit = (e: TimetableEntry) => {
    setEditing(e);
    setForm({
      day: String(e.day),
      lesson: String(e.lesson),
      classId: e.classId,
      subjectId: e.subjectId,
      teacherId: e.teacherId,
      roomId: e.roomId,
    });
    setClash(null);
    setAskDelete(false);
    setFieldErrors({});
    setOpen(true);
  };
  const set = (k: keyof Form, v: string) => setForm((f) => ({ ...f, [k]: v }));
  const teachers = (lookups.data?.teachers ?? []).filter(
    (x) => !form.subjectId || !x.subjectId || x.subjectId === form.subjectId,
  );

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setClash(null);
    const body = {
      day: form.day === "" ? undefined : Number(form.day),
      lesson: form.lesson === "" ? undefined : Number(form.lesson),
      classId: form.classId || undefined,
      subjectId: form.subjectId || undefined,
      teacherId: form.teacherId || undefined,
      roomId: form.roomId || undefined,
    };
    const r = editing
      ? await run(() => api(`/api/timetable/${editing.id}`, { method: "PATCH", body }), s.saved)
      : await run(() => api("/api/timetable", { method: "POST", body }), s.created);
    if (r.ok) {
      setOpen(false);
      void list.reload();
    } else if (r.error?.code === "CONFLICT") {
      setClash({ message: r.error.message, id: r.error.details?.conflictId });
    }
  };

  const detail = (e: TimetableEntry) =>
    view === "class"
      ? `${e.teacher} · ${e.room}`
      : view === "teacher"
        ? `${e.className} · ${e.room}`
        : `${e.className} · ${e.teacher}`;

  return (
    <Card>
      <div className="flex flex-wrap items-end gap-3 border-b px-5 py-4">
        <div role="radiogroup" aria-label={s.view} className="flex gap-1 rounded-md bg-muted p-1">
          {(["class", "teacher", "room"] as const).map((v) => (
            <button
              key={v}
              type="button"
              role="radio"
              aria-checked={view === v}
              onClick={() => setView(v)}
              className={
                view === v
                  ? "rounded bg-card px-3 py-1.5 text-sm font-semibold shadow-sm"
                  : "rounded px-3 py-1.5 text-sm text-muted-foreground hover:text-foreground"
              }
            >
              {s.by[v]}
            </button>
          ))}
        </div>
        <Select
          aria-label={s.pick[view]}
          className="w-56"
          value={target}
          onChange={(e) => setTarget(e.target.value)}
        >
          {options.map((o) => (
            <option key={o.id} value={o.id}>
              {o.name}
            </option>
          ))}
        </Select>
        {list.data && (
          <span className="text-sm text-muted-foreground">
            {s.lessonsCount(list.data.items.length)}
          </span>
        )}
      </div>
      <CardContent className="pt-4">
        <LoadState
          loading={(lookups.loading && !lookups.data) || (list.loading && !list.data)}
          error={lookups.error ?? list.error}
          empty={false}
          emptyTitle=""
          onRetry={() => {
            void lookups.reload();
            void list.reload();
          }}
        >
          {list.data && (
            <WeekGrid
              entries={list.data.items}
              detail={detail}
              onEmpty={startAdd}
              onEntry={startEdit}
            />
          )}
        </LoadState>
      </CardContent>

      <Modal open={open} onOpenChange={setOpen} title={editing ? s.edit : s.add}>
        <form onSubmit={submit} className="space-y-4" noValidate>
          {clash && (
            <p
              role="alert"
              className="flex items-start gap-2 rounded-md border border-destructive/40 bg-destructive-soft/40 px-3 py-2 text-sm text-destructive"
            >
              <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden />
              <span>
                <strong>{s.clash}:</strong> {clash.message}
              </span>
            </p>
          )}
          <div className="grid grid-cols-2 gap-3">
            <div>
              <Label htmlFor="tt-day">{s.day}</Label>
              <Select
                id="tt-day"
                className="mt-1"
                value={form.day}
                onChange={(e) => set("day", e.target.value)}
              >
                <option value="">{s.none}</option>
                {DAYS.map((d, i) => (
                  <option key={d.short} value={i}>
                    {d.name}
                  </option>
                ))}
              </Select>
              <FieldError msg={fieldErrors.day} />
            </div>
            <div>
              <Label htmlFor="tt-lesson">{s.lessonNo}</Label>
              <Select
                id="tt-lesson"
                className="mt-1"
                value={form.lesson}
                onChange={(e) => set("lesson", e.target.value)}
              >
                <option value="">{s.none}</option>
                {LESSONS.map((l) => (
                  <option key={l.n} value={l.n}>
                    {s.lesson(l.n)} · {l.start}–{l.end}
                  </option>
                ))}
              </Select>
              <FieldError msg={fieldErrors.lesson} />
            </div>
          </div>
          <div>
            <Label htmlFor="tt-class">{s.class}</Label>
            <Select
              id="tt-class"
              className="mt-1"
              value={form.classId}
              onChange={(e) => set("classId", e.target.value)}
            >
              <option value="">{s.none}</option>
              {lookups.data?.classes.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </Select>
            <FieldError msg={fieldErrors.classId} />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <Label htmlFor="tt-subject">{s.subject}</Label>
              <Select
                id="tt-subject"
                className="mt-1"
                value={form.subjectId}
                onChange={(e) => set("subjectId", e.target.value)}
              >
                <option value="">{s.none}</option>
                {lookups.data?.subjects.map((x) => (
                  <option key={x.id} value={x.id}>
                    {x.name}
                  </option>
                ))}
              </Select>
              <FieldError msg={fieldErrors.subjectId} />
            </div>
            <div>
              <Label htmlFor="tt-teacher">{s.teacher}</Label>
              <Select
                id="tt-teacher"
                className="mt-1"
                value={form.teacherId}
                onChange={(e) => set("teacherId", e.target.value)}
              >
                <option value="">{s.none}</option>
                {teachers.map((x) => (
                  <option key={x.id} value={x.id}>
                    {x.name}
                  </option>
                ))}
              </Select>
              <FieldError msg={fieldErrors.teacherId} />
            </div>
          </div>
          <div>
            <Label htmlFor="tt-room">{s.room}</Label>
            <Select
              id="tt-room"
              className="mt-1"
              value={form.roomId}
              onChange={(e) => set("roomId", e.target.value)}
            >
              <option value="">{s.none}</option>
              {lookups.data?.rooms.map((x) => (
                <option key={x.id} value={x.id}>
                  {x.name}
                </option>
              ))}
            </Select>
            <FieldError msg={fieldErrors.roomId} />
            {lookups.data && !lookups.data.rooms.length && (
              <p className="mt-1 text-xs text-muted-foreground">{s.noRooms}</p>
            )}
          </div>
          <div className="flex flex-wrap items-center justify-end gap-2 pt-2">
            {editing &&
              (askDelete ? (
                <span className="mr-auto flex flex-wrap items-center gap-2 text-sm">
                  <span className="text-muted-foreground">{s.deleteAsk}</span>
                  <Button
                    type="button"
                    variant="destructive"
                    size="sm"
                    disabled={busy}
                    onClick={async () => {
                      if (
                        await act(
                          () => api(`/api/timetable/${editing.id}`, { method: "DELETE" }),
                          s.deleted,
                        )
                      ) {
                        setOpen(false);
                        void list.reload();
                      }
                    }}
                  >
                    {s.yes}
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => setAskDelete(false)}
                  >
                    {s.no}
                  </Button>
                </span>
              ) : (
                <Button
                  type="button"
                  variant="ghost"
                  className="mr-auto"
                  onClick={() => setAskDelete(true)}
                >
                  <Trash2 className="text-destructive" /> {s.delete}
                </Button>
              ))}
            <Button type="button" variant="outline" onClick={() => setOpen(false)}>
              {s.cancel}
            </Button>
            <Button type="submit" disabled={busy}>
              {s.save}
            </Button>
          </div>
        </form>
      </Modal>
    </Card>
  );
}
