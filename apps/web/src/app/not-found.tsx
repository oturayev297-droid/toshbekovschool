import Link from "next/link";
import { FileQuestion } from "lucide-react";
import { Logo } from "@/components/brand/logo";
import { Button } from "@/components/ui/button";
import { t } from "@/i18n";

export const metadata = { title: t.errorPages.notFoundTitle };

/** 404 — topilmagan sahifa */
export default function NotFound() {
  return (
    <main className="grid min-h-screen place-items-center bg-background px-4">
      <div className="w-full max-w-md text-center">
        <Logo size={40} className="justify-center" />
        <span className="mx-auto mt-8 grid size-14 place-items-center rounded-full bg-surface-soft text-primary">
          <FileQuestion className="size-6" aria-hidden />
        </span>
        <p className="mt-4 text-sm font-semibold text-muted-foreground">404</p>
        <h1 className="mt-1 text-2xl font-bold text-primary">{t.errorPages.notFoundTitle}</h1>
        <p className="mt-2 text-sm text-muted-foreground">{t.errorPages.notFoundText}</p>
        <Button asChild className="mt-6">
          <Link href="/">{t.errorPages.home}</Link>
        </Button>
      </div>
    </main>
  );
}
