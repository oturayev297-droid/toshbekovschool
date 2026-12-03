import { DormBoardView, MessagesJournal, ShiftsView } from "@/components/dorm/dorm-live";
import { t } from "@/i18n";

export const metadata = { title: t.dormLive.title };

/** Direktor: yotoqxona taxtasi (belgilash ham mumkin), xabarlar jurnali va smena jadvali (tahrirlash) */
export default function Page() {
  return (
    <>
      <DormBoardView title={t.dormLive.title} />
      <div className="mt-6 grid gap-6 xl:grid-cols-2 *:min-w-0">
        <ShiftsView editable />
        <MessagesJournal />
      </div>
    </>
  );
}
