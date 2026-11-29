"use client";

import type { ReactNode } from "react";
import { type CabinetRole, ROLE_NAV } from "@/config/nav";
import { RoleSwitcher } from "@/components/role/role-switcher";
import { t } from "@/i18n";
import { LiveGate } from "./live-gate";
import { Sidebar } from "./sidebar";
import { Topbar, type ShellUser } from "./topbar";

/** Xodim kabinetlari (direktor, zavuch, ustoz): chapda sidebar (≥1024px), mobilda menyu tugmasi */
export function StaffShell({
  role,
  user,
  search,
  children,
}: {
  role: CabinetRole;
  user: ShellUser;
  search?: boolean;
  children: ReactNode;
}) {
  const items = ROLE_NAV[role];
  return (
    <div className="min-h-screen">
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-50 focus:rounded-md focus:bg-card focus:px-3 focus:py-2"
      >
        {t.shell.skip}
      </a>
      <Sidebar items={items} />
      <RoleSwitcher floating className="bottom-4 md:hidden" />
      <div className="lg:pl-64">
        <Topbar items={items} user={user} search={search} />
        <main id="main" className="mx-auto w-full max-w-[1400px] px-4 py-6 sm:px-6 lg:py-8">
          <LiveGate role={role}>{children}</LiveGate>
        </main>
      </div>
    </div>
  );
}
