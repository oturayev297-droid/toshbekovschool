import type { ReactNode } from "react";
import { StaffShell } from "@/components/layout/staff-shell";
import { RoleGate } from "@/components/role/role-gate";
import { t } from "@/i18n";

export const metadata = { title: { default: t.roles.oshpaz, template: `%s · ${t.roles.oshpaz}` } };

/** Oshpaz kabineti: haftalik menyu va ota-onalarga yuborish */
export default function CookLayout({ children }: { children: ReactNode }) {
  return (
    <RoleGate role="oshpaz">
      <StaffShell
        role="oshpaz"
        search={false}
        user={{ name: t.roles.oshpaz, subtitle: t.roles.oshpaz, profileHref: "/oshpaz/profil" }}
      >
        {children}
      </StaffShell>
    </RoleGate>
  );
}
