import { StaffPage } from "@/components/people/people-pages";
import { t } from "@/i18n";

export const metadata = { title: t.peopleApi.staff.title };

export default function Page() {
  return <StaffPage />;
}
