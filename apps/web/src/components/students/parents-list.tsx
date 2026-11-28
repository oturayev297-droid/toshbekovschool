"use client";

import { type FormEvent, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { ChevronLeft, ChevronRight, Copy, KeyRound, Plus, Send } from "lucide-react";
import type { Paged, ParentListItem, TelegramCode } from "@toshbekov/shared";
import { FieldError, LoadState, useMutation } from "@/components/api/load-state";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input, Label, SearchInput } from "@/components/ui/form";
import { Modal } from "@/components/ui/modal";
import { useToast } from "@/components/ui/toast";
import { t } from "@/i18n";
import { api, useApi } from "@/lib/api";

const s = t.studentsApi;
const PAGE_SIZE = 10;

/** Toshkent vaqtida "28.11 · 21:40" */
export function formatUntil(iso: string) {
  const d = new Date(Date.parse(iso) + 5 * 3600 * 1000);
  const p = (n: number) => String(n).padStart(2, "0");
  return `${p(d.getUTCDate())}.${p(d.getUTCMonth() + 1)} · ${p(d.getUTCHours())}:${p(d.getUTCMinutes())}`;
}

/** Yaratilgan kodni ko'rsatish (faqat shu oynada; ro'yxatda kod qaytarilmaydi) */
export function TelegramCodeModal({
  code,
  name,
  onClose,
}: {
  code: TelegramCode | null;
  name: string;
  onClose: () => void;
}) {
  const { push } = useToast();
  return (
    <Modal
      open={!!code}
      onOpenChange={(o) => !o && onClose()}
      title={`${s.codeTitle} — ${name}`}
      description={code ? s.codeHint(formatUntil(code.expiresAt)) : undefined}
    >
      {code && (
        <div className="space-y-4 text-center">
          <p
            className="rounded-md bg-surface-soft/60 py-4 font-mono text-3xl font-bold tracking-[0.3em] text-primary"
            aria-label={s.codeTitle}
          >
            {code.code}
          </p>
          <Button
            variant="outline"
            onClick={async () => {
              await navigator.clipboard?.writeText(code.code).catch(() => undefined);
              push({ kind: "success", title: s.copied });
            }}
          >
            <Copy /> {s.copy}
          </Button>
        </div>
      )}
    </Modal>
  );
}

function ParentForm({
  open,
  onOpenChange,
  onSaved,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  onSaved: () => void;
}) {
  const { run, busy, fieldErrors, setFieldErrors } = useMutation();
  const [fullName, setName] = useState("");
  const [phone, setPhone] = useState("");
  useEffect(() => {
    if (open) {
      setName("");
      setPhone("");
      setFieldErrors({});
    }
  }, [open, setFieldErrors]);
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const r = await run(
      () => api("/api/parents", { method: "POST", body: { fullName, phone } }),
      t.api.created,
    );
    if (r.ok) {
      onOpenChange(false);
      onSaved();
    }
  };
  return (
    <Modal open={open} onOpenChange={onOpenChange} title={s.addParent}>
      <form onSubmit={submit} className="space-y-4" noValidate>
        <div>
          <Label htmlFor="pa-name">{s.fullName}</Label>
          <Input
            id="pa-name"
            className="mt-1"
            value={fullName}
            onChange={(e) => setName(e.target.value)}
          />
          <FieldError msg={fieldErrors.fullName} />
        </div>
        <div>
          <Label htmlFor="pa-phone">{s.phone}</Label>
          <Input
            id="pa-phone"
            className="mt-1"
            inputMode="tel"
            placeholder={s.phonePh}
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
          />
          <FieldError msg={fieldErrors.phone} />
        </div>
        <div className="flex justify-end gap-2">
          <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
            {s.cancel}
          </Button>
          <Button type="submit" disabled={busy}>
            {s.save}
          </Button>
        </div>
      </form>
    </Modal>
  );
}

