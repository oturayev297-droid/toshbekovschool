"use client";

import { useState } from "react";
import { Unlink } from "lucide-react";
import { useMutation } from "@/components/api/api-state";
import { Button } from "@/components/ui/button";
import { Modal } from "@/components/ui/modal";
import { t } from "@/i18n";
import { api } from "@/lib/api";

const tg = t.telegramLink;

/**
 * Telegramni uzish (tasdiqlash oynasi bilan). Uzilgach shu chatga navbatdagi xabarlar bekor
 * qilinadi; qayta ulanish — yangi kod (havola) bilan.
 */
export function TelegramUnlinkButton({
  endpoint,
  name,
  onDone,
}: {
  /** POST manzili: o'zi uchun /api/auth/telegram/unlink, ota-ona uchun /api/parents/:id/telegram-unlink */
  endpoint: string;
  /** Kim uziladi (tasdiqlash oynasida) */
  name: string;
  onDone: () => void;
}) {
  const [open, setOpen] = useState(false);
  const { act, busy } = useMutation();
  return (
    <>
      <Button
        size="sm"
        variant="ghost"
        className="text-destructive"
        aria-label={`${tg.unlink}: ${name}`}
        onClick={() => setOpen(true)}
      >
        <Unlink /> {tg.unlink}
      </Button>
      <Modal
        open={open}
        onOpenChange={setOpen}
        title={tg.unlinkTitle(name)}
        description={tg.unlinkText}
      >
        <div className="flex justify-end gap-2">
          <Button variant="outline" onClick={() => setOpen(false)} disabled={busy}>
            {tg.cancel}
          </Button>
          <Button
            variant="destructive"
            disabled={busy}
            onClick={async () => {
              const ok = await act(() => api(endpoint, { method: "POST", body: {} }), tg.unlinked);
              setOpen(false);
              if (ok) onDone();
            }}
          >
            <Unlink /> {tg.unlinkConfirm}
          </Button>
        </div>
      </Modal>
    </>
  );
}
