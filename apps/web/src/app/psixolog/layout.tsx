import type { ReactNode } from "react";
import { StaffShell } from "@/components/layout/staff-shell";
import { RoleGate } from "@/components/role/role-gate";
import { t } from "@/i18n";

export const metadata = {
  title: { default: t.roles.psixolog, template: `%s · ${t.roles.psixolog}` },
};

/** Psixolog kabineti: AI tahlillar va o'quvchi profillari (faqat ko'rish) */
export default function PsychologistLayout({ children }: { children: ReactNode }) {
  return (
    <RoleGate role="psixolog">
      <StaffShell
        role="psixolog"
        search={false}
        user={{
          name: t.roles.psixolog,
          subtitle: t.roles.psixolog,
          profileHref: "/psixolog/profil",
        }}
      >
        {children}
      </StaffShell>
    </RoleGate>
  );
}
