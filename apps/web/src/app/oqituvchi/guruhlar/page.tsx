import { TeacherGroups } from "@/components/attendance/teacher-views";
import { PageHeader } from "@/components/layout/page-header";
import { t } from "@/i18n";

export const metadata = { title: t.attendanceApi.groupsTitle };

export default function TeacherGroupsPage() {
  return (
    <>
      <PageHeader title={t.attendanceApi.groupsTitle} />
      <TeacherGroups />
    </>
  );
}
