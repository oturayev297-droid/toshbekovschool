import { AnalysisOverview } from "@/components/ai/analysis-live";
import { PageHeader } from "@/components/layout/page-header";
import { t } from "@/i18n";

export const metadata = { title: t.analysisLive.tabStudents };

export default function Page() {
  return (
    <>
      <PageHeader title={t.analysisLive.tabStudents} description={t.analysisLive.description} />
      <AnalysisOverview canAnalyze={false} />
    </>
  );
}
