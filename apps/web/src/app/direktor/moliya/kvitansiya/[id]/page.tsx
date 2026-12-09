import { ReceiptPage } from "@/components/receipts/receipt-view";
import { t } from "@/i18n";

export const metadata = { title: t.receipts.title };

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <ReceiptPage id={id} backHref="/direktor/moliya#tolovlar" />;
}
