import { ParentPaymentsLive } from "@/components/parent/parent-payments";
import { t } from "@/i18n";

export const metadata = { title: t.financeApi.parent.title };

export default function Page() {
  return <ParentPaymentsLive />;
}
