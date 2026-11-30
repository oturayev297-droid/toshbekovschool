import type { ReactNode } from "react";
import { StaffShell } from "@/components/layout/staff-shell";
import { RoleGate } from "@/components/role/role-gate";
import { t } from "@/i18n";

export const metadata = {
  title: { default: t.roles.oqituvchi, template: `%s · ${t.roles.oqituvchi}` },
};

/** Ustoz kabineti: faqat o'z guruhlari, davomati, testlari va jadvali */
export default function TeacherLayout({ children }: { children: ReactNode }) {
  return (
    <RoleGate role="oqituvchi">
      <StaffShell
        role="oqituvchi"
        search={false}
        user={{
          name: t.roles.oqituvchi,
          subtitle: t.roles.oqituvchi,
          profileHref: "/oqituvchi/profil",
        }}
      >
        {children}
      </StaffShell>
    </RoleGate>
  );
}
