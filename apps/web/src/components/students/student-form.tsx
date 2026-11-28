"use client";

import { type FormEvent, useEffect, useState } from "react";
import {
  MAX_SUBJECTS,
  type StudentDetail,
  type StudentInput,
  type StudentLookups,
} from "@toshbekov/shared";
import { FieldError, LoadState, useMutation } from "@/components/api/load-state";
import { Button } from "@/components/ui/button";
import { Input, Label, Select } from "@/components/ui/form";
import { Modal } from "@/components/ui/modal";
import { t } from "@/i18n";
import { api, useApi } from "@/lib/api";
import { formatSom } from "@/lib/format";

const s = t.studentsApi;

type Form = {
  fullName: string;
  gender: "" | "qiz" | "ogil";
  birthDate: string;
  classId: string;
  dormRoomId: string;
  subject1: string;
  subject2: string;
};

const empty: Form = {
  fullName: "",
  gender: "",
  birthDate: "",
  classId: "",
  dormRoomId: "",
  subject1: "",
  subject2: "",
};

const fromStudent = (d: StudentDetail): Form => ({
  fullName: d.fullName,
  gender: d.gender,
  birthDate: d.birthDate ?? "",
  classId: d.classId ?? "",
  dormRoomId: d.dormRoomId ?? "",
  subject1: d.subjects[0]?.id ?? "",
  subject2: d.subjects[1]?.id ?? "",
});

/** O'quvchi qo'shish / tahrirlash (fanlar 2 ta slot: ko'pi bilan 2 ta — API ham 409 bilan tekshiradi) */
export function StudentForm({
  open,
  onOpenChange,
  student,
  onSaved,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  /** Berilsa — tahrirlash */
  student?: StudentDetail;
  onSaved: (id: string) => void;
}) {
  const lookups = useApi<StudentLookups>("/api/students/lookups");
  const { run, busy, fieldErrors, setFieldErrors } = useMutation();
  const [f, setF] = useState<Form>(empty);

  useEffect(() => {
    if (open) {
      setF(student ? fromStudent(student) : empty);
      setFieldErrors({});
    }
  }, [open, student, setFieldErrors]);

  const set = <K extends keyof Form>(k: K, v: Form[K]) => setF((x) => ({ ...x, [k]: v }));
  const subjects = lookups.data?.subjects ?? [];
  const chosen = [f.subject1, f.subject2].filter(Boolean);
  const fee = chosen.reduce((a, id) => a + (subjects.find((x) => x.id === id)?.price ?? 0), 0);
  const rooms = (lookups.data?.dormRooms ?? []).filter((r) => !f.gender || r.group === f.gender);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const body: StudentInput = {
      fullName: f.fullName,
      gender: f.gender as "qiz" | "ogil",
      birthDate: f.birthDate || null,
      classId: f.classId || null,
      dormRoomId: f.dormRoomId || null,
      subjectIds: chosen.slice(0, MAX_SUBJECTS),
    };
    const r = student
      ? await run(
          () => api<{ id: string }>(`/api/students/${student.id}`, { method: "PATCH", body }),
          s.saved,
        )
      : await run(() => api<{ id: string }>("/api/students", { method: "POST", body }), s.created);
    if (r.ok && r.data) {
      onOpenChange(false);
      onSaved(r.data.id);
    }
  };

  return (
    <Modal open={open} onOpenChange={onOpenChange} title={student ? s.formEdit : s.formAdd}>
      <LoadState
        loading={lookups.loading}
        error={lookups.error}
        empty={false}
        emptyTitle=""
        onRetry={lookups.reload}
      >
        <form onSubmit={submit} className="space-y-4" noValidate>
          <div>
            <Label htmlFor="st-name">{s.fullName}</Label>
            <Input
              id="st-name"
              value={f.fullName}
              onChange={(e) => set("fullName", e.target.value)}
              autoComplete="off"
              className="mt-1"
            />
            <FieldError msg={fieldErrors.fullName} />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <Label htmlFor="st-gender">{s.gender}</Label>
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
              <Label htmlFor="st-birth">{s.birthDate}</Label>
              <Input
                id="st-birth"
                type="date"
                className="mt-1"
                value={f.birthDate}
                onChange={(e) => set("birthDate", e.target.value)}
              />
              <FieldError msg={fieldErrors.birthDate} />
            </div>
          </div>
          <div>
            <Label htmlFor="st-class">{s.class}</Label>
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
            <legend className="text-xs font-semibold text-muted-foreground">{s.subjects}</legend>
            <div className="mt-1 grid grid-cols-2 gap-3">
              {(["subject1", "subject2"] as const).map((k, i) => (
                <Select
                  key={k}
                  aria-label={s.subjectSlot(i + 1)}
                  value={f[k]}
                  onChange={(e) => set(k, e.target.value)}
                >
                  <option value="">{s.none}</option>
                  {subjects
                    .filter((x) => x.active || x.id === f[k])
                    .filter((x) => x.id !== (k === "subject1" ? f.subject2 : f.subject1))
                    .map((x) => (
                      <option key={x.id} value={x.id}>
                        {x.name} · {formatSom(x.price)}
                      </option>
                    ))}
                </Select>
              ))}
            </div>
            <FieldError msg={fieldErrors.subjectIds} />
            <p className="mt-1.5 text-xs text-muted-foreground">{s.fee(formatSom(fee))}</p>
          </fieldset>
          <div>
            <Label htmlFor="st-room">{s.dormRoom}</Label>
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
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              {s.cancel}
            </Button>
            <Button type="submit" disabled={busy}>
              {s.save}
            </Button>
          </div>
        </form>
      </LoadState>
    </Modal>
  );
}
