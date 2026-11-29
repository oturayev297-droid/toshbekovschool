import { FinancePage } from "@/components/finance/finance-page";
import { t } from "@/i18n";

export const metadata = { title: t.financeApi.title };

export default function Page() {
  return <FinancePage studentBase="/buxgalter/oquvchilar" />;
}
