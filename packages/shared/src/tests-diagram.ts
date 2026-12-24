import { z } from "zod";

/**
 * PDF → AI test (3-bosqich): savol chizmasi.
 * AI chizmani RAQAMLI TAVSIF (spec) sifatida beradi — funksiya formulasi, nuqta koordinatalari,
 * yasash (o'rta nuqta, perpendikulyar asosi, ichki chizilgan aylana...), 3D shakl. Server shu
 * tavsifdan nuqtalarni O'ZI hisoblab SVG yasaydi, uni qat'iy tozalaydi va PNG ga aylantiradi
 * (test_images). SVG saqlanmaydi va ko'rsatilmaydi.
 * Tavsif bilan chizib bo'lmaydigan holat uchun `svg` (AI yozgan SVG, server tozalaydi) — zaxira.
 */

/** Bitta ishdagi AI chizmalari soni va umumiy hajmi chegarasi (Postgres'da saqlanadi) */
export const AI_DIAGRAMS_PER_JOB = 40;
export const AI_DIAGRAM_BYTES_PER_JOB = 20 * 1024 * 1024;

/** Chizma qayerdan: ai — tavsifdan server chizdi; svg — AI yozgan SVG; pdf — PDF sahifasidan kesildi; upload — ustoz yukladi */
export const DIAGRAM_SOURCES = ["ai", "svg", "pdf", "upload"] as const;
export type DiagramSource = (typeof DIAGRAM_SOURCES)[number];

