"use client";

import { useState } from "react";
import { Download, FileSpreadsheet } from "lucide-react";
import type { FinanceExportFormat, FinanceExportKind } from "@toshbekov/shared";
import { Button } from "@/components/ui/button";
import { Input, Label } from "@/components/ui/form";
import { Modal } from "@/components/ui/modal";
import { useToast } from "@/components/ui/toast";
import { t } from "@/i18n";
import { apiBlob } from "@/lib/api";

const e = t.financeExport;

/** Moliya eksporti: oy tanlanadi → tushum / qarzdorlar, Excel yoki CSV (faqat direktor, buxgalter) */
export function ExportButton({ defaultMonth }: { defaultMonth: string }) {
  const [open, setOpen] = useState(false);
  const [month, setMonth] = useState(defaultMonth);
  const [busy, setBusy] = useState<string | null>(null);
  const { push } = useToast();

  const download = async (kind: FinanceExportKind, format: FinanceExportFormat) => {
    const key = `${kind}.${format}`;
    setBusy(key);
    try {
      const blob = await apiBlob(
        `/api/finance/export?month=${encodeURIComponent(month)}&kind=${kind}&format=${format}`,
      );
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `${kind}-${month}.${format}`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 10_000);
      push({ kind: "success", title: e.done });
    } catch (err) {
      push({ kind: "error", title: err instanceof Error ? err.message : t.api.unknown });
    } finally {
      setBusy(null);
    }
  };

  return (
    <>
      <Button variant="outline" onClick={() => setOpen(true)}>
        <FileSpreadsheet /> {e.title}
      </Button>
      <Modal open={open} onOpenChange={setOpen} title={e.title} description={e.hint}>
        <div className="space-y-4 px-5 py-4">
          <div className="space-y-1.5">
            <Label htmlFor="export-month">{e.month}</Label>
            <Input
              id="export-month"
              type="month"
              value={month}
              max={defaultMonth}
              onChange={(ev) => setMonth(ev.target.value || defaultMonth)}
            />
          </div>
          {(["tushum", "qarzdorlar"] as const).map((kind) => (
            <div key={kind} className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-semibold">{kind === "tushum" ? e.revenue : e.debtors}</span>
              <div className="flex gap-2">
                {(["xlsx", "csv"] as const).map((format) => (
                  <Button
                    key={format}
                    size="sm"
                    variant={format === "xlsx" ? "default" : "outline"}
                    disabled={!!busy || !/^\d{4}-\d{2}$/.test(month)}
                    onClick={() => download(kind, format)}
                  >
                    <Download /> {format === "xlsx" ? "Excel" : "CSV"}
                  </Button>
                ))}
              </div>
            </div>
          ))}
        </div>
      </Modal>
    </>
  );
}
