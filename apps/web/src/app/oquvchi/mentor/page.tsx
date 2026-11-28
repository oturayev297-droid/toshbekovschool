import { MentorChat } from "@/components/ai/mentor-chat";
import { students } from "@/mock/data";

export const metadata = { title: "AI Mentor" };

export default function MentorPage() {
  return <MentorChat students={students} />;
}
