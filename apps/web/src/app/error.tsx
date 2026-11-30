"use client";

import Link from "next/link";
import { AlertTriangle } from "lucide-react";
import { Logo } from "@/components/brand/logo";
import { Button } from "@/components/ui/button";
import { t } from "@/i18n";

/** 500 — sahifada kutilmagan xatolik (tafsilot foydalanuvchiga ko'rsatilmaydi) */
export default function ErrorPage({
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <main className="grid min-h-screen place-items-center bg-background px-4">
      <div className="w-full max-w-md text-center">
        <Logo size={40} className="justify-center" />
        <span className="mx-auto mt-8 grid size-14 place-items-center rounded-full bg-destructive-soft text-destructive">
          <AlertTriangle className="size-6" aria-hidden />
        </span>
        <p className="mt-4 text-sm font-semibold text-muted-foreground">500</p>
        <h1 className="mt-1 text-2xl font-bold text-primary">{t.errorPages.errorTitle}</h1>
        <p className="mt-2 text-sm text-muted-foreground">{t.errorPages.errorText}</p>
        <div className="mt-6 flex justify-center gap-2">
          <Button onClick={reset}>{t.errorPages.retry}</Button>
          <Button asChild variant="outline">
            <Link href="/">{t.errorPages.home}</Link>
          </Button>
        </div>
      </div>
    </main>
  );
}
