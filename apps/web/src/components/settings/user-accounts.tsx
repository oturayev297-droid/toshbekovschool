"use client";

import { type FormEvent, useEffect, useState } from "react";
import { KeyRound, Power, UserPlus, Users } from "lucide-react";
import {
  type ListResponse,
  type ParentAccountCreated,
  STAFF_ROLES,
  type Subject,
  type TempCredentials,
  type UserListItem,
} from "@toshbekov/shared";
import { FieldError, LoadState, useMutation } from "@/components/api/api-state";
import { CredentialsModal } from "@/components/students/credentials-modal";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Input, Label, Select } from "@/components/ui/form";
import { Modal } from "@/components/ui/modal";
import { ParentAccountModal } from "./parent-account-form";
import { t } from "@/i18n";
import { api, useApi } from "@/lib/api";
import { cn } from "@/lib/utils";

const ac = t.accounts;
const roleName = (r: string) => t.devRole.names[r as keyof typeof t.devRole.names] ?? r;

const when = (iso: string) => {
  const d = new Date(Date.parse(iso) + 5 * 3600 * 1000);
  const p = (n: number) => String(n).padStart(2, "0");
  return `${p(d.getUTCDate())}.${p(d.getUTCMonth() + 1)} ${p(d.getUTCHours())}:${p(d.getUTCMinutes())}`;
};

type Form = { fullName: string; role: string; phone: string; email: string; subjectId: string };
const empty: Form = { fullName: "", role: "", phone: "", email: "", subjectId: "" };

/**
 * Sozlamalar → Foydalanuvchilar va rollar: xodim, ustoz va ota-ona hisoblarini faqat direktor ochadi
 * (bir martalik parol bilan). Ota-ona — farzand(lar)iga bog'lanib ochiladi.
 */
