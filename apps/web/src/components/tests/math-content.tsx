"use client";

import "katex/dist/katex.min.css";
import { Fragment, useState, useSyncExternalStore } from "react";
import * as Dialog from "@radix-ui/react-dialog";
import DOMPurify from "dompurify";
import { X, ZoomIn } from "lucide-react";
import { API_BASE } from "@/config/api";
import { t } from "@/i18n";
import { renderTex } from "@/lib/katex-render";
import { type Block, type Inline, parseMarkup } from "@/lib/math-markup";
import { cn } from "@/lib/utils";

const x = t.mathContent;

/** Faqat brauzerda (DOMPurify DOM talab qiladi); serverda — sokin zaxira ko'rinish */
const useClient = () =>
  useSyncExternalStore(
    () => () => {},
    () => true,
    () => false,
  );

function sanitize(html: string): string | null {
  if (!DOMPurify.isSupported) return null;
  return DOMPurify.sanitize(html, { USE_PROFILES: { html: true, mathMl: true, svg: true } });
}

/** Formula: KaTeX → DOMPurify. Xato bo'lsa — manba matni (kulrang, monospace), sahifa buzilmaydi */
function Tex({ tex, display }: { tex: string; display?: boolean }) {
  const client = useClient();
  const raw = client ? renderTex(tex, !!display) : null;
  const html = raw ? sanitize(raw) : null;
  if (!html)
    return (
      <code
        className="rounded bg-muted px-1 font-mono text-[0.9em] text-muted-foreground"
        title={client ? x.formulaError : undefined}
      >
        {display ? `$$${tex}$$` : `$${tex}$`}
      </code>
    );
  return display ? (
    <span
      className="my-2 block max-w-full overflow-x-auto overflow-y-hidden py-1"
      dangerouslySetInnerHTML={{ __html: html }}
    />
  ) : (
    <span dangerouslySetInnerHTML={{ __html: html }} />
  );
}

/** Retina uchun: katta rasm (≥ 800 px) yarim o'lchamda ko'rsatiladi — 2x ekranda keskin */
const displaySize = (w: number, h: number) =>
  w >= 800 ? { w: Math.round(w / 2), h: Math.round(h / 2) } : { w, h };

export const testImageUrl = (id: string) => `${API_BASE}/api/tests/images/${id}`;

function Figure({
  id,
  alt,
  width,
  height,
  inline,
}: {
  id: string;
  alt: string;
  width: number;
  height: number;
  inline?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const size = displaySize(width, height);
  const label = alt || x.image;
  return (
    <Dialog.Root open={open} onOpenChange={setOpen}>
      <Dialog.Trigger asChild>
        <button
          type="button"
          className={cn(
            "group relative cursor-zoom-in rounded-md border bg-white p-1 align-middle focus-visible:outline-2 focus-visible:outline-primary",
            inline ? "my-1 inline-block max-w-full" : "mx-auto my-3 block w-fit max-w-full",
          )}
          aria-label={`${x.zoom}: ${label}`}
        >
          {/* O'z API'mizdan, o'lchami ma'lum (next/image optimizatsiyasi kerak emas) */}
          <img
            src={testImageUrl(id)}
            alt={label}
            width={size.w}
            height={size.h}
            loading="lazy"
            decoding="async"
            className="block h-auto max-w-full"
            style={{ aspectRatio: `${width} / ${height}` }}
          />
          <ZoomIn
            aria-hidden
            className="absolute right-1.5 bottom-1.5 size-5 rounded bg-black/50 p-0.5 text-white opacity-70 group-hover:opacity-100"
          />
        </button>
      </Dialog.Trigger>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 bg-black/80" />
        <Dialog.Content className="fixed inset-0 z-50 flex flex-col items-center justify-center gap-3 p-4 focus:outline-none">
          <Dialog.Title className="sr-only">{label}</Dialog.Title>
          <Dialog.Description className="sr-only">{x.zoomHint}</Dialog.Description>

          <img
            src={testImageUrl(id)}
            alt={label}
            width={width}
            height={height}
            className="max-h-[85vh] w-auto max-w-[95vw] rounded-md bg-white object-contain"
          />
          {alt && <p className="max-w-[95vw] text-center text-sm text-white">{alt}</p>}
          <Dialog.Close
            className="absolute top-3 right-3 rounded-full bg-white/90 p-2 text-foreground hover:bg-white"
            aria-label={t.common.close}
          >
            <X className="size-5" />
          </Dialog.Close>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

function Inlines({ items }: { items: Inline[] }) {
  return (
    <>
      {items.map((it, k) => {
        switch (it.kind) {
          case "text":
            return <Fragment key={k}>{it.text}</Fragment>;
          case "bold":
            return (
              <strong key={k}>
                <Inlines items={it.children} />
              </strong>
            );
          case "math":
            return <Tex key={k} tex={it.tex} display={it.display} />;
          case "image":
            return <Figure key={k} {...it} inline />;
        }
      })}
    </>
  );
}

function BlockView({ b }: { b: Block }) {
  switch (b.kind) {
    case "para":
      return (
        <p className="break-words">
          {b.lines.map((l, k) => (
            <Fragment key={k}>
              {k > 0 && <br />}
              <Inlines items={l} />
            </Fragment>
          ))}
        </p>
      );
    case "math":
      return <Tex tex={b.tex} display />;
    case "image":
      return <Figure {...b} />;
    case "table":
      return (
        <div
          className="my-2 max-w-full overflow-x-auto rounded-md border"
          role="region"
          aria-label={x.table}
          tabIndex={0}
        >
          <table className="w-full border-collapse text-sm">
            {b.head && (
              <thead className="bg-muted/60">
                <tr>
                  {b.head.map((c, k) => (
                    <th
                      key={k}
                      className="border-b px-3 py-2 text-left font-semibold whitespace-nowrap"
                    >
                      <Inlines items={c} />
                    </th>
                  ))}
                </tr>
              </thead>
            )}
            <tbody>
              {b.rows.map((r, k) => (
                <tr key={k} className="even:bg-muted/30">
                  {r.map((c, j) => (
                    <td key={j} className="border-t px-3 py-2 align-top">
                      <Inlines items={c} />
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      );
  }
}

/**
 * Savol, variant yoki tushuntirish matni: formulalar (KaTeX), jadval, chizma.
 * `compact` — variantlar uchun (oraliqlar kichik).
 */
export function MathContent({
  text,
  className,
  compact,
}: {
  text: string;
  className?: string;
  compact?: boolean;
}) {
  const blocks = parseMarkup(text);
  return (
    <div className={cn("math-content min-w-0", compact ? "space-y-1" : "space-y-2", className)}>
      {blocks.map((b, k) => (
        <BlockView key={k} b={b} />
      ))}
    </div>
  );
}
