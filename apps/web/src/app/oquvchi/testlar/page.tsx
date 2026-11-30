import { PageHeader } from "@/components/layout/page-header";
import { StudentTests } from "@/components/tests/tests-live";
import { t } from "@/i18n";

export const metadata = { title: t.testsLive.title };

export default function Page() {
  return (
    <>
      <PageHeader title={t.testsLive.title} description={t.testsLive.studentDescription} />
      <StudentTests />
    </>
  );
}
