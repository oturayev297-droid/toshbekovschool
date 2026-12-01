"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ChevronLeft, ChevronRight, X } from "lucide-react";
import {
  can,
  type Paged,
  type PaymentStatus,
  type StudentListItem,
  type StudentLookups,
} from "@toshbekov/shared";
import { LoadState } from "@/components/api/api-state";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { SearchInput, Select } from "@/components/ui/form";
import { Switch } from "@/components/ui/switch";
import { t } from "@/i18n";
import { useApi } from "@/lib/api";
import { formatSom } from "@/lib/format";
import { useRole } from "@/lib/role";
import { paymentBadge } from "@/lib/status";

const s = t.studentsApi;
const PAGE_SIZE = 10;

export function PaymentBadge({ value }: { value: PaymentStatus | null }) {
  if (!value) return <span className="text-xs text-muted-foreground">{s.noPlan}</span>;
  return <Badge variant={paymentBadge[value].variant}>{paymentBadge[value].label}</Badge>;
}

/**
 * Direktor → O'quvchilar: faqat tasdiqlangan (faol) o'quvchilar; qidiruv, filtrlar, arxiv, sahifalash.
 * Yangi o'quvchini zavuch kiritadi, direktor «Tasdiq kutilmoqda» navbatida tasdiqlaydi.
 */
