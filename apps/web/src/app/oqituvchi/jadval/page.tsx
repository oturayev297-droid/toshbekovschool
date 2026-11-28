import { MyTimetable } from "@/components/attendance/teacher-views";
import { PageHeader } from "@/components/layout/page-header";
import { t } from "@/i18n";

export const metadata = { title: t.scheduleApi.title };

export default function TeacherSchedulePage() {
  return (
    <>
      <PageHeader title={t.scheduleApi.title} />
      <MyTimetable detail="teacher" />
    </>
  );
}
