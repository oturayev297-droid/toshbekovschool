import { AiCenter } from "@/components/ai/ai-center";
import { MentorAdmin } from "@/components/ai/mentor-admin";
import { PageHeader } from "@/components/layout/page-header";
import { HashTabs } from "@/components/ui/hash-tabs";
import { TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { t } from "@/i18n";
import { students } from "@/mock/data";

export const metadata = { title: "AI Markaz" };

export default function AiCenterPage() {
  return (
    <>
      <PageHeader
        title="AI Markaz"
        description="Bilim darajasi, kuchli/zaif tomonlar, xulq-atvor, shaxsiy reja va xatolar tahlili; AI mentorlar boshqaruvi"
      />
      <HashTabs defaultValue="tahlil">
        <TabsList aria-label="AI Markaz bo'limlari">
          <TabsTrigger value="tahlil">{t.mentorAdmin.tabStudents}</TabsTrigger>
          <TabsTrigger value="mentorlar">{t.mentorAdmin.tabMentors}</TabsTrigger>
        </TabsList>
        <TabsContent value="tahlil">
          <AiCenter students={students} />
          <p className="mt-6 text-xs text-muted-foreground">
            Maket: tahlillar namunaviy. Haqiqiy tahlil 10-bosqichda Claude API orqali, o&apos;quvchi
            ma&apos;lumotlaridan tayyorlanadi.
          </p>
        </TabsContent>
        <TabsContent value="mentorlar">
          <MentorAdmin />
        </TabsContent>
      </HashTabs>
    </>
  );
}
