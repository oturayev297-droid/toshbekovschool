"use client";

import { type FormEvent, useEffect, useState } from "react";
import { Loader2, Pencil, Plus, Trash2 } from "lucide-react";
import type {
  Classroom,
  DormGroup,
  DormRoom,
  DormSettings,
  ListResponse,
  SchoolClass,
  Subject,
} from "@toshbekov/shared";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Input, Select } from "@/components/ui/form";
import { Switch } from "@/components/ui/switch";
import { t } from "@/i18n";
import { FieldError, LoadState, useMutation } from "@/components/api/api-state";
import { api, useApi } from "@/lib/api";
import { formatSom } from "@/lib/format";
import { cn } from "@/lib/utils";

const s = t.settingsApi;
/** O'chirish: ikki bosqichli tasdiq (tugma → "Rostdan o'chirilsinmi? Ha / Yo'q") */
function DeleteButton({ onConfirm, label }: { onConfirm: () => void; label: string }) {
  const [ask, setAsk] = useState(false);
  if (!ask)
    return (
      <Button
        variant="ghost"
        size="icon"
        aria-label={`${s.delete}: ${label}`}
        onClick={() => setAsk(true)}
      >
        <Trash2 className="text-destructive" />
      </Button>
    );
  return (
    <span className="flex items-center gap-1.5">
      <span className="hidden text-xs text-muted-foreground sm:inline">{s.confirmDelete}</span>
      <Button
        variant="destructive"
        size="sm"
        onClick={() => {
          setAsk(false);
          onConfirm();
        }}
      >
        {s.yes}
      </Button>
      <Button variant="ghost" size="sm" onClick={() => setAsk(false)}>
        {s.no}
      </Button>
    </span>
  );
}

const num = (v: string) => (v.trim() === "" ? NaN : Number(v.replace(/\s/g, "")));

// --- Sinflar ---

function ClassesCard() {
  const { data, error, loading, reload } =
    useApi<ListResponse<SchoolClass>>("/api/settings/classes");
  const { run, act, busy, fieldErrors } = useMutation();
  const [grade, setGrade] = useState("");
  const [letter, setLetter] = useState("");
  const [editing, setEditing] = useState<string | null>(null);
  const [editLetter, setEditLetter] = useState("");

  const create = async (e: FormEvent) => {
    e.preventDefault();
    const r = await run(
      () => api("/api/settings/classes", { method: "POST", body: { grade: num(grade), letter } }),
      t.api.created,
    );
    if (r.ok) {
      setGrade("");
      setLetter("");
      await reload();
    }
  };

  const byGrade = new Map<number, SchoolClass[]>();
  for (const c of data?.items ?? []) byGrade.set(c.grade, [...(byGrade.get(c.grade) ?? []), c]);

  return (
    <Card>
      <CardHeader title={s.classesTitle} description={s.classesHint} />
      <CardContent className="space-y-4">
        {!error && (
          <form
            onSubmit={create}
            className="grid grid-cols-[1fr_1fr] gap-3 sm:grid-cols-[8rem_8rem_max-content] sm:items-end"
          >
            <label className="text-xs font-semibold text-muted-foreground">
              {s.grade}
              <Input
                inputMode="numeric"
                value={grade}
                onChange={(e) => setGrade(e.target.value)}
                placeholder="1–11"
                aria-invalid={!!fieldErrors.grade}
                className="mt-1"
              />
              <FieldError msg={fieldErrors.grade} />
            </label>
            <label className="text-xs font-semibold text-muted-foreground">
              {s.letter}
              <Input
                value={letter}
                onChange={(e) => setLetter(e.target.value)}
                placeholder="A"
                maxLength={2}
                aria-invalid={!!fieldErrors.letter}
                className="mt-1 uppercase"
              />
              <FieldError msg={fieldErrors.letter} />
            </label>
            <Button type="submit" disabled={busy} className="col-span-2 sm:col-span-1">
              {busy ? <Loader2 className="animate-spin" /> : <Plus />} {s.addClass}
            </Button>
          </form>
        )}

        <div className="-mx-5 border-t">
          <LoadState
            loading={loading}
            error={error}
            empty={!data?.items.length}
            emptyTitle={s.noClasses}
            emptyHint={s.noClassesHint}
            onRetry={reload}
          >
            <ul className="divide-y">
              {[...byGrade.entries()].map(([g, list]) => (
                <li key={g} className="flex flex-wrap items-center gap-2 px-5 py-3">
                  <span className="w-16 shrink-0 text-sm font-semibold">{g}-sinf</span>
                  {list.map((c) =>
                    editing === c.id ? (
                      <form
                        key={c.id}
                        className="flex items-center gap-1.5"
                        onSubmit={async (e) => {
                          e.preventDefault();
                          const r = await run(
                            () =>
                              api(`/api/settings/classes/${c.id}`, {
                                method: "PATCH",
                                body: { letter: editLetter },
                              }),
                            t.api.saved,
                          );
                          if (r.ok) {
                            setEditing(null);
                            await reload();
                          }
                        }}
                      >
                        <Input
                          aria-label={`${c.name} — ${s.letter}`}
                          value={editLetter}
                          onChange={(e) => setEditLetter(e.target.value)}
                          className="h-8 w-14 uppercase"
                          autoFocus
                        />
                        <Button size="sm" type="submit" disabled={busy}>
                          {s.save}
                        </Button>
                        <Button
                          size="sm"
                          variant="ghost"
                          type="button"
                          onClick={() => setEditing(null)}
                        >
                          {s.cancel}
                        </Button>
                      </form>
                    ) : (
                      <span
                        key={c.id}
                        className="inline-flex items-center gap-1 rounded-full border bg-card py-0.5 pr-0.5 pl-3 text-sm"
                      >
                        <span className="font-semibold">{c.name}</span>
                        <span className="text-xs text-muted-foreground">
                          · {s.students(c.studentCount)}
                        </span>
                        <Button
                          variant="ghost"
                          size="icon"
                          className="size-7"
                          aria-label={`${s.edit}: ${c.name}`}
                          onClick={() => {
                            setEditing(c.id);
                            setEditLetter(c.letter);
                          }}
                        >
                          <Pencil className="size-3.5" />
                        </Button>
                        <DeleteButton
                          label={c.name}
                          onConfirm={async () => {
                            if (
                              await act(
                                () => api(`/api/settings/classes/${c.id}`, { method: "DELETE" }),
                                t.api.deleted,
                              )
                            )
                              await reload();
                          }}
                        />
                      </span>
                    ),
                  )}
                </li>
              ))}
            </ul>
          </LoadState>
        </div>
      </CardContent>
    </Card>
  );
}

