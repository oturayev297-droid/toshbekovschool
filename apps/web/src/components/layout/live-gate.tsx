"use client";

import { type ReactNode, useEffect } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { Hourglass } from "lucide-react";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { type CabinetRole, ROLE_HOME } from "@/config/nav";
import { isLive } from "@/config/features";
import { t } from "@/i18n";

/**
 * Productionda maket (mock) bo'limlar ko'rsatilmaydi: kabinet ildizi maket bo'lsa — birinchi
 * haqiqiy bo'limga yo'naltiriladi, boshqa maket manzil — "tayyorlanmoqda". Dev'da — o'zgarishsiz.
 */
export function LiveGate({ role, children }: { role: CabinetRole; children: ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const live = isLive(pathname);
  const home = ROLE_HOME[role];
  const isRoot = pathname === `/${role === "otaona" ? "ota-ona" : role}`;

  useEffect(() => {
    if (!live && isRoot && home !== pathname) router.replace(home);
  }, [live, isRoot, home, pathname, router]);

  if (live) return <>{children}</>;
  if (isRoot) return null;
  return (
    <EmptyState
      icon={Hourglass}
      title={t.comingSoon.title}
      description={t.comingSoon.text}
      action={
        <Button asChild variant="outline">
          <Link href={home}>{t.comingSoon.back}</Link>
        </Button>
      }
    />
  );
}
