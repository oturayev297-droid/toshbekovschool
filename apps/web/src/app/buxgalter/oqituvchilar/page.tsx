import { TeachersPage } from "@/components/people/people-pages";
import { t } from "@/i18n";

export const metadata = { title: t.peopleApi.teachers.title };

export default function Page() {
  return <TeachersPage />;
}