// --- O'quv xonalari (dars jadvali shu xonalardan tanlaydi) ---

function ClassroomsCard() {
  const { data, error, loading, reload } = useApi<ListResponse<Classroom>>(
    "/api/settings/classrooms",
  );
  const { run, act, busy, fieldErrors } = useMutation();
  const [name, setName] = useState("");

  return (
    <Card>
      <CardHeader title={s.classroomsTitle} description={s.classroomsHint} />
      <CardContent className="space-y-4">
        {!error && (
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              const r = await run(
                () => api("/api/settings/classrooms", { method: "POST", body: { name } }),
                t.api.created,
              );
              if (r.ok) {
                setName("");
                await reload();
              }
            }}
            className="grid gap-3 sm:grid-cols-[16rem_max-content] sm:items-end"
          >
            <label className="text-xs font-semibold text-muted-foreground">
              {s.classroomName}
              <Input
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder={s.classroomPlaceholder}
                maxLength={40}
                aria-invalid={!!fieldErrors.name}
                className="mt-1"
              />
              <FieldError msg={fieldErrors.name} />
            </label>
            <Button type="submit" disabled={busy}>
              {busy ? <Loader2 className="animate-spin" /> : <Plus />} {s.addClassroom}
            </Button>
          </form>
        )}
        <div className="-mx-5 border-t">
          <LoadState
            loading={loading}
            error={error}
            empty={!data?.items.length}
            emptyTitle={s.noClassrooms}
            emptyHint={s.noClassroomsHint}
            onRetry={reload}
          >
            <ul className="flex flex-wrap gap-2 px-5 py-3">
              {data?.items.map((r) => (
                <li
                  key={r.id}
                  className="inline-flex items-center gap-1 rounded-full border bg-card py-0.5 pr-0.5 pl-3 text-sm"
                >
                  <span className="font-semibold">{r.name}</span>
                  <span className="text-xs text-muted-foreground">
                    · {s.lessons(r.lessonCount)}
                  </span>
                  <DeleteButton
                    label={r.name}
                    onConfirm={async () => {
                      if (
                        await act(
                          () => api(`/api/settings/classrooms/${r.id}`, { method: "DELETE" }),
                          t.api.deleted,
                        )
                      )
                        await reload();
                    }}
                  />
                </li>
              ))}
            </ul>
          </LoadState>
        </div>
      </CardContent>
    </Card>
  );
}

