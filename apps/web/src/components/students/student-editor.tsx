"use client";

import { type FormEvent, useEffect, useMemo, useState } from "react";
import { Check } from "lucide-react";
import {
  ageFrom,
  isPrimaryGrade,
  MAX_SUBJECTS,
  type StudentDetail,
  type StudentLookups,
  tashkentToday,
} from "@toshbekov/shared";
import { FieldError, LoadState, useMutation } from "@/components/api/api-state";
import { Button } from "@/components/ui/button";
import { Input, Label, Select } from "@/components/ui/form";
import { Modal } from "@/components/ui/modal";
import { t } from "@/i18n";
import { api, useApi } from "@/lib/api";
import { formatSom } from "@/lib/format";
import { cn } from "@/lib/utils";

const s = t.studentsApi;
const ac = t.accounts;

type Form = {
  firstName: string;
  lastName: string;
  gender: "" | "qiz" | "ogil";
  birthDate: string;
  classId: string;
  dormRoomId: string;
  subjectIds: string[];
  parentName: string;
  parentPhone: string;
  parentEmail: string;
};

const empty: Form = {
  firstName: "",
  lastName: "",
  gender: "",
  birthDate: "",
  classId: "",
  dormRoomId: "",
  subjectIds: [],
  parentName: "",
  parentPhone: "",
  parentEmail: "",
};

const fromStudent = (d: StudentDetail): Form => ({
  ...empty,
  firstName: d.firstName,
  lastName: d.lastName,
  gender: d.gender,
  birthDate: d.birthDate ?? "",
  classId: d.classId ?? "",
  dormRoomId: d.dormRoomId ?? "",
  subjectIds: d.subjects.map((x) => x.id),
});

/**
 * O'quvchi formasi.
 * - create (faqat zavuch): ism, familiya, tug'ilgan sana (yosh avtomatik), sinf, aniq 2 fan, ota-ona;
 *   saqlangach — "Tasdiq kutilmoqda" (direktor tasdiqlaydi).
 * - edit: shaxsiy ma'lumot, sinf, fanlar, yotoqxona.
 * Fanlar sinf turiga qarab: boshlang'ich (1–4) — Prezident maktabiga tayyorlov fanlari, boshqalar — faol asosiy fanlar.
 * Aniq 2 ta tanlanmaguncha saqlab bo'lmaydi (forma); API (Zod) va baza ham tekshiradi.
 */
