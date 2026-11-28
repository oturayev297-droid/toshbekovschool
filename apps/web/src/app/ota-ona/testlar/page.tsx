import { ParentTests } from "@/components/parent/parent-pages";
import { MockBanner } from "@/components/parent/parent-shell";

export const metadata = { title: "Testlar" };

export default function Page() {
  return (
    <>
      <MockBanner />
      <ParentTests />
    </>
  );
}
