import { MessagesJournal } from "@/components/dorm/dorm-live";
import { PageHeader } from "@/components/layout/page-header";
import { t } from "@/i18n";

export const metadata = { title: t.dormLive.messages.title };

export default function Page() {
  return (
    <>
      <PageHeader title={t.dormLive.messages.title} description={t.dormLive.messages.hint} />
      <MessagesJournal />
    </>
  );
}
