import { MyTimetable } from "@/components/attendance/teacher-views";
import { t } from "@/i18n";

export const metadata = { title: t.scheduleApi.title };

export default function StudentSchedulePage() {
  return <MyTimetable detail="student" />;
}
