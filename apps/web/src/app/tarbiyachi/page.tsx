import { DormBoardView } from "@/components/dorm/dorm-live";
import { t } from "@/i18n";

export const metadata = { title: t.dormLive.tutorTitle };

export default function Page() {
  return <DormBoardView title={t.dormLive.tutorTitle} />;
}
