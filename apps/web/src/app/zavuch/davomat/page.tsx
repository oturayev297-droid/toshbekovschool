import { AttendanceControl } from "@/components/attendance/attendance-control";
import { PageHeader } from "@/components/layout/page-header";
import { t } from "@/i18n";

export const metadata = { title: t.attendanceApi.controlTitle };

export default function ZavuchAttendancePage() {
  return (
    <>
      <PageHeader title={t.attendanceApi.controlTitle} description={t.attendanceApi.controlDesc} />
      <AttendanceControl />
    </>
  );
}