export function ClassesPanel() {
  return (
    <div className="space-y-6">
      <ClassesCard />
      <ClassroomsCard />
    </div>
  );
}

// --- Fanlar va narxlar ---

function SubjectRow({ subject, onChanged }: { subject: Subject; onChanged: () => Promise<void> }) {
  const { run, act, busy, fieldErrors } = useMutation();
  const [edit, setEdit] = useState(false);
  const [name, setName] = useState(subject.name);
  const [price, setPrice] = useState(String(subject.price));

  const save = async (e: FormEvent) => {
    e.preventDefault();
    const r = await run(
      () =>
        api(`/api/settings/subjects/${subject.id}`, {
          method: "PATCH",
          body: { name, price: num(price) },
        }),
      t.api.saved,
    );
    if (r.ok) {
      setEdit(false);
      await onChanged();
    }
  };

  return (
    <li className="px-5 py-3">
      {edit ? (
        <form onSubmit={save} className="grid gap-2 sm:grid-cols-[1fr_10rem_auto] sm:items-start">
          <div>
            <Input
              aria-label={s.subjectName}
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
            <FieldError msg={fieldErrors.name} />
          </div>
          <div>
            <Input
              aria-label={s.price}
              inputMode="numeric"
              value={price}
              onChange={(e) => setPrice(e.target.value)}
              className="text-right tabular-nums"
            />
            <FieldError msg={fieldErrors.price} />
          </div>
          <div className="flex gap-1.5">
            <Button type="submit" size="sm" disabled={busy}>
              {s.save}
            </Button>
            <Button type="button" size="sm" variant="ghost" onClick={() => setEdit(false)}>
              {s.cancel}
            </Button>
          </div>
        </form>
      ) : (
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          <div className="min-w-0 flex-1">
            <p
              className={cn(
                "font-semibold",
                !subject.active && "text-muted-foreground line-through",
              )}
            >
              {subject.name}
            </p>
            <p className="text-xs text-muted-foreground">
              {s.groups[subject.group]} · {s.students(subject.studentCount)}
            </p>
          </div>
          <span className="text-sm font-semibold tabular-nums">{formatSom(subject.price)}</span>
          <Switch
            label={`${subject.name}: ${s.active}`}
            checked={subject.active}
            onCheckedChange={async (v) => {
              if (
                await act(
                  () =>
                    api(`/api/settings/subjects/${subject.id}`, {
                      method: "PATCH",
                      body: { active: v },
                    }),
                  t.api.saved,
                )
              )
                await onChanged();
            }}
          />
          <Button
            variant="ghost"
            size="icon"
            aria-label={`${s.edit}: ${subject.name}`}
            onClick={() => setEdit(true)}
          >
            <Pencil />
          </Button>
          <DeleteButton
            label={subject.name}
            onConfirm={async () => {
              if (
                await act(
                  () => api(`/api/settings/subjects/${subject.id}`, { method: "DELETE" }),
                  t.api.deleted,
                )
              )
                await onChanged();
            }}
          />
        </div>
      )}
    </li>
  );
}

