import { ParentMenu } from "@/components/parent/parent-pages";
import { MockBanner } from "@/components/parent/parent-shell";

export const metadata = { title: "Menyu" };

export default function Page() {
  return (
    <>
      <MockBanner />
      <ParentMenu />
    </>
  );
}
