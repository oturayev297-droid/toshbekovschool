import { ParentPayments } from "@/components/parent/parent-pages";
import { MockBanner } from "@/components/parent/parent-shell";

export const metadata = { title: "To'lov" };

export default function Page() {
  return (
    <>
      <MockBanner />
      <ParentPayments />
    </>
  );
}
