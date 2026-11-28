import { TeacherToday } from "@/components/attendance/teacher-views";
import { PageHeader } from "@/components/layout/page-header";
import { t } from "@/i18n";

export const metadata = { title: t.roleNav.today };

export default function TeacherTodayPage() {
  return (
    <>
      <PageHeader title={t.roleNav.today} />
      <TeacherToday />
    </>
  );
}
