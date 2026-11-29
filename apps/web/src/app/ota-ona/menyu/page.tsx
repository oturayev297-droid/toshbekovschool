import { MenuView } from "@/components/kitchen/kitchen-live";
import { t } from "@/i18n";

export const metadata = { title: t.kitchenLive.menuTitle };

export default function Page() {
  return <MenuView />;
}