export function SubjectsPanel() {
  const { data, error, loading, reload } = useApi<ListResponse<Subject>>("/api/settings/subjects");
  const { run, busy, fieldErrors } = useMutation();
  const [name, setName] = useState("");
  const [price, setPrice] = useState("");
  const [group, setGroup] = useState<"asosiy" | "boshlangich">("asosiy");

  const create = async (e: FormEvent) => {
    e.preventDefault();
    const r = await run(
      () =>
        api("/api/settings/subjects", { method: "POST", body: { name, price: num(price), group } }),
      t.api.created,
    );
    if (r.ok) {
      setName("");
      setPrice("");
      await reload();
    }
  };

  return (
    <Card>
      <CardHeader title={s.subjectsTitle} description={s.subjectsHint} />
      <CardContent className="space-y-4">
        {!error && (
          <form
            onSubmit={create}
            className="grid gap-3 sm:grid-cols-[1fr_10rem_9rem_auto] sm:items-end"
          >
            <label className="text-xs font-semibold text-muted-foreground">
              {s.subjectName}
              <Input
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="mt-1"
                aria-invalid={!!fieldErrors.name}
              />
              <FieldError msg={fieldErrors.name} />
            </label>
            <label className="text-xs font-semibold text-muted-foreground">
              {s.price}
              <Input
                inputMode="numeric"
                value={price}
                onChange={(e) => setPrice(e.target.value)}
                placeholder="900000"
                className="mt-1 text-right tabular-nums"
                aria-invalid={!!fieldErrors.price}
              />
              <FieldError msg={fieldErrors.price} />
            </label>
            <label className="text-xs font-semibold text-muted-foreground">
              {s.group}
              <Select
                value={group}
                onChange={(e) => setGroup(e.target.value as typeof group)}
                className="mt-1"
              >
                <option value="asosiy">{s.groups.asosiy}</option>
                <option value="boshlangich">{s.groups.boshlangich}</option>
              </Select>
            </label>
            <Button type="submit" disabled={busy}>
              {busy ? <Loader2 className="animate-spin" /> : <Plus />} {s.addSubject}
            </Button>
          </form>
        )}
        <div className="-mx-5 border-t">
          <LoadState
            loading={loading}
            error={error}
            empty={!data?.items.length}
            emptyTitle={s.noSubjects}
            emptyHint={s.noSubjectsHint}
            onRetry={reload}
          >
            <ul className="divide-y">
              {data?.items.map((x) => (
                <SubjectRow key={x.id} subject={x} onChanged={reload} />
              ))}
            </ul>
          </LoadState>
        </div>
      </CardContent>
    </Card>
  );
}

// --- Yotoqxona: smena va xonalar ---

function ShiftForm() {
  const { data, error, loading, reload } = useApi<DormSettings>("/api/settings/dorm");
  const { act, busy, fieldErrors } = useMutation();
  const [form, setForm] = useState<{
    shiftStart: string;
    shiftEnd: string;
    undoSeconds: string;
  } | null>(null);
  useEffect(() => {
    if (data)
      setForm({
        shiftStart: data.shiftStart,
        shiftEnd: data.shiftEnd,
        undoSeconds: String(data.undoSeconds),
      });
  }, [data]);

  return (
    <Card>
      <CardHeader title={s.shiftTitle} description={s.shiftHint} />
      <CardContent>
        <LoadState loading={loading} error={error} empty={false} emptyTitle="" onRetry={reload}>
          {form && (
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                if (
                  await act(
                    () =>
                      api("/api/settings/dorm", {
                        method: "PUT",
                        body: {
                          shiftStart: form.shiftStart,
                          shiftEnd: form.shiftEnd,
                          undoSeconds: num(form.undoSeconds),
                        },
                      }),
                    t.api.saved,
                  )
                )
                  await reload();
              }}
              className="grid grid-cols-2 gap-3 sm:grid-cols-[9rem_9rem_12rem_max-content] sm:items-end"
            >
              <label className="text-xs font-semibold text-muted-foreground">
                {s.shiftStart}
                <Input
                  type="time"
                  value={form.shiftStart}
                  onChange={(e) => setForm({ ...form, shiftStart: e.target.value })}
                  className="mt-1 tabular-nums"
                />
                <FieldError msg={fieldErrors.shiftStart} />
              </label>
              <label className="text-xs font-semibold text-muted-foreground">
                {s.shiftEnd}
                <Input
                  type="time"
                  value={form.shiftEnd}
                  onChange={(e) => setForm({ ...form, shiftEnd: e.target.value })}
                  className="mt-1 tabular-nums"
                />
                <FieldError msg={fieldErrors.shiftEnd} />
              </label>
              <label className="col-span-2 text-xs font-semibold text-muted-foreground sm:col-span-1">
                {s.undoSeconds}
                <Input
                  inputMode="numeric"
                  value={form.undoSeconds}
                  onChange={(e) => setForm({ ...form, undoSeconds: e.target.value })}
                  className="mt-1 tabular-nums"
                />
                <FieldError msg={fieldErrors.undoSeconds} />
              </label>
              <Button type="submit" disabled={busy} className="col-span-2 sm:col-span-1">
                {busy && <Loader2 className="animate-spin" />} {s.save}
              </Button>
            </form>
          )}
        </LoadState>
      </CardContent>
    </Card>
  );
}

