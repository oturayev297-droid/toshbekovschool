import { ShiftsView } from "@/components/dorm/dorm-live";
import { PageHeader } from "@/components/layout/page-header";
import { t } from "@/i18n";

export const metadata = { title: t.dormLive.shifts.title };

export default function Page() {
  return (
    <>
      <PageHeader title={t.dormLive.shifts.title} description={t.dormLive.shifts.hint} />
      <ShiftsView editable={false} />
    </>
  );
}
