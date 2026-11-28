import { PageHeader } from "@/components/layout/page-header";
import { TimetableEditor } from "@/components/schedule/timetable-editor";
import { t } from "@/i18n";

export const metadata = { title: t.scheduleApi.title };

export default function SchedulePage() {
  return (
    <>
      <PageHeader title={t.scheduleApi.title} description={t.scheduleApi.desc} />
      <TimetableEditor />
    </>
  );
}
