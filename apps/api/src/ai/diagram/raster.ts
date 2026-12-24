import { createRequire } from "node:module";
import { Resvg } from "@resvg/resvg-js";
import { TEST_IMAGE_MAX_BYTES } from "@toshbekov/shared";
import { sanitizeSvg, svgSize } from "./sanitize";

/**
 * Tozalangan SVG → PNG (server tomonida, resvg). Shriftlar — `dejavu-fonts-ttf` paketidan
 * (tizim shriftlariga tayanmaydi: Railway konteynerida ham harflar bir xil chiqadi).
 * Kenglik 1600 px; 2 MB ga sig'masa kichraytiriladi.
 */

export const RASTER_WIDTH = 1600;
const MAX_HEIGHT = 2200;

let fontFiles: string[] | null = null;
function fonts() {
  if (fontFiles) return fontFiles;
  const req = createRequire(import.meta.url);
  fontFiles = [
    "DejaVuSerif.ttf",
    "DejaVuSerif-Italic.ttf",
    "DejaVuSans.ttf",
    "DejaVuSans-Oblique.ttf",
  ].map((f) => req.resolve(`dejavu-fonts-ttf/ttf/${f}`));
  return fontFiles;
}

export type Raster = { png: Buffer; width: number; height: number };

/** SVG (ishonchsiz bo'lishi mumkin) → tozalash → PNG. Tozalashdan o'tmasa yoki bo'sh bo'lsa — null */
export function rasterizeSvg(svg: string): Raster | null {
  const clean = sanitizeSvg(svg);
  if (!clean) return null;
  const size = svgSize(clean)!;
  for (const target of [RASTER_WIDTH, 1200, 900]) {
    const scale = Math.min(target / size.w, MAX_HEIGHT / size.h);
    const r = new Resvg(clean, {
      fitTo: { mode: "zoom", value: scale },
      background: "#ffffff",
      font: {
        loadSystemFonts: false,
        fontFiles: fonts(),
        defaultFontFamily: "DejaVu Serif",
        serifFamily: "DejaVu Serif",
        sansSerifFamily: "DejaVu Sans",
      },
      shapeRendering: 2,
      textRendering: 2,
    });
    const img = r.render();
    const png = img.asPng();
    if (png.length <= TEST_IMAGE_MAX_BYTES) return { png, width: img.width, height: img.height };
  }
  return null;
}
