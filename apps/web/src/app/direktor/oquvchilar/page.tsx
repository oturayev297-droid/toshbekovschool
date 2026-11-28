import { PageHeader } from "@/components/layout/page-header";
import { ParentsList } from "@/components/students/parents-list";
import { StudentsList } from "@/components/students/students-list";
import { HashTabs } from "@/components/ui/hash-tabs";
import { TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { t } from "@/i18n";

export const metadata = { title: "O'quvchilar" };

export default function StudentsPage() {
  const s = t.studentsApi;
  return (
    <>
      <PageHeader title={s.title} description={s.desc} />
      <HashTabs defaultValue="oquvchilar">
        <TabsList aria-label={s.title}>
          <TabsTrigger value="oquvchilar">{s.tabStudents}</TabsTrigger>
          <TabsTrigger value="ota-onalar">{s.tabParents}</TabsTrigger>
        </TabsList>
        <TabsContent value="oquvchilar">
          <StudentsList />
        </TabsContent>
        <TabsContent value="ota-onalar">
          <ParentsList />
        </TabsContent>
      </HashTabs>
    </>
  );
}
