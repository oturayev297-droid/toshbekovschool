import { ReviewList } from "@/components/accounts/review-list";
import { PageHeader } from "@/components/layout/page-header";
import { t } from "@/i18n";

export const metadata = { title: t.accounts.reviewTitle };

export default function ReviewPage() {
  return (
    <>
      <PageHeader title={t.accounts.reviewTitle} description={t.accounts.reviewDesc} />
      <ReviewList mode="director" />
    </>
  );
}
