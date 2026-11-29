import { StudentProfile } from "@/components/students/profile/student-card";

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <StudentProfile id={id} manage={false} backHref="/psixolog/oquvchilar" />;
}