export function UserAccountsCard() {
  const [view, setView] = useState<"staff" | "parents">("staff");
  const q = useApi<ListResponse<UserListItem>>(
    view === "parents" ? "/api/users?role=otaona" : "/api/users",
  );
  const [parentOpen, setParentOpen] = useState(false);
  const subjects = useApi<ListResponse<Subject>>("/api/settings/subjects");
  const { run, act, busy, fieldErrors, setFieldErrors } = useMutation();
  const [open, setOpen] = useState(false);
  const [f, setF] = useState<Form>(empty);
  const [cred, setCred] = useState<{
    value: TempCredentials;
    name: string;
    notes?: string[];
  } | null>(null);

  const parentCreated = (r: ParentAccountCreated) => {
    setParentOpen(false);
    setView("parents");
    setCred({
      value: r.credentials,
      name: r.fullName,
      notes: [
        ac.parentLinked(r.children.map((c) => c.fullName).join(", ")),
        ...(r.canLogin ? [] : [ac.parentNoLogin]),
      ],
    });
    void q.reload();
  };
  /** Parolni tiklashdan oldin tasdiqlash (eski parol va sessiyalar bekor bo'ladi) */
  const [resetting, setResetting] = useState<UserListItem | null>(null);

  const resetPassword = async (u: UserListItem) => {
    const r = await run(
      () =>
        api<TempCredentials>(`/api/users/${u.id}/reset-password`, {
          method: "POST",
          body: {},
        }),
      ac.credTitle,
    );
    setResetting(null);
    if (r.ok && r.data) {
      setCred({ value: r.data, name: u.fullName });
      void q.reload();
    }
  };
  useEffect(() => {
    if (open) {
      setF(empty);
      setFieldErrors({});
    }
  }, [open, setFieldErrors]);
  const set = (k: keyof Form, v: string) => setF((x) => ({ ...x, [k]: v }));

  const create = async (e: FormEvent) => {
    e.preventDefault();
    const r = await run(
      () =>
        api<UserListItem & { credentials: TempCredentials }>("/api/users", {
          method: "POST",
          body: {
            fullName: f.fullName,
            role: f.role || undefined,
            phone: f.phone,
            email: f.email,
            subjectId: f.role === "oqituvchi" ? f.subjectId : "",
          },
        }),
      ac.userCreated,
    );
    if (r.ok && r.data) {
      setOpen(false);
      setCred({ value: r.data.credentials, name: r.data.fullName });
      void q.reload();
    }
  };

  return (
    <Card>
      <CardHeader
        title={ac.usersTitle}
        description={ac.usersDesc}
        action={
          <div className="flex flex-wrap gap-2">
            <Button size="sm" variant="outline" onClick={() => setParentOpen(true)}>
              <Users /> {ac.addParent}
            </Button>
            <Button size="sm" onClick={() => setOpen(true)}>
              <UserPlus /> {ac.addUser}
            </Button>
          </div>
        }
      />
      <div className="px-5 pb-3">
        <div
          role="radiogroup"
          aria-label={ac.usersTitle}
          className="inline-flex gap-1 rounded-md bg-muted p-1"
        >
          {(
            [
              ["staff", ac.tabStaff],
              ["parents", ac.tabParents],
            ] as const
          ).map(([v, label]) => (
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
              {label}
            </button>
          ))}
        </div>
      </div>
      <CardContent className="px-0 pb-2">
        <LoadState
          loading={q.loading && !q.data}
          error={q.error}
          empty={q.data?.items.length === 0}
          emptyTitle={view === "parents" ? ac.noParents : ac.noUsers}
          emptyHint={view === "parents" ? ac.noParentsHint : undefined}
          onRetry={q.reload}
        >
          <ul className="divide-y">
            {q.data?.items.map((u) => (
              <li key={u.id} className="flex flex-wrap items-center gap-3 px-5 py-3">
                <div className="min-w-0 flex-1 basis-56">
                  <p
                    className={cn(
                      "text-sm font-semibold",
                      !u.active && "text-muted-foreground line-through",
                    )}
                  >
                    {u.fullName}
                  </p>
                  <p className="text-xs text-muted-foreground">
                    {[u.phone, u.email, u.login].filter(Boolean).join(" · ") || "—"} ·{" "}
                    {u.lastLoginAt ? ac.lastLogin(when(u.lastLoginAt)) : ac.neverLogged}
                  </p>
                  {u.children && (
                    <p className="text-xs text-muted-foreground">
                      {u.children.length ? ac.childrenOf(u.children.join(", ")) : ac.noChildren}
                    </p>
                  )}
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <Badge variant="info">{roleName(u.role)}</Badge>
                  {!u.active && <Badge variant="danger">{ac.inactive}</Badge>}
                  {u.active && u.mustChangePassword && (
                    <Badge variant="warning">{ac.mustChange}</Badge>
                  )}
                  {u.active && !u.hasPassword && <Badge>{ac.noPassword}</Badge>}
                  {u.role !== "direktor" && (
                    <>
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={busy || !u.active}
                        aria-label={`${ac.staffReset}: ${u.fullName}`}
                        onClick={() => setResetting(u)}
                      >
                        <KeyRound /> {ac.staffReset}
                      </Button>
                      <Button
                        size="sm"
                        variant="ghost"
                        disabled={busy}
                        aria-label={`${u.active ? ac.deactivate : ac.activate}: ${u.fullName}`}
                        onClick={async () => {
                          if (
                            await act(
                              () =>
                                api(`/api/users/${u.id}/${u.active ? "deactivate" : "activate"}`, {
                                  method: "POST",
                                  body: {},
                                }),
                              u.active ? ac.deactivated : ac.activated,
                            )
                          )
                            void q.reload();
                        }}
                      >
                        <Power className={u.active ? "text-destructive" : "text-success"} />{" "}
                        {u.active ? ac.deactivate : ac.activate}
                      </Button>
                    </>
                  )}
                </div>
              </li>
            ))}
          </ul>
        </LoadState>
      </CardContent>

      <Modal open={open} onOpenChange={setOpen} title={ac.addUser}>
        <form onSubmit={create} className="space-y-4" noValidate>
          <div>
            <Label htmlFor="u-name" className="block">
              {ac.fullName}
            </Label>
            <Input
              id="u-name"
              className="mt-1"
              value={f.fullName}
              onChange={(e) => set("fullName", e.target.value)}
            />
            <FieldError msg={fieldErrors.fullName} />
          </div>
          <div>
            <Label htmlFor="u-role" className="block">
              {ac.role}
            </Label>
            <Select
              id="u-role"
              className="mt-1"
              value={f.role}
              onChange={(e) => set("role", e.target.value)}
            >
              <option value="">{t.studentsApi.none}</option>
              {STAFF_ROLES.map((r) => (
                <option key={r} value={r}>
                  {roleName(r)}
                </option>
              ))}
            </Select>
            <FieldError msg={fieldErrors.role} />
          </div>
          {f.role === "oqituvchi" && (
            <div>
              <Label htmlFor="u-subject" className="block">
                {ac.subject}
              </Label>
              <Select
                id="u-subject"
                className="mt-1"
                value={f.subjectId}
                onChange={(e) => set("subjectId", e.target.value)}
              >
                <option value="">{t.studentsApi.none}</option>
                {subjects.data?.items
                  .filter((x) => x.active)
                  .map((x) => (
                    <option key={x.id} value={x.id}>
                      {x.name}
                    </option>
                  ))}
              </Select>
              <FieldError msg={fieldErrors.subjectId} />
            </div>
          )}
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <Label htmlFor="u-phone" className="block">
                {ac.phone}
              </Label>
              <Input
                id="u-phone"
                className="mt-1"
                inputMode="tel"
                placeholder={t.studentsApi.phonePh}
                value={f.phone}
                onChange={(e) => set("phone", e.target.value)}
              />
              <FieldError msg={fieldErrors.phone} />
            </div>
            <div>
              <Label htmlFor="u-email" className="block">
                {ac.email}
              </Label>
              <Input
                id="u-email"
                className="mt-1"
                type="email"
                value={f.email}
                onChange={(e) => set("email", e.target.value)}
              />
              <FieldError msg={fieldErrors.email} />
            </div>
          </div>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setOpen(false)}>
              {t.studentsApi.cancel}
            </Button>
            <Button type="submit" disabled={busy}>
              {t.studentsApi.save}
            </Button>
          </div>
        </form>
      </Modal>
      <Modal
        open={!!resetting}
        onOpenChange={(o) => !o && setResetting(null)}
        title={resetting ? ac.resetConfirmTitle(resetting.fullName) : ""}
        description={ac.resetConfirmText}
      >
        <div className="flex justify-end gap-2">
          <Button variant="outline" onClick={() => setResetting(null)} disabled={busy}>
            {ac.resetCancel}
          </Button>
          <Button onClick={() => resetting && void resetPassword(resetting)} disabled={busy}>
            <KeyRound /> {ac.resetConfirm}
          </Button>
        </div>
      </Modal>
      <ParentAccountModal
        open={parentOpen}
        onOpenChange={setParentOpen}
        onCreated={parentCreated}
      />
      <CredentialsModal
        value={cred?.value ?? null}
        name={cred?.name ?? ""}
        notes={cred?.notes}
        onClose={() => setCred(null)}
      />
    </Card>
  );
}
