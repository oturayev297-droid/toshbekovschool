import { TEST_IMAGE_MAX_BYTES } from "@toshbekov/shared";
import type { Raster } from "./raster";

/**
 * Zaxira yo'l: PDF sahifasini rasmga aylantirish va chizma hududini kesib olish (mupdf, WASM —
 * tizim kutubxonasiz, Railway konteynerida ham ishlaydi). Sahifadagi hech narsa o'zgartirilmaydi
 * va olib tashlanmaydi (muallif belgisi/suv belgisi qoladi) — faqat to'rtburchak kesiladi.
 */

type Mupdf = typeof import("mupdf");
let lib: Promise<Mupdf> | null = null;
/** mupdf og'ir (WASM) — faqat kerak bo'lganda yuklanadi */
const mupdf = () => (lib ??= import("mupdf"));

/** Sahifa → PNG (AI ga chizma joyini topish uchun; ~1100 px bo'yi) */
export async function renderPage(
  pdf: Buffer,
  page: number,
  targetHeight = 1100,
): Promise<Raster | null> {
  const m = await mupdf();
  const doc = m.Document.openDocument(pdf, "application/pdf");
  try {
    if (page < 1 || page > doc.countPages()) return null;
    const pg = doc.loadPage(page - 1);
    const [, y0, , y1] = pg.getBounds();
    const scale = Math.min(3, targetHeight / Math.max(1, y1 - y0));
    const pix = pg.toPixmap(m.Matrix.scale(scale, scale), m.ColorSpace.DeviceRGB, false, true);
    const png = Buffer.from(pix.asPNG());
    const out = { png, width: pix.getWidth(), height: pix.getHeight() };
    pix.destroy();
    pg.destroy();
    return out;
  } finally {
    doc.destroy();
  }
}

/**
 * Sahifadan hudud kesish. box — [ymin, xmin, ymax, xmax] 0–1000 (Gemini box_2d formati).
 * Ishonchsiz hudud (juda kichik, deyarli butun sahifa, noto'g'ri tartib) — null.
 * Kesilgan qism kengligi ~1600 px gacha yuqori aniqlikda (ko'pi bilan 4x) chiziladi.
 */
export async function cropPage(pdf: Buffer, page: number, box: number[]): Promise<Raster | null> {
  const [ymin, xmin, ymax, xmax] = box.map((v) => Math.max(0, Math.min(1000, v))) as [
    number,
    number,
    number,
    number,
  ];
  const bw = xmax - xmin;
  const bh = ymax - ymin;
  if (!(bw > 40 && bh > 30)) return null;
  if (bw * bh > 0.7 * 1000 * 1000) return null;
  const m = await mupdf();
  const doc = m.Document.openDocument(pdf, "application/pdf");
  try {
    if (page < 1 || page > doc.countPages()) return null;
    const pg = doc.loadPage(page - 1);
    const [px0, py0, px1, py1] = pg.getBounds();
    const pw = px1 - px0;
    const ph = py1 - py0;
    // 3% chet qo'shiladi (chizma chetidagi harflar kesilmasin)
    const padX = pw * 0.03;
    const padY = ph * 0.02;
    const cx0 = Math.max(px0, px0 + (xmin / 1000) * pw - padX);
    const cy0 = Math.max(py0, py0 + (ymin / 1000) * ph - padY);
    const cx1 = Math.min(px1, px0 + (xmax / 1000) * pw + padX);
    const cy1 = Math.min(py1, py0 + (ymax / 1000) * ph + padY);
    for (const target of [1600, 1200, 900]) {
      // faqat kesiladigan hudud chiziladi (butun sahifa 4x emas — xotira tejaladi)
      const scale = Math.max(1, Math.min(4, target / (cx1 - cx0)));
      const rect: [number, number, number, number] = [
        Math.floor((cx0 - px0) * scale),
        Math.floor((cy0 - py0) * scale),
        Math.ceil((cx1 - px0) * scale),
        Math.ceil((cy1 - py0) * scale),
      ];
      const pix = new m.Pixmap(m.ColorSpace.DeviceRGB, rect, false);
      pix.clear(255);
      const dev = new m.DrawDevice(m.Matrix.identity, pix);
      pg.run(dev, m.Matrix.concat(m.Matrix.translate(-px0, -py0), m.Matrix.scale(scale, scale)));
      dev.close();
      const png = Buffer.from(pix.asPNG());
      const out = { png, width: pix.getWidth(), height: pix.getHeight() };
      pix.destroy();
      if (png.length <= TEST_IMAGE_MAX_BYTES) {
        pg.destroy();
        return out;
      }
    }
    pg.destroy();
    return null;
  } finally {
    doc.destroy();
  }
}

/** PDF sahifalar soni (mupdf orqali) */
export async function pdfPageCount(pdf: Buffer): Promise<number> {
  const m = await mupdf();
  const doc = m.Document.openDocument(pdf, "application/pdf");
  try {
    return doc.countPages();
  } finally {
    doc.destroy();
  }
}