function RoomChip({ room, onChanged }: { room: DormRoom; onChanged: () => Promise<void> }) {
  const { act } = useMutation();
  return (
    <span className="inline-flex items-center gap-1 rounded-full border bg-card py-0.5 pr-0.5 pl-3 text-sm">
      <span className="font-semibold">{room.number}</span>
      <span className="text-xs text-muted-foreground">
        · {s.occupied(room.occupied, room.capacity)}
      </span>
      <Select
        aria-label={`${room.number}: ${s.capacity}`}
        value={String(room.capacity)}
        onChange={async (e) => {
          if (
            await act(
              () =>
                api(`/api/settings/dorm-rooms/${room.id}`, {
                  method: "PATCH",
                  body: { capacity: Number(e.target.value) },
                }),
              t.api.saved,
            )
          )
            await onChanged();
          else await onChanged();
        }}
        className="h-7 w-14 [&>select]:h-7 [&>select]:pr-6 [&>select]:pl-2 [&>select]:text-xs"
      >
        {[1, 2, 3, 4, 5, 6, 7, 8].map((n) => (
          <option key={n} value={n}>
            {n}
          </option>
        ))}
      </Select>
      <DeleteButton
        label={`${room.number}-xona`}
        onConfirm={async () => {
          if (
            await act(
              () => api(`/api/settings/dorm-rooms/${room.id}`, { method: "DELETE" }),
              t.api.deleted,
            )
          )
            await onChanged();
        }}
      />
    </span>
  );
}

function RoomsCard() {
  const { data, error, loading, reload } = useApi<ListResponse<DormRoom>>(
    "/api/settings/dorm-rooms",
  );
  const { run, busy, fieldErrors } = useMutation();
  const [number, setNumber] = useState("");
  const [group, setGroup] = useState<DormGroup>("qiz");
  const [capacity, setCapacity] = useState("2");

  const groups: DormGroup[] = ["qiz", "ogil"];
  return (
    <Card>
      <CardHeader title={s.roomsTitle} description={s.roomsHint} />
      <CardContent className="space-y-4">
        {!error && (
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              const r = await run(
                () =>
                  api("/api/settings/dorm-rooms", {
                    method: "POST",
                    body: { number, group, capacity: num(capacity) },
                  }),
                t.api.created,
              );
              if (r.ok) {
                setNumber("");
                await reload();
              }
            }}
            className="grid grid-cols-2 gap-3 sm:grid-cols-[9rem_10rem_7rem_max-content] sm:items-end"
          >
            <label className="text-xs font-semibold text-muted-foreground">
              {s.roomNumber}
              <Input
                inputMode="numeric"
                value={number}
                onChange={(e) => setNumber(e.target.value)}
                placeholder="211"
                className="mt-1"
                aria-invalid={!!fieldErrors.number}
              />
              <FieldError msg={fieldErrors.number} />
            </label>
            <label className="text-xs font-semibold text-muted-foreground">
              {s.group}
              <Select
                value={group}
                onChange={(e) => setGroup(e.target.value as DormGroup)}
                className="mt-1"
              >
                {groups.map((g) => (
                  <option key={g} value={g}>
                    {t.dorm.groups[g]}
                  </option>
                ))}
              </Select>
            </label>
            <label className="text-xs font-semibold text-muted-foreground">
              {s.capacity}
              <Input
                inputMode="numeric"
                value={capacity}
                onChange={(e) => setCapacity(e.target.value)}
                className="mt-1"
              />
              <FieldError msg={fieldErrors.capacity} />
            </label>
            <Button type="submit" disabled={busy} className="col-span-2 sm:col-span-1">
              {busy ? <Loader2 className="animate-spin" /> : <Plus />} {s.addRoom}
            </Button>
          </form>
        )}
        <div className="-mx-5 border-t">
          <LoadState
            loading={loading}
            error={error}
            empty={!data?.items.length}
            emptyTitle={s.noRooms}
            emptyHint={s.noClassesHint}
            onRetry={reload}
          >
            <ul className="divide-y">
              {groups.map((g) => {
                const list = data?.items.filter((r) => r.group === g) ?? [];
                return (
                  <li key={g} className="px-5 py-3">
                    <p className="text-sm font-semibold">
                      {t.dorm.groups[g]} <Badge>{list.length}</Badge>
                    </p>
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      {list.map((r) => (
                        <RoomChip key={r.id} room={r} onChanged={reload} />
                      ))}
                    </div>
                  </li>
                );
              })}
            </ul>
          </LoadState>
        </div>
      </CardContent>
    </Card>
  );
}

export function DormPanel() {
  return (
    <div className="space-y-6">
      <ShiftForm />
      <RoomsCard />
    </div>
  );
}
