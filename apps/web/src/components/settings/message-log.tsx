"use client";

import { useMemo, useState } from "react";
import { Inbox, RotateCw } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { type Column, DataTable } from "@/components/ui/data-table";
import { EmptyState } from "@/components/ui/empty-state";
import { Select } from "@/components/ui/form";
import { t } from "@/i18n";
import { deliveryBadge } from "@/lib/status";
import { type MessageKind, type MessageLogRow, messageLog } from "@/mock/messages";

const L = t.messageLog;
type Status = MessageLogRow["status"];

/** Sozlamalar → Telegram: umumiy xabar jurnali (kimga, qachon, holat, qayta yuborish) */
export function MessageLog() {
  const [rows, setRows] = useState(messageLog);
  const [kind, setKind] = useState<MessageKind | "all">("all");
  const [status, setStatus] = useState<Status | "all">("all");

  const shown = useMemo(
    () =>
      rows.filter(
        (r) => (kind === "all" || r.kind === kind) && (status === "all" || r.status === status),
      ),
    [rows, kind, status],
  );
  const count = (s: Status) => rows.filter((r) => r.status === s).length;

  /** Maket: navbatga qo'yiladi, keyin "yetkazildi" (7-bosqichda BullMQ) */
  const retry = (id: string) => {
    setRows((all) =>
      all.map((r) =>
        r.id === id ? { ...r, status: "navbatda", attempts: r.attempts + 1, error: undefined } : r,
      ),
    );
    setTimeout(
      () => setRows((all) => all.map((r) => (r.id === id ? { ...r, status: "yetkazildi" } : r))),
      1500,
    );
  };

  const statusCell = (r: MessageLogRow) => (
    <div className="space-y-0.5">
      <Badge variant={deliveryBadge[r.status].variant}>{deliveryBadge[r.status].label}</Badge>
      <p className="text-xs text-muted-foreground">
        {L.attempts(r.attempts)}
        {r.error ? ` · ${r.error}` : ""}
      </p>
    </div>
  );
  const actionCell = (r: MessageLogRow) =>
    r.status === "xato" ? (
      <Button size="sm" variant="outline" onClick={() => retry(r.id)}>
        <RotateCw /> {L.retry}
      </Button>
    ) : r.status === "navbatda" ? (
      <span className="text-xs text-muted-foreground">{L.retried}</span>
    ) : null;

  const columns: Column<MessageLogRow>[] = [
    {
      key: "when",
      header: L.when,
      cell: (r) => (
        <span className="whitespace-nowrap tabular-nums">
          {r.date} · {r.time}
        </span>
      ),
    },
    {
      key: "to",
      header: L.to,
      cell: (r) => (
        <div className="min-w-0">
          <p className="font-medium">{r.recipient}</p>
          {r.student && <p className="text-xs text-muted-foreground">{r.student}</p>}
        </div>
      ),
    },
    { key: "kind", header: L.kind, cell: (r) => L.kinds[r.kind] },
    { key: "status", header: L.status, cell: statusCell },
    { key: "action", header: L.action, cell: actionCell, align: "right" },
  ];

  return (
    <Card>
      <CardHeader
        title={L.title}
        description={L.desc}
        action={
          <p className="text-xs text-muted-foreground" aria-live="polite">
            {L.summary(count("yetkazildi"), count("xato"), count("navbatda"))}
          </p>
        }
      />
      <CardContent className="px-0 pb-2">
        <div className="flex flex-wrap gap-3 px-5 pb-3">
          <label className="text-xs font-medium text-muted-foreground">
            {L.filterKind}
            <Select
              className="mt-1 w-48"
              value={kind}
              onChange={(e) => setKind(e.target.value as MessageKind | "all")}
            >
              <option value="all">{L.all}</option>
              {(Object.keys(L.kinds) as MessageKind[]).map((k) => (
                <option key={k} value={k}>
                  {L.kinds[k]}
                </option>
              ))}
            </Select>
          </label>
          <label className="text-xs font-medium text-muted-foreground">
            {L.filterStatus}
            <Select
              className="mt-1 w-44"
              value={status}
              onChange={(e) => setStatus(e.target.value as Status | "all")}
            >
              <option value="all">{L.all}</option>
              {(["yetkazildi", "navbatda", "xato"] as Status[]).map((s) => (
                <option key={s} value={s}>
                  {deliveryBadge[s].label}
                </option>
              ))}
            </Select>
          </label>
        </div>
        <DataTable
          columns={columns}
          rows={shown}
          empty={<EmptyState icon={Inbox} title={L.empty} />}
          mobileCard={(r) => (
            <div className="space-y-2 px-5 py-3 text-sm">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="font-medium">{r.recipient}</p>
                  <p className="text-xs text-muted-foreground">
                    {L.kinds[r.kind]} · {r.date} {r.time}
                    {r.student ? ` · ${r.student}` : ""}
                  </p>
                </div>
              </div>
              <div className="flex items-end justify-between gap-3">
                {statusCell(r)}
                {actionCell(r)}
              </div>
            </div>
          )}
        />
        <p className="px-5 pt-2 text-xs text-muted-foreground">{L.note}</p>
      </CardContent>
    </Card>
  );
}
