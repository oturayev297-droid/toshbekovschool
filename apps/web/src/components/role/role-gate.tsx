"use client";

import { type ReactNode, useEffect } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Lock, LogOut } from "lucide-react";
import { Logo } from "@/components/brand/logo";
import { Button } from "@/components/ui/button";
import { type CabinetRole, ROLE_HOME } from "@/config/nav";
import { t } from "@/i18n";
import { logout, useRole, useSession } from "@/lib/role";
import { RoleSwitcher } from "./role-switcher";

/**
 * Kabinet himoyasi (UI): login qilinmagan → /login; bir martalik parol → /parol;
 * joriy rol shu kabinetniki bo'lmasa — "Ruxsat yo'q". Haqiqiy himoya — API (sessiya + RBAC).
 */
export function RoleGate({ role, children }: { role: CabinetRole; children: ReactNode }) {
  const current = useRole();
  const session = useSession();
  const router = useRouter();
  const user = session.user;
  const mustChange = !!user?.mustChangePassword;
  const toLogin = current === null && !user;

  useEffect(() => {
    if (mustChange) router.replace("/parol");
    else if (toLogin) router.replace("/login");
  }, [mustChange, toLogin, router]);

  if (current === undefined || mustChange || toLogin) return null;
  if (current === role) return <>{children}</>;
  return <NoAccess cabinet={role} current={current} userRole={user?.role ?? null} />;
}

function NoAccess({
  cabinet,
  current,
  userRole,
}: {
  cabinet: CabinetRole;
  current: CabinetRole | null;
  userRole: string | null;
}) {
  const router = useRouter();
  return (
    <main className="grid min-h-screen place-items-center bg-background px-4">
      <div className="w-full max-w-md text-center">
        <Logo size={40} className="justify-center" />
        <span className="mx-auto mt-8 grid size-14 place-items-center rounded-full bg-destructive-soft text-destructive">
          <Lock className="size-6" aria-hidden />
        </span>
        <h1 className="mt-4 text-2xl font-bold text-primary">{t.noAccess.title}</h1>
        <p className="mt-2 text-sm text-muted-foreground">
          {current
            ? t.noAccess.text(t.roles[cabinet])
            : t.auth.noCabinet(t.devRole.names[userRole as keyof typeof t.devRole.names] ?? "")}
        </p>
        {current ? (
          <Button asChild className="mt-6">
            <Link href={ROLE_HOME[current]}>{t.noAccess.back}</Link>
          </Button>
        ) : (
          <Button
            className="mt-6"
            variant="outline"
            onClick={async () => {
              await logout();
              router.replace("/login");
            }}
          >
            <LogOut /> {t.auth.logout}
          </Button>
        )}
        <div className="mt-6 flex justify-center">
          <RoleSwitcher />
        </div>
      </div>
    </main>
  );
}
