import { StudentProfile } from "@/components/students/profile/student-profile";

export const metadata = { title: "O'quvchi profili" };

/** O'quvchi profili (haqiqiy API): Umumiy, Fanlar, Moliya, Yotoqxona, Testlar */
export default async function StudentPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <StudentProfile id={id} manage backHref="/direktor/oquvchilar" />;
}