export function StudentForm({
  open,
  onOpenChange,
  student,
  onSaved,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  /** Berilsa — tahrirlash; aks holda — yangi o'quvchi (zavuch) */
  student?: StudentDetail;
  onSaved: (id: string) => void;
}) {
  const lookups = useApi<StudentLookups>(open ? "/api/students/lookups" : "");
  const { run, busy, fieldErrors, setFieldErrors } = useMutation();
  const [f, setF] = useState<Form>(empty);
  const [today, setToday] = useState("");

  useEffect(() => {
    if (open) {
      setF(student ? fromStudent(student) : empty);
      setFieldErrors({});
      setToday(tashkentToday());
    }
  }, [open, student, setFieldErrors]);

  const set = <K extends keyof Form>(k: K, v: Form[K]) => setF((x) => ({ ...x, [k]: v }));
  const cls = lookups.data?.classes.find((c) => c.id === f.classId);
  const primary = cls ? isPrimaryGrade(cls.grade) : null;
  const options = useMemo(
    () =>
      (lookups.data?.subjects ?? []).filter(
        (x) =>
          primary !== null &&
          (x.group === "boshlangich") === primary &&
          (x.active || f.subjectIds.includes(x.id)),
      ),
    [lookups.data, primary, f.subjectIds],
  );
  // Sinf turi o'zgarsa — mos kelmaydigan fanlar olib tashlanadi
  useEffect(() => {
    if (primary === null || !lookups.data) return;
    setF((x) => {
      const keep = x.subjectIds.filter((id) => options.some((o) => o.id === id));
      return keep.length === x.subjectIds.length ? x : { ...x, subjectIds: keep };
    });
  }, [primary, options, lookups.data]);

  const toggle = (id: string) =>
    setF((x) =>
      x.subjectIds.includes(id)
        ? { ...x, subjectIds: x.subjectIds.filter((y) => y !== id) }
        : x.subjectIds.length >= MAX_SUBJECTS
          ? x
          : { ...x, subjectIds: [...x.subjectIds, id] },
    );
  const fee = f.subjectIds.reduce(
    (a, id) => a + (lookups.data?.subjects.find((x) => x.id === id)?.price ?? 0),
    0,
  );
  const age = f.birthDate && today && f.birthDate <= today ? ageFrom(f.birthDate, today) : null;
  const rooms = (lookups.data?.dormRooms ?? []).filter((r) => !f.gender || r.group === f.gender);
  const twoPicked = f.subjectIds.length === MAX_SUBJECTS;

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const base = {
      firstName: f.firstName,
      lastName: f.lastName,
      gender: f.gender || undefined,
      birthDate: f.birthDate || undefined,
      classId: f.classId || undefined,
      dormRoomId: f.dormRoomId || null,
      subjectIds: f.subjectIds,
    };
    const r = student
      ? await run(
          () => api<{ id: string }>(`/api/students/${student.id}`, { method: "PATCH", body: base }),
          s.saved,
        )
      : await run(
          () =>
            api<{ id: string }>("/api/students", {
              method: "POST",
              body: {
                ...base,
                parent: { fullName: f.parentName, phone: f.parentPhone, email: f.parentEmail },
              },
            }),
          ac.created,
        );
    if (r.ok && r.data) {
      onOpenChange(false);
      onSaved(r.data.id);
    }
  };

  return (
    <Modal open={open} onOpenChange={onOpenChange} title={student ? s.formEdit : s.formAdd}>
      <LoadState
        loading={lookups.loading && !lookups.data}
        error={lookups.error}
        empty={false}
        emptyTitle=""
        onRetry={lookups.reload}
      >
        <form onSubmit={submit} className="space-y-4" noValidate>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <Label htmlFor="st-first" className="block">
                {ac.firstName}
              </Label>
              <Input
                id="st-first"
                value={f.firstName}
                onChange={(e) => set("firstName", e.target.value)}
                autoComplete="off"
                className="mt-1"
              />
              <FieldError msg={fieldErrors.firstName} />
            </div>
            <div>
              <Label htmlFor="st-last" className="block">
                {ac.lastName}
              </Label>
              <Input
                id="st-last"
                value={f.lastName}
                onChange={(e) => set("lastName", e.target.value)}
                autoComplete="off"
                className="mt-1"
              />
              <FieldError msg={fieldErrors.lastName} />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <Label htmlFor="st-gender" className="block">
                {s.gender}
              </Label>
              <Select
                id="st-gender"
                className="mt-1"
                value={f.gender}
                onChange={(e) => {
                  set("gender", e.target.value as Form["gender"]);
                  set("dormRoomId", "");
                }}
              >
                <option value="">{s.none}</option>
                <option value="qiz">{s.genders.qiz}</option>
                <option value="ogil">{s.genders.ogil}</option>
              </Select>
              <FieldError msg={fieldErrors.gender} />
            </div>
            <div>
              <Label htmlFor="st-birth" className="block">
                {ac.birthDate}
              </Label>
              <Input
                id="st-birth"
                type="date"
                className="mt-1"
                max={today || undefined}
                value={f.birthDate}
                onChange={(e) => set("birthDate", e.target.value)}
              />
              {age !== null && (
                <p className="mt-1 text-xs font-semibold text-primary" aria-live="polite">
                  {ac.ageAuto(age)}
                </p>
              )}
              <FieldError msg={fieldErrors.birthDate} />
            </div>
          </div>
          <div>
            <Label htmlFor="st-class" className="block">
              {s.class}
            </Label>
            <Select
              id="st-class"
              className="mt-1"
              value={f.classId}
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

          <fieldset>
            <legend className="flex w-full items-center justify-between text-xs font-semibold text-muted-foreground">
              <span>
                {primary === null ? s.subjects : primary ? ac.subjectsPrimary : ac.subjectsSenior}
              </span>
              <span className={cn("tabular-nums", twoPicked ? "text-success" : "text-warning")}>
                {ac.pickedCount(f.subjectIds.length)}
              </span>
            </legend>
            {primary === null ? (
              <p className="mt-1.5 rounded-md border border-dashed px-3 py-2.5 text-sm text-muted-foreground">
                {ac.classFirst}
              </p>
            ) : (
              <ul className="mt-1.5 grid gap-1.5 sm:grid-cols-2">
                {options.map((x) => {
                  const on = f.subjectIds.includes(x.id);
                  const locked = !on && twoPicked;
                  return (
                    <li key={x.id}>
                      <button
                        type="button"
                        role="checkbox"
                        aria-checked={on}
                        disabled={locked}
                        onClick={() => toggle(x.id)}
                        className={cn(
                          "flex w-full items-center gap-2.5 rounded-md border px-3 py-2 text-left text-sm transition-colors",
                          "focus-visible:ring-[3px] focus-visible:ring-ring/40 focus-visible:outline-none",
                          on ? "border-primary bg-primary/5" : "hover:bg-secondary",
                          locked && "cursor-not-allowed opacity-50",
                        )}
                      >
                        <span
                          className={cn(
                            "grid size-4 shrink-0 place-items-center rounded border",
                            on && "border-primary bg-primary text-primary-foreground",
                          )}
                        >
                          {on && <Check className="size-3" />}
                        </span>
                        <span className="min-w-0 flex-1 font-medium">{x.name}</span>
                        {x.price !== null && (
                          <span className="shrink-0 text-xs text-muted-foreground tabular-nums">
                            {formatSom(x.price)}
                          </span>
                        )}
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
            <FieldError msg={fieldErrors.subjectIds} />
            <p className="mt-1.5 text-xs text-muted-foreground">{s.fee(formatSom(fee))}</p>
          </fieldset>

          <div>
            <Label htmlFor="st-room" className="block">
              {s.dormRoom}
            </Label>
            <Select
              id="st-room"
              className="mt-1"
              value={f.dormRoomId}
              disabled={!f.gender}
              onChange={(e) => set("dormRoomId", e.target.value)}
            >
              <option value="">{s.noDorm}</option>
              {rooms.map((r) => (
                <option
                  key={r.id}
                  value={r.id}
                  disabled={r.occupied >= r.capacity && r.id !== student?.dormRoomId}
                >
                  {s.roomOption(r.number, r.occupied, r.capacity)}
                </option>
              ))}
            </Select>
            <FieldError msg={fieldErrors.dormRoomId} />
          </div>

          {!student && (
            <fieldset className="space-y-3 rounded-lg border p-3">
              <legend className="px-1 text-xs font-semibold text-muted-foreground">
                {ac.parentTitle}
              </legend>
              <div>
                <Label htmlFor="st-pphone" className="block">
                  {ac.parentPhone}
                </Label>
                <Input
                  id="st-pphone"
                  inputMode="tel"
                  placeholder={s.phonePh}
                  className="mt-1"
                  value={f.parentPhone}
                  onChange={(e) => set("parentPhone", e.target.value)}
                />
                <FieldError msg={fieldErrors["parent.phone"]} />
              </div>
              <div>
                <Label htmlFor="st-pemail" className="block">
                  {ac.parentEmail}
                </Label>
                <Input
                  id="st-pemail"
                  type="email"
                  inputMode="email"
                  className="mt-1"
                  value={f.parentEmail}
                  onChange={(e) => set("parentEmail", e.target.value)}
                />
                <FieldError msg={fieldErrors["parent.email"]} />
              </div>
              <div>
                <Label htmlFor="st-pname" className="block">
                  {ac.parentName}
                </Label>
                <Input
                  id="st-pname"
                  className="mt-1"
                  value={f.parentName}
                  onChange={(e) => set("parentName", e.target.value)}
                />
                <FieldError msg={fieldErrors["parent.fullName"]} />
              </div>
            </fieldset>
          )}

          <div className="flex flex-wrap items-center justify-end gap-2 pt-2">
            {!twoPicked && <span className="mr-auto text-xs text-warning">{ac.needTwo}</span>}
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              {s.cancel}
            </Button>
            <Button type="submit" disabled={busy || !twoPicked}>
              {s.save}
            </Button>
          </div>
        </form>
      </LoadState>
    </Modal>
  );
}
