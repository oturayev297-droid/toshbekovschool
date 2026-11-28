import { ParentReport } from "@/components/parent/parent-pages";
import { MockBanner } from "@/components/parent/parent-shell";

export const metadata = { title: "Haftalik hisobot" };

export default function Page() {
  return (
    <>
      <MockBanner />
      <ParentReport />
    </>
  );
}
