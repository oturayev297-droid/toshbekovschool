import type { ReactNode } from "react";
import { StaffShell } from "@/components/layout/staff-shell";
import { RoleGate } from "@/components/role/role-gate";
import { t } from "@/i18n";
import { zavuchProfile } from "@/mock/profiles";

export const metadata = { title: { default: t.roles.zavuch, template: `%s · ${t.roles.zavuch}` } };

/** Zavuch kabineti: o'quv jarayoni (jadval, davomat, sifat, akademik holat). Moliya/xodimlar yo'q. */
export default function ZavuchLayout({ children }: { children: ReactNode }) {
  return (
    <RoleGate role="zavuch">
      <StaffShell
        role="zavuch"
        search={false}
        user={{
          name: zavuchProfile.fullName,
          subtitle: t.roles.zavuch,
          profileHref: "/zavuch/profil",
        }}
      >
        {children}
      </StaffShell>
    </RoleGate>
  );
}
