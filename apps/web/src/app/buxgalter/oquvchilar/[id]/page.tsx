import { StudentProfile } from "@/components/students/profile/student-card";

/** Buxgalter: o'quvchi profili (moliya tabidan to'lov kiritish uchun), tahrirlashsiz */
export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <StudentProfile id={id} manage={false} backHref="/buxgalter#qarzdorlar" />;
}
