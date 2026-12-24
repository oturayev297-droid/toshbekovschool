"use client";

import { useRef } from "react";
import { ImagePlus } from "lucide-react";
import type { TestImageInfo } from "@toshbekov/shared";
import { useMutation } from "@/components/api/api-state";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/form";
import { t } from "@/i18n";
import { api } from "@/lib/api";
import { hasMarkup } from "@/lib/math-markup";
import { MathContent } from "./math-content";

const x = t.testsLive;

/** Matn maydoni + chizma yuklash + oldindan ko'rish (formula, jadval, rasm) */
export function MarkupField({
  id,
  label,
  value,
  onChange,
  rows = 3,
  required,
  single,
}: {
  id: string;
  label: string;
  value: string;
  onChange: (v: string) => void;
  rows?: number;
  required?: boolean;
  /** Variant: bir qatorli ko'rinish, rasm tugmasisiz */
  single?: boolean;
}) {
  const ref = useRef<HTMLTextAreaElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const m = useMutation();
  const showPreview = !single || hasMarkup(value);

  const upload = async (file: File) => {
    const data = await new Promise<string>((res, rej) => {
      const r = new FileReader();
      r.onload = () => res(String(r.result));
      r.onerror = () => rej(r.error);
      r.readAsDataURL(file);
    });
    const out = await m.run(
      () =>
        api<TestImageInfo>("/api/tests/images", {
          method: "POST",
          body: { mime: file.type, data },
        }),
      x.form.imageAdded,
    );
    if (!out.ok || !out.data) return;
    const el = ref.current;
    const at = el ? el.selectionEnd : value.length;
    const before = value.slice(0, at);
    const sep = before && !before.endsWith("\n") ? "\n" : "";
    onChange(`${before}${sep}${out.data.token}\n${value.slice(at)}`);
  };

  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between gap-2">
        <Label htmlFor={id} className={single ? "sr-only" : "text-xs text-muted-foreground"}>
          {label}
        </Label>
        {!single && (
          <>
            <Button
              type="button"
              size="sm"
              variant="ghost"
              disabled={m.busy}
              onClick={() => fileRef.current?.click()}
            >
              <ImagePlus /> {m.busy ? x.form.imageUploading : x.form.addImage}
            </Button>
            <input
              ref={fileRef}
              type="file"
              accept="image/png,image/jpeg,image/webp"
              className="hidden"
              aria-label={x.form.addImage}
              onChange={(e) => {
                const file = e.target.files?.[0];
                e.target.value = "";
                if (file) void upload(file);
              }}
            />
          </>
        )}
      </div>
      <textarea
        ref={ref}
        id={id}
        rows={single ? 1 : rows}
        placeholder={label}
        className="w-full rounded-md border bg-background px-3 py-2 font-mono text-sm leading-relaxed"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        required={required}
      />
      {m.fieldErrors.image && <p className="text-xs text-destructive">{m.fieldErrors.image}</p>}
      {showPreview && (
        <div className="rounded-md border border-dashed bg-muted/30 px-3 py-2 text-sm">
          <p className="mb-1 text-[11px] font-medium tracking-wide text-muted-foreground uppercase">
            {x.form.preview}
          </p>
          {value.trim() ? (
            <MathContent text={value} />
          ) : (
            <p className="text-xs text-muted-foreground">{x.form.previewEmpty}</p>
          )}
        </div>
      )}
    </div>
  );
}
