import { ReviewList } from "@/components/accounts/review-list";
import { PageHeader } from "@/components/layout/page-header";
import { t } from "@/i18n";

export const metadata = { title: t.accounts.zTitle };

export default function ZavuchStudentsPage() {
  return (
    <>
      <PageHeader title={t.accounts.zTitle} description={t.accounts.zDesc} />
      <ReviewList mode="zavuch" />
    </>
  );
}
