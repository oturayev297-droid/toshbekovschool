import { ParentReportLive } from "@/components/parent/parent-report";
import { t } from "@/i18n";

export const metadata = { title: t.analysisLive.reportTitle };

export default function Page() {
  return <ParentReportLive />;
}
