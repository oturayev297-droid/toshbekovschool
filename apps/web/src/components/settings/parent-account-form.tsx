"use client";

import { type FormEvent, useEffect, useState } from "react";
import { Loader2, Search, X } from "lucide-react";
import {
  MAX_CHILDREN_PER_FORM,
  MAX_PARENTS,
  type Paged,
  type ParentAccountCreated,
  type Relation,
  type StudentListItem,
} from "@toshbekov/shared";
import { FieldError, useMutation } from "@/components/api/api-state";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input, Label, Select } from "@/components/ui/form";
import { Modal } from "@/components/ui/modal";
import { t } from "@/i18n";
import { api } from "@/lib/api";

const ac = t.accounts;
const RELATIONS: Relation[] = ["ona", "ota", "vasiy"];
type Picked = { id: string; fullName: string; className: string | null; pending: boolean };

/**
 * Direktor ota-ona hisobini ochadi: F.I.Sh., telefon (login), ixtiyoriy Gmail (Google bilan kirish),
 * kimligi va farzand(lar)i — saqlanganda bir martalik parol chiqadi.
 */
export function ParentAccountModal({
  open,
  onOpenChange,
  onCreated,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onCreated: (r: ParentAccountCreated) => void;
}) {
  const { run, busy, fieldErrors, setFieldErrors } = useMutation();
  const [fullName, setFullName] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [relation, setRelation] = useState<Relation | "">("");
  const [picked, setPicked] = useState<Picked[]>([]);
  const [query, setQuery] = useState("");
  const [found, setFound] = useState<StudentListItem[] | null>(null);
  const [searching, setSearching] = useState(false);

  useEffect(() => {
    if (!open) return;
    setFullName("");
    setPhone("");
    setEmail("");
    setRelation("");
    setPicked([]);
    setQuery("");
    setFound(null);
    setFieldErrors({});
  }, [open, setFieldErrors]);

  // Farzandni ism bo'yicha qidirish (kamida 2 harf, 300 ms kechikish bilan)
  useEffect(() => {
    const q = query.trim();
    if (q.length < 2) {
      setFound(null);
      return;
    }
    let alive = true;
    setSearching(true);
    const id = setTimeout(async () => {
      try {
        const r = await api<Paged<StudentListItem>>(
          `/api/students?pageSize=8&q=${encodeURIComponent(q)}`,
        );
        if (alive) setFound(r.items);
      } catch {
        if (alive) setFound([]);
      } finally {
        if (alive) setSearching(false);
      }
    }, 300);
    return () => {
      alive = false;
      clearTimeout(id);
    };
  }, [query]);

  const pick = (s: StudentListItem) => {
    setPicked((p) =>
      p.some((x) => x.id === s.id) || p.length >= MAX_CHILDREN_PER_FORM
        ? p
        : [
            ...p,
            {
              id: s.id,
              fullName: s.fullName,
              className: s.className,
              pending: s.status !== "faol",
            },
          ],
    );
    setQuery("");
    setFound(null);
  };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const r = await run(
      () =>
        api<ParentAccountCreated>("/api/users/parent", {
          method: "POST",
          body: {
            fullName,
            phone,
            email,
            relation: relation || undefined,
            studentIds: picked.map((x) => x.id),
          },
        }),
      ac.parentCreated,
    );
    if (r.ok && r.data) onCreated(r.data);
  };

  return (
    <Modal
      open={open}
      onOpenChange={onOpenChange}
      title={ac.addParent}
      description={ac.addParentHint}
    >
      <form onSubmit={submit} className="space-y-4" noValidate>
        <div>
          <Label htmlFor="pa-name" className="block">
            {ac.parentFullName}
          </Label>
          <Input
            id="pa-name"
            className="mt-1"
            value={fullName}
            onChange={(e) => setFullName(e.target.value)}
          />
          <FieldError msg={fieldErrors.fullName} />
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <Label htmlFor="pa-phone" className="block">
              {ac.parentPhoneLogin}
            </Label>
            <Input
              id="pa-phone"
              className="mt-1"
              inputMode="tel"
              placeholder={t.studentsApi.phonePh}
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
            />
            <FieldError msg={fieldErrors.phone} />
          </div>
          <div>
            <Label htmlFor="pa-relation" className="block">
              {ac.parentRelation}
            </Label>
            <Select
              id="pa-relation"
              className="mt-1"
              value={relation}
              onChange={(e) => setRelation(e.target.value as Relation | "")}
            >
              <option value="">{t.studentsApi.none}</option>
              {RELATIONS.map((r) => (
                <option key={r} value={r}>
                  {t.studentsApi.relations[r]}
                </option>
              ))}
            </Select>
            <FieldError msg={fieldErrors.relation} />
          </div>
        </div>
        <div>
          <Label htmlFor="pa-email" className="block">
            {ac.parentGmail}
          </Label>
          <Input
            id="pa-email"
            className="mt-1"
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />
          <FieldError msg={fieldErrors.email} />
        </div>

        <div>
          <Label htmlFor="pa-child" className="block">
            {ac.parentChildren}
          </Label>
          {picked.length > 0 && (
            <ul className="mt-1.5 flex flex-wrap gap-2" aria-label={ac.parentChildren}>
              {picked.map((x) => (
                <li
                  key={x.id}
                  className="inline-flex items-center gap-1 rounded-full border bg-card py-0.5 pr-0.5 pl-3 text-sm"
                >
                  <span className="font-semibold">{x.fullName}</span>
                  <span className="text-xs text-muted-foreground">
                    {x.className ? ` · ${x.className}` : ""}
                  </span>
                  {x.pending && <Badge variant="warning">{ac.childPending}</Badge>}
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    className="size-7"
                    aria-label={`${ac.childRemove}: ${x.fullName}`}
                    onClick={() => setPicked((p) => p.filter((y) => y.id !== x.id))}
                  >
                    <X className="size-3.5" />
                  </Button>
                </li>
              ))}
            </ul>
          )}
          <div className="relative mt-1.5">
            <Search
              className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"
              aria-hidden
            />
            <Input
              id="pa-child"
              className="pl-9"
              placeholder={ac.childSearchPh}
              value={query}
              disabled={picked.length >= MAX_CHILDREN_PER_FORM}
              onChange={(e) => setQuery(e.target.value)}
              autoComplete="off"
            />
          </div>
          {searching && (
            <p className="mt-1.5 flex items-center gap-2 text-xs text-muted-foreground">
              <Loader2 className="size-3.5 animate-spin" /> {ac.childSearching}
            </p>
          )}
          {!searching && found && (
            <ul className="mt-1.5 max-h-56 divide-y overflow-y-auto rounded-md border">
              {found.length === 0 && (
                <li className="px-3 py-2 text-sm text-muted-foreground">{ac.childNotFound}</li>
              )}
              {found.map((s) => {
                const full = s.parentsCount >= MAX_PARENTS;
                const chosen = picked.some((x) => x.id === s.id);
                return (
                  <li key={s.id}>
                    <button
                      type="button"
                      disabled={full || chosen || s.archived}
                      onClick={() => pick(s)}
                      className="flex w-full items-center justify-between gap-3 px-3 py-2 text-left text-sm hover:bg-muted disabled:cursor-not-allowed disabled:opacity-60"
                    >
                      <span className="min-w-0">
                        <span className="font-semibold">{s.fullName}</span>
                        <span className="text-muted-foreground">
                          {s.className ? ` · ${s.className}` : ""}
                        </span>
                      </span>
                      <span className="shrink-0 text-xs text-muted-foreground">
                        {full
                          ? ac.childFull(MAX_PARENTS)
                          : chosen
                            ? ac.childChosen
                            : s.status !== "faol"
                              ? ac.childPending
                              : ac.childParents(s.parentsCount)}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
          <FieldError msg={fieldErrors.studentIds} />
          <p className="mt-1.5 text-xs text-muted-foreground">{ac.childHint}</p>
        </div>

        <div className="flex justify-end gap-2 pt-1">
          <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
            {t.studentsApi.cancel}
          </Button>
          <Button type="submit" disabled={busy}>
            {busy && <Loader2 className="animate-spin" />} {ac.parentSubmit}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
