import { AnalysisOverview } from "@/components/ai/analysis-live";
import { MentorAdminLive } from "@/components/ai/mentor-live";
import { PageHeader } from "@/components/layout/page-header";
import { HashTabs } from "@/components/ui/hash-tabs";
import { TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { t } from "@/i18n";

export const metadata = { title: t.analysisLive.title };

export default function AiCenterPage() {
  return (
    <>
      <PageHeader title={t.analysisLive.title} description={t.analysisLive.description} />
      <HashTabs defaultValue="tahlil">
        <TabsList aria-label={t.analysisLive.title}>
          <TabsTrigger value="tahlil">{t.analysisLive.tabStudents}</TabsTrigger>
          <TabsTrigger value="mentorlar">{t.analysisLive.tabMentors}</TabsTrigger>
        </TabsList>
        <TabsContent value="tahlil">
          <AnalysisOverview canAnalyze />
        </TabsContent>
        <TabsContent value="mentorlar">
          <MentorAdminLive />
        </TabsContent>
      </HashTabs>
    </>
  );
}
