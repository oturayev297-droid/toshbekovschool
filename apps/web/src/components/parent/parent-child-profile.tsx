"use client";

import { StudentProfile } from "@/components/students/profile/student-profile";
import { useParent } from "./parent-shell";

/**
 * Ota-ona → Bosh: tanlangan farzand profili (haqiqiy API, faqat o'qish).
 * API faqat o'z farzandini qaytaradi — boshqa farzand id'si bilan so'rov 404.
 */
export function ParentChildProfile() {
  const { selected } = useParent();
  if (!selected) return null;
  return <StudentProfile key={selected.id} id={selected.id} manage={false} />;
}
