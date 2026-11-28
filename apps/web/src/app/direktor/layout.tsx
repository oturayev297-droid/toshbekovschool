import type { ReactNode } from "react";
import { StaffShell } from "@/components/layout/staff-shell";
import { RoleGate } from "@/components/role/role-gate";
import { t } from "@/i18n";
import { directorProfile } from "@/mock/profiles";

/** Direktor kabineti: chapda sidebar (≥1024px), mobilda menyu tugmasi */
export default function DirectorLayout({ children }: { children: ReactNode }) {
  return (
    <RoleGate role="direktor">
      <StaffShell
        role="direktor"
        user={{
          name: directorProfile.fullName,
          subtitle: t.roles.direktor,
          profileHref: "/direktor/profil",
        }}
      >
        {children}
      </StaffShell>
    </RoleGate>
  );
}
