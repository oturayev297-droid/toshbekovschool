import { createHash } from "node:crypto";
import type { Prisma } from "@prisma/client";
import {
  AI_DIAGRAM_BYTES_PER_JOB,
  AI_DIAGRAMS_PER_JOB,
  type DiagramSource,
  type DiagramSpec,
  DiagramSpecSchema,
  imageToken,
} from "@toshbekov/shared";
import { checkSpec } from "../../ai/diagram/check";
import { cropPage, renderPage } from "../../ai/diagram/pdf-crop";
import { rasterizeSvg, type Raster } from "../../ai/diagram/raster";
import { DiagramError, renderSpec } from "../../ai/diagram/render";
import type { AiCall, PdfTestAi } from "../../ai/test-pdf";
import { prisma } from "../../db";

/**
 * 3-bosqich: savol chizmalari.
 * 1) ASOSIY: AI raqamli tavsif beradi → server chizadi (SVG) → qat'iy tozalash → PNG (1600 px).
 *    `svg` turi (AI yozgan SVG) ham shu tozalash/rasterlashdan o'tadi.
 * 2) ZAXIRA: chizib bo'lmasa — PDF dagi manba sahifadan chizma hududi kesiladi (AI joyini topadi);
 *    sahifadagi hech narsa olib tashlanmaydi; savol «chizma tekshirilsin» bo'lib qoladi.
 * 3) Ikkalasi ham bo'lmasa — matnli izoh va «chizma kerak» belgisi.
 * Rasm test_images ga (sha256 — takror saqlanmaydi); ish bo'yicha soni va hajmi chegaralangan.
 * Chizma bosqichidagi xato savolni ham, ishni ham yiqitmaydi.
 */

/** Bitta AI chaqiruvida nechta savol chizmasi so'raladi */
const DIAGRAM_BATCH = 4;

export type DiagramInput = {
  text: string;
  options: string[];
  explanation: string | null;
  needsDiagram: boolean;
  diagramNote: string | null;
  sourcePage: number | null;
  label: string | null;
  groupKey: string | null;
};

export type DiagramFields = {
  diagram: string | null;
  diagramSource: DiagramSource | null;
  diagramSpec: Prisma.InputJsonValue | undefined;
};

const EMPTY: DiagramFields = { diagram: null, diagramSource: null, diagramSpec: undefined };

/** Runner'ning `call` funksiyasi (qayta urinish, narx, chegaralar) */
export type CallFn = <T>(jobId: string, fn: () => Promise<AiCall<T>>) => Promise<T>;

/** Rasmni test_images ga yozish (bir xil rasm — mavjudi) va ish hisobini yangilash */
async function store(jobId: string, r: Raster, alt: string, userId: string | null) {
  const job = await prisma.aiTestJob.findUniqueOrThrow({
    where: { id: jobId },
    select: { imageCount: true, imageBytes: true },
  });
  if (
    job.imageCount >= AI_DIAGRAMS_PER_JOB ||
    job.imageBytes + r.png.length > AI_DIAGRAM_BYTES_PER_JOB
  )
    return null;
  const sha256 = createHash("sha256").update(r.png).digest("hex");
  const row =
    (await prisma.testImage.findUnique({ where: { sha256 }, select: { id: true } })) ??
    (await prisma.testImage.create({
      data: {
        mime: "image/png",
        size: r.png.length,
        width: r.width,
        height: r.height,
        sha256,
        data: r.png,
        uploadedBy: userId,
      },
      select: { id: true },
    }));
  await prisma.aiTestJob.update({
    where: { id: jobId },
    data: { imageCount: { increment: 1 }, imageBytes: { increment: r.png.length } },
  });
  return imageToken(row.id, r.width, r.height, alt || "Chizma");
}

/** Tavsif → PNG (xato yoki tozalashdan o'tmasa null) */
export function drawSpec(spec: DiagramSpec): { raster: Raster; source: DiagramSource } | null {
  try {
    if (spec.kind === "svg") {
      const raster = spec.svg ? rasterizeSvg(spec.svg) : null;
      return raster ? { raster, source: "svg" } : null;
    }
    const raster = rasterizeSvg(renderSpec(spec));
    return raster ? { raster, source: "ai" } : null;
  } catch (e) {
    if (e instanceof DiagramError) return null;
    throw e;
  }
}

