import { MenuEditor } from "@/components/kitchen/kitchen-live";
import { t } from "@/i18n";

export const metadata = { title: t.kitchenLive.title };

export default function Page() {
  return <MenuEditor />;
}