/** Direktor → O'quvchilar → «Ota-onalar»: ro'yxat, qidiruv, qo'shish, Telegram ulanish kodi */
export function ParentsList() {
  const [q, setQ] = useState("");
  const [debounced, setDebounced] = useState("");
  const [page, setPage] = useState(1);
  const [adding, setAdding] = useState(false);
  const [code, setCode] = useState<{ value: TelegramCode; name: string } | null>(null);
  const { run, busy } = useMutation();

  useEffect(() => {
    const id = setTimeout(() => {
      setDebounced(q.trim());
      setPage(1);
    }, 300);
    return () => clearTimeout(id);
  }, [q]);
  const path = useMemo(() => {
    const p = new URLSearchParams({ page: String(page), pageSize: String(PAGE_SIZE) });
    if (debounced) p.set("q", debounced);
    return `/api/parents?${p}`;
  }, [debounced, page]);
  const list = useApi<Paged<ParentListItem>>(path);
  const pages = list.data ? Math.max(1, Math.ceil(list.data.total / PAGE_SIZE)) : 1;

  const makeCode = async (p: ParentListItem) => {
    const r = await run(
      () => api<TelegramCode>(`/api/parents/${p.id}/telegram-code`, { method: "POST", body: {} }),
      s.codeTitle,
    );
    if (r.ok && r.data) {
      setCode({ value: r.data, name: p.fullName });
      void list.reload();
    }
  };

  return (
    <Card>
      <div className="flex flex-wrap items-end gap-3 border-b px-5 py-4">
        <SearchInput
          label={s.parentsSearch}
          placeholder={s.parentsSearch}
          value={q}
          onChange={(e) => setQ(e.target.value)}
          className="w-full sm:w-72"
        />
        <p className="text-xs text-muted-foreground sm:max-w-sm">{s.parentsDesc}</p>
        <Button className="ml-auto" onClick={() => setAdding(true)}>
          <Plus /> {s.addParent}
        </Button>
      </div>
      <CardContent className="px-0 pb-0">
        <LoadState
          loading={list.loading && !list.data}
          error={list.error}
          empty={list.data?.total === 0}
          emptyTitle={debounced ? s.empty : s.noParentsDb}
          onRetry={list.reload}
        >
          {list.data && (
            <>
              <ul className="divide-y" aria-busy={list.loading}>
                {list.data.items.map((p) => (
                  <li key={p.id} className="flex flex-wrap items-center gap-3 px-5 py-3">
                    <div className="min-w-0 flex-1 basis-56">
                      <p className="font-semibold">{p.fullName}</p>
                      <p className="text-xs text-muted-foreground tabular-nums">{p.phone}</p>
                    </div>
                    <div className="min-w-0 flex-1 basis-56 text-sm">
                      <span className="text-xs text-muted-foreground">{s.children}: </span>
                      {p.children.length === 0 ? (
                        <span className="text-muted-foreground">{s.noChildren}</span>
                      ) : (
                        p.children.map((c, i) => (
                          <span key={c.id}>
                            {i > 0 && ", "}
                            <Link
                              href={`/direktor/oquvchilar/${c.id}`}
                              className="font-medium hover:text-accent"
                            >
                              {c.fullName}
                            </Link>
                            {c.className && (
                              <span className="text-muted-foreground"> ({c.className})</span>
                            )}
                          </span>
                        ))
                      )}
                    </div>
                    <div className="flex items-center gap-2">
                      {p.telegramLinked ? (
                        <Badge variant="success">
                          <Send className="size-3" aria-hidden /> {s.telegramYes}
                        </Badge>
                      ) : (
                        <>
                          {p.codePending && <Badge variant="info">{s.codePending}</Badge>}
                          <Button
                            size="sm"
                            variant="outline"
                            disabled={busy}
                            onClick={() => makeCode(p)}
                            aria-label={`${s.makeCode}: ${p.fullName}`}
                          >
                            <KeyRound /> {p.codePending ? s.newCode : s.makeCode}
                          </Button>
                        </>
                      )}
                    </div>
                  </li>
                ))}
              </ul>
              <nav className="flex items-center justify-between gap-3 border-t px-5 py-3 text-sm">
                <span className="text-muted-foreground">{s.total(list.data.total)}</span>
                <div className="flex items-center gap-2">
                  <Button
                    variant="outline"
                    size="icon"
                    aria-label={s.prev}
                    disabled={page <= 1}
                    onClick={() => setPage((x) => x - 1)}
                  >
                    <ChevronLeft />
                  </Button>
                  <span className="tabular-nums">{s.page(page, pages)}</span>
                  <Button
                    variant="outline"
                    size="icon"
                    aria-label={s.next}
                    disabled={page >= pages}
                    onClick={() => setPage((x) => x + 1)}
                  >
                    <ChevronRight />
                  </Button>
                </div>
              </nav>
            </>
          )}
        </LoadState>
      </CardContent>
      <ParentForm open={adding} onOpenChange={setAdding} onSaved={list.reload} />
      <TelegramCodeModal
        code={code?.value ?? null}
        name={code?.name ?? ""}
        onClose={() => setCode(null)}
      />
    </Card>
  );
}
