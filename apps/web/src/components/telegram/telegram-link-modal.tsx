"use client";

import { useEffect, useState } from "react";
import { Copy, ExternalLink } from "lucide-react";
import QRCode from "qrcode";
import type { TelegramCode } from "@toshbekov/shared";
import { Button } from "@/components/ui/button";
import { Modal } from "@/components/ui/modal";
import { useToast } from "@/components/ui/toast";
import { t } from "@/i18n";

const tg = t.telegramLink;

/** Toshkent vaqtida "28.11 · 21:40" */
export function formatUntil(iso: string) {
  const d = new Date(Date.parse(iso) + 5 * 3600 * 1000);
  const p = (n: number) => String(n).padStart(2, "0");
  return `${p(d.getUTCDate())}.${p(d.getUTCMonth() + 1)} · ${p(d.getUTCHours())}:${p(d.getUTCMinutes())}`;
}

/**
 * Deep link yangi oynada: oyna bosish paytida (sinxron) ochiladi — brauzer bloklamasin,
 * havola API javobidan keyin beriladi. Havola bo'lmasa yoki xato bo'lsa — oyna yopiladi.
 */
export function openTelegramWindow() {
  const w = typeof window !== "undefined" ? window.open("", "_blank") : null;
  return {
    go(link: string | null) {
      if (!w) return;
      if (link) w.location.href = link;
      else w.close();
    },
  };
}

/**
 * Telegram ulanish: havola (deep link) + QR (kompyuterdan telefon bilan) + «Nusxalash».
 * Zaxira: kodni (8 belgi yoki uzun token) botga qo'lda yuborish. Kod faqat shu oynada ko'rsatiladi.
 */
export function TelegramCodeModal({
  code,
  name,
  hint,
  onClose,
}: {
  code: TelegramCode | null;
  name: string;
  /** Oyna tavsifi (kim uchun, qancha amal qiladi) */
  hint?: string;
  onClose: () => void;
}) {
  const { push } = useToast();
  const [qr, setQr] = useState<string | null>(null);
  const link = code?.link ?? null;

  useEffect(() => {
    setQr(null);
    if (!link) return;
    let alive = true;
    QRCode.toDataURL(link, { margin: 1, width: 220, errorCorrectionLevel: "M" })
      .then((url) => alive && setQr(url))
      .catch(() => alive && setQr(null));
    return () => {
      alive = false;
    };
  }, [link]);

  const copy = async (text: string) => {
    await navigator.clipboard?.writeText(text).catch(() => undefined);
    push({ kind: "success", title: tg.copied });
  };

  return (
    <Modal
      open={!!code}
      onOpenChange={(o) => !o && onClose()}
      title={`${tg.title} — ${name}`}
      description={code ? (hint ?? tg.until(formatUntil(code.expiresAt))) : undefined}
    >
      {code && (
        <div className="space-y-4">
          {link && (
            <div className="flex flex-col items-center gap-3 text-center">
              {qr ? (
                // QR — kompyuterda: telefon kamerasi bilan skanerlang
                <img
                  src={qr}
                  alt={tg.qrAlt}
                  width={220}
                  height={220}
                  className="rounded-md border bg-card p-1"
                />
              ) : (
                <div className="size-[220px] animate-pulse rounded-md bg-secondary" aria-hidden />
              )}
              <p className="text-xs text-muted-foreground">{tg.qrHint}</p>
              <p className="w-full rounded-md bg-surface-soft/60 px-3 py-2 font-mono text-sm break-all text-primary">
                {link}
              </p>
              <div className="flex flex-wrap justify-center gap-2">
                <Button asChild>
                  <a href={link} target="_blank" rel="noopener noreferrer">
                    <ExternalLink /> {tg.open}
                  </a>
                </Button>
                <Button variant="outline" onClick={() => copy(link)}>
                  <Copy /> {tg.copyLink}
                </Button>
              </div>
            </div>
          )}
          <div className="rounded-md border border-dashed p-3 text-center">
            <p className="text-xs text-muted-foreground">
              {link ? tg.manualFallback : tg.manualOnly}
            </p>
            <p
              className={
                // Uzun token (o'z hisobini ulash) — kichik shrift, qatorga sig'adi
                code.code.length > 8
                  ? "mt-1 font-mono text-xs font-semibold break-all text-primary"
                  : "mt-1 font-mono text-2xl font-bold tracking-[0.3em] text-primary"
              }
              aria-label={tg.codeLabel}
            >
              {code.code}
            </p>
            <Button variant="ghost" size="sm" onClick={() => copy(code.code)}>
              <Copy /> {tg.copyCode}
            </Button>
          </div>
        </div>
      )}
    </Modal>
  );
}
