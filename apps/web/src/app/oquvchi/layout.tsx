import type { ReactNode } from "react";
import { MobileShell } from "@/components/layout/mobile-shell";
import { RoleGate } from "@/components/role/role-gate";
import { t } from "@/i18n";
import { studentProfile } from "@/mock/profiles";

export const metadata = {
  title: { default: t.roles.oquvchi, template: `%s · ${t.roles.oquvchi}` },
};

const me = studentProfile.student;

/** O'quvchi kabineti: mobil-birinchi, pastki navigatsiya */
export default function StudentLayout({ children }: { children: ReactNode }) {
  return (
    <RoleGate role="oquvchi">
      <MobileShell
        role="oquvchi"
        user={{
          name: me.fullName,
          subtitle: t.cabinet.roles.student(me.fullName),
          profileHref: "/oquvchi/profil",
        }}
      >
        {children}
      </MobileShell>
    </RoleGate>
  );
}