const num = z.coerce.number().finite();
const optNum = num.optional().catch(undefined);
/** Nuqta nomi: A, B, O1, A1, S, T, M ... */
const name = z.coerce
  .string()
  .trim()
  .min(1)
  .max(8)
  .regex(/^[A-Za-z][A-Za-z0-9'′]{0,7}$/);
/** Yorliq (o'lcham, formula): qisqa matn */
const label = z.coerce
  .string()
  .trim()
  .max(40)
  .optional()
  .catch(undefined)
  .transform((s) => s || undefined);
const bool = z.preprocess(
  (v) => (v === "true" ? true : v === "false" ? false : v),
  z.boolean().optional().catch(undefined),
);
/** Ro'yxat: yaroqsiz elementlar tashlanadi (butun chizma yiqilmaydi) */
const list = <T extends z.ZodTypeAny>(item: T, max: number) =>
  z
    .array(z.unknown())
    .max(200)
    .optional()
    .catch(undefined)
    .transform((arr) =>
      (arr ?? [])
        .flatMap((x) => {
          const r = item.safeParse(x);
          return r.success ? [r.data as z.infer<T>] : [];
        })
        .slice(0, max),
    );

// ---------- Grafik (koordinatalar tekisligi) ----------

export const DiagramGraphSchema = z.object({
  xMin: num,
  xMax: num,
  yMin: num,
  yMax: num,
  /** y = f(x): "x^2-2x-3", "abs(x^2-1)", "|x^2-1|", "sqrt(x)", "2^x", "sin(x)" */
  curves: list(
    z.object({
      expr: z.string().trim().min(1).max(120),
      from: optNum,
      to: optNum,
      label,
      dashed: bool,
    }),
    4,
  ),
  /** Belgilangan nuqtalar; `curve` berilsa y = f(x) server tomonida hisoblanadi */
  points: list(
    z.object({
      x: num,
      y: optNum,
      curve: z.coerce.number().int().min(0).max(3).optional().catch(undefined),
      label,
      /** O'qlarga punktir proyeksiya */
      guides: bool,
    }),
    12,
  ),
  /** Shtrix soha: egri chiziq (indeks) va x o'qi (yoki ikkinchi egri) orasida, [from; to] da */
  shade: z
    .object({
      curve: z.coerce.number().int().min(0).max(3),
      curve2: z.coerce.number().int().min(0).max(3).optional().catch(undefined),
      from: num,
      to: num,
    })
    .optional()
    .catch(undefined),
  /** Vertikal (x = a) yoki gorizontal (y = b) chiziqlar */
  lines: list(
    z
      .object({ x: optNum, y: optNum, dashed: bool, label })
      .refine((l) => (l.x === undefined) !== (l.y === undefined)),
    6,
  ),
});
export type DiagramGraph = z.infer<typeof DiagramGraphSchema>;

// ---------- Planimetriya ----------

export const PLANE_CONSTRUCTIONS = [
  /** refs: [A, B] — AB o'rtasi */
  "midpoint",
  /** refs: [P, A, B] — P dan AB to'g'ri chiziqqa tushirilgan perpendikulyar asosi */
  "foot",
  /** refs: [A, B, C] — medianalar kesishishi */
  "centroid",
  /** refs: [A, B, C] — ichki chizilgan aylana markazi */
  "incenter",
  /** refs: [A, B, C] — tashqi chizilgan aylana markazi */
  "circumcenter",
  /** refs: [A, B], t — A + t·(B − A) */
  "along",
  /** refs: [A, B, C, D] — AB va CD to'g'ri chiziqlari kesishishi */
  "intersection",
  /** refs: [A, B, C] — ichki chizilgan aylananing AB tomonga urinish nuqtasi */
  "touch",
] as const;

/**
 * Planimetriya koordinatasi: son yoki sonli ifoda ("(-7+sqrt(97))/2", "4*sqrt(3)") — server hisoblaydi.
 * Bu AI ga ildiz va kasrlarni o'zi taxminlamasdan aniq yozish imkonini beradi.
 */
const coord = z
  .union([z.number().finite(), z.string().trim().min(1).max(120)])
  .optional()
  .catch(undefined);

const PlanePointSchema = z
  .object({
    name,
    x: coord,
    y: coord,
    of: z.enum(PLANE_CONSTRUCTIONS).optional().catch(undefined),
    refs: z.array(name).max(4).optional().catch(undefined),
    t: optNum,
    /** Nomi yozilmasin (yordamchi nuqta) */
    hideLabel: bool,
  })
  .refine((p) => (p.x !== undefined && p.y !== undefined) || (p.of && p.refs?.length));

export const DiagramPlaneSchema = z.object({
  /** Muntazam ko'pburchak uchlari: markaz, radius, birinchi uch burchagi (gradus) */
  regular: z
    .object({
      names: z.array(name).min(3).max(12),
      cx: num.default(0),
      cy: num.default(0),
      r: num.refine((v) => v > 0),
      startDeg: num.default(90),
    })
    .optional()
    .catch(undefined),
  /**
   * Uchburchak uchta tomoni bo'yicha (server joylashtiradi: A(0;0), B(AB;0), C — yuqorida).
   * Tomonlar — son yoki ifoda.
   */
  triangle: z
    .object({
      names: z.array(name).length(3),
      ab: z.union([z.number(), z.string().max(120)]),
      bc: z.union([z.number(), z.string().max(120)]),
      ca: z.union([z.number(), z.string().max(120)]),
    })
    .optional()
    .catch(undefined),
  points: list(PlanePointSchema, 30),
  segments: list(z.object({ from: name, to: name, dashed: bool, label }), 40),
  /** Yopiq ko'pburchak (uchburchak, trapetsiya ...) */
  polygons: list(z.object({ points: z.array(name).min(3).max(12), shade: bool }), 6),
  circles: list(
    z.object({
      center: name.optional().catch(undefined),
      r: optNum,
      through: name.optional().catch(undefined),
      /** Uchburchakka ichki / tashqi chizilgan aylana */
      incircle: z.array(name).length(3).optional().catch(undefined),
      circumcircle: z.array(name).length(3).optional().catch(undefined),
      dashed: bool,
    }),
    6,
  ),
  angles: list(z.object({ at: name, from: name, to: name, right: bool, label }), 10),
});
export type DiagramPlane = z.infer<typeof DiagramPlaneSchema>;

// ---------- Stereometriya ----------

export const SOLID_TYPES = ["prism", "pyramid", "cylinder", "cone"] as const;

export const DiagramSolidSchema = z.object({
  type: z.enum(SOLID_TYPES),
  /** Prizma/piramida asosi: gorizontal tekislikda (x — o'ngga, z — orqaga), qavariq, tartib bilan */
  base: list(z.object({ name, x: num, z: num }), 12),
  /** Prizma: yuqori asos uchlari nomlari (asos bilan bir xil tartibda) */
  top: z.array(name).max(12).optional().catch(undefined),
  /** Piramida uchi (x, z — asos tekisligidagi proyeksiyasi; berilmasa asos markazi) */
  apex: z.object({ name, x: optNum, z: optNum }).optional().catch(undefined),
  height: num.refine((v) => v > 0),
  /** Silindr/konus asosi radiusi */
  radius: optNum,
  /** Qo'shimcha nuqtalar: koordinata (x, y, z) yoki yasash */
  points: list(
    z
      .object({
        name,
        x: optNum,
        y: optNum,
        z: optNum,
        of: z.enum(["midpoint", "center", "along"]).optional().catch(undefined),
        refs: z.array(name).max(12).optional().catch(undefined),
        t: optNum,
      })
      .refine(
        (p) =>
          (p.x !== undefined && p.y !== undefined && p.z !== undefined) || (p.of && p.refs?.length),
      ),
    16,
  ),
  /** Qo'shimcha kesmalar (diagonal, balandlik, apofema) — ko'rinmasligi server tomonidan aniqlanadi */
  segments: list(z.object({ from: name, to: name, label, dashed: bool }), 20),
  /** Qirra uzunliklari yorlig'i */
  edgeLabels: list(z.object({ from: name, to: name, label: z.string().trim().min(1).max(20) }), 12),
});
export type DiagramSolid = z.infer<typeof DiagramSolidSchema>;

export const DIAGRAM_KINDS = ["graph", "plane", "solid", "svg", "none"] as const;

export const DiagramSpecSchema = z.object({
  kind: z.enum(DIAGRAM_KINDS).catch("none"),
  graph: DiagramGraphSchema.optional().catch(undefined),
  plane: DiagramPlaneSchema.optional().catch(undefined),
  solid: DiagramSolidSchema.optional().catch(undefined),
  /** Zaxira: AI yozgan SVG (server qat'iy tozalaydi) */
  svg: z.string().max(60_000).optional().catch(undefined),
  /** Chizma tavsifi (alt matn) */
  alt: z
    .string()
    .trim()
    .default("")
    .catch("")
    .transform((s) => s.slice(0, 200)),
});
export type DiagramSpec = z.infer<typeof DiagramSpecSchema>;

/** AI javobi: har savol uchun chizma tavsifi */
export const AiDiagramsOutputSchema = z.object({
  diagrams: z.array(
    z.object({
      index: z.coerce.number().int().min(0),
      /** AI chizmani ishonchli chiza oladimi (yo'q bo'lsa — PDF dan kesish yoki matnli tavsif) */
      canDraw: z.preprocess(
        (v) => (v === "true" ? true : v === "false" ? false : v),
        z.boolean().catch(false),
      ),
      spec: z.unknown().optional(),
    }),
  ),
});
export type AiDiagramsOutput = z.infer<typeof AiDiagramsOutputSchema>;

/** AI javobi: PDF sahifasi rasmidagi chizma chegarasi (box_2d: [ymin, xmin, ymax, xmax], 0–1000) */
export const AiFigureBoxSchema = z.object({
  found: z.preprocess(
    (v) => (v === "true" ? true : v === "false" ? false : v),
    z.boolean().catch(false),
  ),
  box_2d: z.array(z.coerce.number()).length(4).optional().catch(undefined),
  /** Chizmada ko'rinib turgan harf-yorliqlar (A, B, O1, x ...) — savol bilan solishtirish uchun */
  labels: z.array(z.coerce.string().max(10)).max(40).catch([]).default([]),
});
export type AiFigureBox = z.infer<typeof AiFigureBoxSchema>;