/** basePath: profil manzili (direktor — "/direktor/oquvchilar", psixolog — "/psixolog/oquvchilar") */
export function StudentsList({ basePath = "/direktor/oquvchilar" }: { basePath?: string } = {}) {
  const router = useRouter();
  const role = useRole();
  // Moliya ko'rinishi API bilan bir xil: to'lov holati — moliya huquqi bor rollarga, narx — + zavuch
  const showPayment = !!role && can(role, "finance", "read");
  const showFee = showPayment || role === "zavuch";
  const lookups = useApi<StudentLookups>("/api/students/lookups");
  const [q, setQ] = useState("");
  const [debounced, setDebounced] = useState("");
  const [classId, setClassId] = useState("");
  const [subjectId, setSubjectId] = useState("");
  const [payment, setPayment] = useState("");
  const [archived, setArchived] = useState(false);
  const [page, setPage] = useState(1);

  useEffect(() => {
    const id = setTimeout(() => setDebounced(q.trim()), 300);
    return () => clearTimeout(id);
  }, [q]);
  // Filtr o'zgarsa — 1-sahifaga
  useEffect(() => setPage(1), [debounced, classId, subjectId, payment, archived]);

  const path = useMemo(() => {
    const p = new URLSearchParams({ page: String(page), pageSize: String(PAGE_SIZE) });
    if (debounced) p.set("q", debounced);
    if (classId) p.set("classId", classId);
    if (subjectId) p.set("subjectId", subjectId);
    if (payment) p.set("payment", payment);
    if (archived) p.set("archived", "true");
    return `/api/students?${p}`;
  }, [debounced, classId, subjectId, payment, archived, page]);
  const list = useApi<Paged<StudentListItem>>(path);

  const filtered = !!(debounced || classId || subjectId || payment || archived);
  const pages = list.data ? Math.max(1, Math.ceil(list.data.total / PAGE_SIZE)) : 1;
  const clear = () => {
    setQ("");
    setClassId("");
    setSubjectId("");
    setPayment("");
    setArchived(false);
  };

  return (
    <Card>
      <div className="flex flex-wrap items-end gap-3 border-b px-5 py-4">
        <SearchInput
          label={s.search}
          placeholder={s.search}
          value={q}
          onChange={(e) => setQ(e.target.value)}
          className="w-full sm:w-64"
        />
        <Select
          aria-label={s.col.class}
          value={classId}
          onChange={(e) => setClassId(e.target.value)}
          className="w-[calc(50%-0.375rem)] sm:w-40"
        >
          <option value="">{s.allClasses}</option>
          {lookups.data?.classes.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </Select>
        <Select
          aria-label={s.col.subjects}
          value={subjectId}
          onChange={(e) => setSubjectId(e.target.value)}
          className="w-[calc(50%-0.375rem)] sm:w-44"
        >
          <option value="">{s.allSubjects}</option>
          {lookups.data?.subjects.map((x) => (
            <option key={x.id} value={x.id}>
              {x.name}
            </option>
          ))}
        </Select>
        {showPayment && (
          <Select
            aria-label={s.col.payment}
            value={payment}
            onChange={(e) => setPayment(e.target.value)}
            className="w-full sm:w-52"
          >
            <option value="">{s.allPayments}</option>
            {(["tolangan", "qisman", "qarz"] as const).map((p) => (
              <option key={p} value={p}>
                {paymentBadge[p].label}
              </option>
            ))}
          </Select>
        )}
        <label className="flex h-10 items-center gap-2 text-sm">
          <Switch label={s.showArchived} checked={archived} onCheckedChange={setArchived} />
          {s.showArchived}
        </label>
        {filtered && (
          <Button variant="ghost" size="sm" onClick={clear}>
            <X /> {s.clear}
          </Button>
        )}
      </div>

      <CardContent className="px-0 pb-0">
        <LoadState
          loading={list.loading && !list.data}
          error={list.error}
          empty={list.data?.total === 0}
          emptyTitle={filtered ? s.empty : s.emptyDb}
          emptyHint={filtered ? s.emptyHint : s.emptyDbHint}
          onRetry={list.reload}
        >
          {list.data && (
            <>
              {/* Mobil: kartalar */}
              <ul className="divide-y sm:hidden" aria-busy={list.loading}>
                {list.data.items.map((st) => (
                  <li key={st.id}>
                    <Link
                      href={`${basePath}/${st.id}`}
                      className="flex items-start justify-between gap-3 px-5 py-3"
                    >
                      <div className="min-w-0">
                        <p className="font-semibold">{st.fullName}</p>
                        <p className="text-xs text-muted-foreground">
                          {st.className ?? s.noClass} ·{" "}
                          {st.subjects.map((x) => x.name).join(" + ") || "—"}
                        </p>
                      </div>
                      {showPayment && <PaymentBadge value={st.payment} />}
                    </Link>
                  </li>
                ))}
              </ul>
              {/* Planshet/desktop: jadval */}
              <div className="hidden overflow-x-auto sm:block" aria-busy={list.loading}>
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b text-left text-xs tracking-wide text-muted-foreground uppercase">
                      {[
                        s.col.name,
                        s.col.class,
                        s.col.subjects,
                        ...(showFee ? [s.col.fee] : []),
                        ...(showPayment ? [s.col.payment] : []),
                      ].map((h) => (
                        <th key={h} scope="col" className="px-5 py-3 font-semibold">
                          {h}
                        </th>
                      ))}
                      <th scope="col" className="hidden px-5 py-3 font-semibold lg:table-cell">
                        {s.col.parents}
                      </th>
                      <th scope="col" className="hidden px-5 py-3 font-semibold lg:table-cell">
                        {s.col.dorm}
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {list.data.items.map((st) => (
                      <tr
                        key={st.id}
                        onClick={() => router.push(`${basePath}/${st.id}`)}
                        className="cursor-pointer border-b last:border-0 hover:bg-muted/50"
                      >
                        <td className="px-5 py-3">
                          <Link
                            href={`${basePath}/${st.id}`}
                            onClick={(e) => e.stopPropagation()}
                            className="font-semibold hover:text-accent"
                          >
                            {st.fullName}
                          </Link>
                          {st.archived && (
                            <Badge className="ml-2" variant="default">
                              {s.archivedBadge}
                            </Badge>
                          )}
                        </td>
                        <td className="px-5 py-3 whitespace-nowrap">
                          {st.className ?? <span className="text-muted-foreground">—</span>}
                        </td>
                        <td className="px-5 py-3">
                          {st.subjects.map((x) => x.name).join(" + ") || "—"}
                        </td>
                        {showFee && (
                          <td className="px-5 py-3 whitespace-nowrap tabular-nums">
                            {st.monthlyFee !== null ? formatSom(st.monthlyFee) : "—"}
                          </td>
                        )}
                        {showPayment && (
                          <td className="px-5 py-3">
                            <PaymentBadge value={st.payment} />
                          </td>
                        )}
                        <td className="hidden px-5 py-3 lg:table-cell">
                          {s.parentsCount(st.parentsCount)}
                        </td>
                        <td className="hidden px-5 py-3 lg:table-cell">{st.dormRoom ?? "—"}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <nav
                aria-label={s.page(page, pages)}
                className="flex items-center justify-between gap-3 border-t px-5 py-3 text-sm"
              >
                <span className="text-muted-foreground">{s.total(list.data.total)}</span>
                <div className="flex items-center gap-2">
                  <Button
                    variant="outline"
                    size="icon"
                    aria-label={s.prev}
                    disabled={page <= 1 || list.loading}
                    onClick={() => setPage((p) => p - 1)}
                  >
                    <ChevronLeft />
                  </Button>
                  <span className="tabular-nums">{s.page(page, pages)}</span>
                  <Button
                    variant="outline"
                    size="icon"
                    aria-label={s.next}
                    disabled={page >= pages || list.loading}
                    onClick={() => setPage((p) => p + 1)}
                  >
                    <ChevronRight />
                  </Button>
                </div>
              </nav>
            </>
          )}
        </LoadState>
      </CardContent>
    </Card>
  );
}
