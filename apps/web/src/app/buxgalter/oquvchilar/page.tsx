import { PageHeader } from "@/components/layout/page-header";
import { StudentsList } from "@/components/students/students-list";
import { t } from "@/i18n";

export const metadata = { title: t.studentsApi.title };

/** Buxgalter: o'quvchilar ro'yxati (oylik narx va to'lov holati bilan) → profil → moliya tabi */
export default function Page() {
  return (
    <>
      <PageHeader title={t.studentsApi.title} description={t.studentsApi.desc} />
      <StudentsList basePath="/buxgalter/oquvchilar" />
    </>
  );
}
