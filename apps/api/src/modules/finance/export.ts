import ExcelJS from "exceljs";
import { safeCell } from "@toshbekov/shared";

/** Jadval katagi: matn (injection'dan himoyalanadi) yoki son */
export type Cell = string | number | null;

const clean = (v: Cell): string | number => (typeof v === "number" ? v : safeCell(v ?? ""));

/**
 * CSV: UTF-8 BOM (Excel o'zbekcha harflarni to'g'ri ochsin), ajratuvchi — vergul, qatorlar CRLF.
 * =, +, -, @ bilan boshlangan matnga ' qo'shiladi (formula injection).
 */
export function toCsv(header: string[], rows: Cell[][]): Buffer {
  const esc = (v: Cell) => {
    const s = String(clean(v));
    return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const body = [header, ...rows].map((r) => r.map(esc).join(",")).join("\r\n");
  return Buffer.concat([Buffer.from([0xef, 0xbb, 0xbf]), Buffer.from(`${body}\r\n`, "utf8")]);
}

/** Excel (.xlsx): matn katakchalari doim matn sifatida (formula emas), xuddi shu himoya bilan */
export async function toXlsx(sheet: string, header: string[], rows: Cell[][]): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  wb.creator = "ToshbekovSchool";
  const ws = wb.addWorksheet(sheet);
  ws.addRow(header).font = { bold: true };
  for (const r of rows) ws.addRow(r.map(clean));
  ws.columns.forEach((c, i) => {
    const longest = Math.max(header[i]?.length ?? 8, ...rows.map((r) => String(r[i] ?? "").length));
    c.width = Math.min(48, Math.max(10, longest + 2));
  });
  ws.views = [{ state: "frozen", ySplit: 1 }];
  return Buffer.from(await wb.xlsx.writeBuffer());
}
