import { MentorChatLive } from "@/components/ai/mentor-live";
import { PageHeader } from "@/components/layout/page-header";
import { t } from "@/i18n";

export const metadata = { title: t.mentorLive.title };

export default function MentorPage() {
  return (
    <>
      <PageHeader title={t.mentorLive.title} description={t.mentorLive.description} />
      <MentorChatLive />
    </>
  );
}
