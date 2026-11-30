import type { ReactNode } from "react";
import { StaffShell } from "@/components/layout/staff-shell";
import { RoleGate } from "@/components/role/role-gate";
import { t } from "@/i18n";

export const metadata = { title: { default: t.roles.admin, template: `%s · ${t.roles.admin}` } };

/** Buxgalter (admin) kabineti: moliya, o'qituvchi va xodimlar oyliklari */
export default function AccountantLayout({ children }: { children: ReactNode }) {
  return (
    <RoleGate role="admin">
      <StaffShell
        role="admin"
        search={false}
        user={{ name: t.roles.admin, subtitle: t.roles.admin, profileHref: "/buxgalter/profil" }}
      >
        {children}
      </StaffShell>
    </RoleGate>
  );
}
