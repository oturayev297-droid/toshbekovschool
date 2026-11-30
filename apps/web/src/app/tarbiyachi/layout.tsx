import type { ReactNode } from "react";
import { StaffShell } from "@/components/layout/staff-shell";
import { RoleGate } from "@/components/role/role-gate";
import { t } from "@/i18n";

export const metadata = {
  title: { default: t.roles.tarbiyachi, template: `%s · ${t.roles.tarbiyachi}` },
};

/** Tarbiyachi kabineti: yotoqxona smenasi (belgilar), xabarlar jurnali, smena jadvali */
export default function TutorLayout({ children }: { children: ReactNode }) {
  return (
    <RoleGate role="tarbiyachi">
      <StaffShell
        role="tarbiyachi"
        search={false}
        user={{
          name: t.roles.tarbiyachi,
          subtitle: t.roles.tarbiyachi,
          profileHref: "/tarbiyachi/profil",
        }}
      >
        {children}
      </StaffShell>
    </RoleGate>
  );
}
