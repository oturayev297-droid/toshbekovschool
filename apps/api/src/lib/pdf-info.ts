import { PDFDocument } from "pdf-lib";

export type PdfCheck =
  { ok: true; pages: number } | { ok: false; reason: "not_pdf" | "broken" | "encrypted" | "empty" };

/**
 * PDF ni faylning o'z baytlaridan tekshirish: boshida `%PDF-` sarlavhasi (spetsifikatsiya bo'yicha
 * birinchi 1024 bayt ichida), pdf-lib bilan ochiladi, sahifalar soni olinadi.
 * Parol bilan himoyalangan PDF qabul qilinmaydi.
 */
export async function checkPdf(buf: Buffer): Promise<PdfCheck> {
  if (buf.length < 8 || buf.subarray(0, 1024).indexOf("%PDF-") === -1)
    return { ok: false, reason: "not_pdf" };
  let doc: PDFDocument;
  try {
    doc = await PDFDocument.load(buf, { ignoreEncryption: true, updateMetadata: false });
  } catch {
    return { ok: false, reason: "broken" };
  }
  if (doc.isEncrypted) return { ok: false, reason: "encrypted" };
  const pages = doc.getPageCount();
  return pages > 0 ? { ok: true, pages } : { ok: false, reason: "empty" };
}
