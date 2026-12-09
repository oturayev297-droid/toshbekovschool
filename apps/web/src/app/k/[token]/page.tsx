import type { Metadata } from "next";
import { PublicReceiptCheck } from "@/components/receipts/public-receipt";
import { t } from "@/i18n";

/** QR tekshirish sahifasi — login talab qilinmaydi, qidiruv tizimlariga indekslanmaydi */
export const metadata: Metadata = {
  title: t.receipts.verify.title,
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};

export default async function Page({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  return <PublicReceiptCheck token={token} />;
}
