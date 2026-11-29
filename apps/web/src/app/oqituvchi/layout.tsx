import type { ReactNode } from "react";
import { StaffShell } from "@/components/layout/staff-shell";
import { RoleGate } from "@/components/role/role-gate";
import { SHOW_MOCK } from "@/config/features";
import { t } from "@/i18n";
import { teacherProfile } from "@/mock/profiles";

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
          name: teacherProfile.fullName,
          subtitle: SHOW_MOCK
            ? `${t.roles.oqituvchi} · ${teacherProfile.subject}`
            : t.roles.oqituvchi,
          profileHref: "/oqituvchi/profil",
        }}
      >
        {children}
      </StaffShell>
    </RoleGate>
  );
}
