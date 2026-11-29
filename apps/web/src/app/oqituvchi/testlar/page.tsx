import { TestsManager } from "@/components/tests/tests-live";
import { t } from "@/i18n";

export const metadata = { title: t.testsLive.title };

export default function Page() {
  return <TestsManager />;
}
