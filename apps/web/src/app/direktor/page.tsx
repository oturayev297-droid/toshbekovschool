import { DirectorDashboard } from "@/components/dashboard/director-dashboard";
import { PageHeader } from "@/components/layout/page-header";
import { TodayLabel } from "@/components/layout/today-label";

export const metadata = { title: "Bosh sahifa" };

export default function DashboardPage() {
  return (
    <>
      <PageHeader
        title="Bosh sahifa"
        description={<TodayLabel suffix=" · maktab bo'yicha bugungi holat" />}
      />
      <DirectorDashboard />
    </>
  );
}