/** Savol formulalaridagi nuqta nomlari: $ABC$, $AM$, $O_1O_2$ → A, B, C, M, O */
export function pointLetters(text: string) {
  const out = new Set<string>();
  for (const m of text.matchAll(/\$([^$]+)\$/g)) {
    const f = m[1]!.replace(/\\[a-zA-Z]+/g, " ");
    for (const l of f.matchAll(/[A-Z]/g)) out.add(l[0]);
  }
  return out;
}

/**
 * Kesilgan chizma shu savolnikimi: savoldagi nuqta harflarining kamida 60% i chizmada bo'lishi kerak
 * (qo'shni savolning chizmasini olib qo'yishdan himoya). Savolda harf kam bo'lsa — tekshirilmaydi.
 */
export function labelsMatch(text: string, labels: string[]) {
  const need = pointLetters(text);
  if (need.size < 2) return true;
  const seen = new Set(labels.map((l) => l.trim().charAt(0).toUpperCase()));
  let hit = 0;
  for (const l of need) if (seen.has(l)) hit++;
  return hit / need.size >= 0.6;
}

export function createDiagrammer(ai: PdfTestAi, call: CallFn, log: (m: string) => void) {
  /** PDF sahifasidan kesish (manba sahifa ma'lum bo'lsa) */
  async function crop(jobId: string, subject: string, d: DiagramInput, userId: string | null) {
    if (!d.sourcePage) return null;
    const row = await prisma.aiTestJob.findUnique({ where: { id: jobId }, select: { pdf: true } });
    if (!row?.pdf) return null;
    const pdf = Buffer.from(row.pdf);
    const page = await renderPage(pdf, d.sourcePage);
    if (!page) return null;
    const box = await call(jobId, () =>
      ai.locateFigure({
        subject,
        pagePng: page.png,
        label: d.label,
        note: d.diagramNote,
        text: d.text,
      }),
    );
    if (!box.found || !box.box_2d) return null;
    if (!labelsMatch(d.text, box.labels)) {
      log(`[ai-test] ${jobId.slice(0, 8)} kesish rad etildi: chizma harflari savolga mos emas`);
      return null;
    }
    const r = await cropPage(pdf, d.sourcePage, box.box_2d);
    if (!r) return null;
    const token = await store(jobId, r, `PDF ${d.sourcePage}-sahifa chizmasi`, userId);
    return token ? { diagram: token, diagramSource: "pdf" as const, diagramSpec: undefined } : null;
  }

  /**
   * Savollar uchun chizmalar (needsDiagram bo'lganlari). Umumiy shartli guruh (groupKey) —
   * bitta chizma hamma bandga. Natija — kirish tartibida.
   */
  async function attach(
    jobId: string,
    subject: string,
    list: DiagramInput[],
    userId: string | null,
  ): Promise<DiagramFields[]> {
    const out: DiagramFields[] = list.map(() => EMPTY);
    const want = list.map((d, i) => ({ d, i })).filter((x) => x.d.needsDiagram);
    if (!want.length) return out;

    // Guruhning mavjud chizmasi (oldingi bo'lakda chizilgan)
    const groupDone = new Map<string, DiagramFields>();
    const keys = [...new Set(want.map((x) => x.d.groupKey).filter((k): k is string => !!k))];
    if (keys.length) {
      const prev = await prisma.aiTestDraft.findMany({
        where: { jobId, groupKey: { in: keys }, diagram: { not: null }, deleted: false },
        select: { groupKey: true, diagram: true, diagramSource: true },
      });
      for (const p of prev)
        groupDone.set(p.groupKey!, {
          diagram: p.diagram,
          diagramSource: p.diagramSource as DiagramSource,
          diagramSpec: undefined,
        });
    }
    // Guruhdan faqat bittasi chiziladi
    const seenGroup = new Set<string>();
    const todo = want.filter(({ d }) => {
      if (!d.groupKey) return true;
      if (groupDone.has(d.groupKey) || seenGroup.has(d.groupKey)) return false;
      seenGroup.add(d.groupKey);
      return true;
    });

    type Todo = (typeof todo)[number];
    /** AI dan tavsif so'rash (feedback — oldingi tavsifdagi muammolar) */
    const ask = async (items: { t: Todo; feedback?: string }[]) => {
      try {
        return await call(jobId, () =>
          ai.diagrams({
            subject,
            items: items.map(({ t: { d }, feedback }) => {
              // guruhdagi boshqa bandlar ham ko'rsatiladi (umumiy chizma)
              const mates = d.groupKey
                ? list.filter((x) => x.groupKey === d.groupKey && x !== d).map((x) => x.text)
                : [];
              return {
                text: mates.length
                  ? `${d.text}\n\nGuruhdagi boshqa bandlar:\n${mates.join("\n")}`
                  : d.text,
                options: d.options,
                explanation: d.explanation,
                note: feedback
                  ? `${d.diagramNote ?? ""}\n\nOLDINGI TAVSIFING XATO: ${feedback}`
                  : d.diagramNote,
              };
            }),
          }),
        );
      } catch {
        return null;
      }
    };
    /** Javobni baholash: chizildi (rasm) yoki muammo matni */
    const evaluate = (item: { canDraw: boolean; spec?: unknown } | undefined) => {
      if (!item?.canDraw) return { problem: null as string | null };
      const spec = DiagramSpecSchema.safeParse(item.spec);
      if (!spec.success || spec.data.kind === "none")
        return { problem: "Tavsif sxemaga mos emas — yuqoridagi turlardan biri bilan yoz." };
      const issues = checkSpec(spec.data);
      if (issues.length) return { problem: issues.join(" ").slice(0, 900) };
      const drawn = drawSpec(spec.data);
      if (!drawn) return { problem: "Tavsifdan chizib bo'lmadi (nuqta yoki oraliq noto'g'ri)." };
      return { problem: null, spec: spec.data, drawn };
    };

    const done = new Map<number, DiagramFields>();
    for (let k = 0; k < todo.length; k += DIAGRAM_BATCH) {
      const chunk = todo.slice(k, k + DIAGRAM_BATCH);
      const first = await ask(chunk.map((t) => ({ t })));
      const results = chunk.map((t, j) => ({
        t,
        ...evaluate(first?.diagrams.find((x) => x.index === j)),
      }));
      // Mos kelmaganlari — muammoni aytib bir marta qayta so'raladi
      const again = results.filter((r) => !r.drawn && r.problem);
      if (again.length) {
        const second = await ask(again.map((r) => ({ t: r.t, feedback: r.problem! })));
        again.forEach((r, j) => {
          const e = evaluate(second?.diagrams.find((x) => x.index === j));
          if (e.drawn) Object.assign(r, e);
          else
            log(
              `[ai-test] ${jobId.slice(0, 8)} chizma rad etildi: ${(e.problem ?? r.problem ?? "").slice(0, 200)}`,
            );
        });
      }
      for (const r of results) {
        const { d, i } = r.t;
        let fields: DiagramFields | null = null;
        if (r.drawn && r.spec) {
          const token = await store(jobId, r.drawn.raster, r.spec.alt, userId);
          if (token)
            fields = {
              diagram: token,
              diagramSource: r.drawn.source,
              diagramSpec: r.spec as unknown as Prisma.InputJsonValue,
            };
        }
        if (!fields) {
          try {
            fields = await crop(jobId, subject, d, userId);
          } catch (e) {
            log(`[ai-test] ${jobId.slice(0, 8)} kesish xatosi: ${(e as Error)?.name ?? "?"}`);
          }
        }
        if (fields) {
          done.set(i, fields);
          if (d.groupKey) groupDone.set(d.groupKey, fields);
        }
      }
    }
    for (const { d, i } of want) {
      const f = done.get(i) ?? (d.groupKey ? groupDone.get(d.groupKey) : undefined);
      if (f) out[i] = { ...f, diagramSpec: done.get(i)?.diagramSpec };
    }
    return out;
  }

  return { attach };
}

export type Diagrammer = ReturnType<typeof createDiagrammer>;
