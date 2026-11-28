import { Suspense } from "react";
import { TeacherAttendance } from "@/components/attendance/teacher-views";
import { PageHeader } from "@/components/layout/page-header";
import { t } from "@/i18n";

export const metadata = { title: t.attendanceApi.attTitle };

export default function TeacherAttendancePage() {
  return (
    <>
      <PageHeader title={t.attendanceApi.attTitle} />
      {/* useSearchParams (dars va sana havolada) — Suspense ichida */}
      <Suspense>
        <TeacherAttendance />
      </Suspense>
    </>
  );
}
