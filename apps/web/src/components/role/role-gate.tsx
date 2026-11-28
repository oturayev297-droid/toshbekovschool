"use client";

import type { ReactNode } from "react";
import Link from "next/link";
import { Lock } from "lucide-react";
import { Logo } from "@/components/brand/logo";
import { Button } from "@/components/ui/button";
import { type CabinetRole, ROLE_HOME } from "@/config/nav";
import { t } from "@/i18n";
import { useRole } from "@/lib/role";
import { RoleSwitcher } from "./role-switcher";

/**
 * Kabinet himoyasi: joriy rol shu kabinetniki bo'lmasa — "Ruxsat yo'q" sahifasi.
 * Maketda rol brauzerda (dev "Rol: …"); 2-bosqichdan API ham RBAC bilan tekshiradi.
 */
export function RoleGate({ role, children }: { role: CabinetRole; children: ReactNode }) {
  const current = useRole();
  if (current === undefined) return null; // rol hali aniqlanmagan (bir lahza)
  if (current === role) return <>{children}</>;
  return <NoAccess cabinet={role} current={current} />;
}

function NoAccess({ cabinet, current }: { cabinet: CabinetRole; current: CabinetRole | null }) {
  return (
    <main className="grid min-h-screen place-items-center bg-background px-4">
      <div className="w-full max-w-md text-center">
        <Logo size={40} className="justify-center" />
        <span className="mx-auto mt-8 grid size-14 place-items-center rounded-full bg-destructive-soft text-destructive">
          <Lock className="size-6" aria-hidden />
        </span>
        <h1 className="mt-4 text-2xl font-bold text-primary">{t.noAccess.title}</h1>
        <p className="mt-2 text-sm text-muted-foreground">{t.noAccess.text(t.roles[cabinet])}</p>
        {current ? (
          <Button asChild className="mt-6">
            <Link href={ROLE_HOME[current]}>{t.noAccess.back}</Link>
          </Button>
        ) : (
          <p className="mt-6 text-sm">{t.noAccess.login}</p>
        )}
        <div className="mt-6 flex justify-center">
          <RoleSwitcher />
        </div>
      </div>
    </main>
  );
}
