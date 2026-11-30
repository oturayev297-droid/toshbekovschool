"use client";

import { TestsTab } from "@/components/students/profile/student-card";
import { useParent } from "./parent-shell";

/** Ota-ona → Testlar: tanlangan farzand natijalari (haqiqiy API) */
export function ParentTestsLive() {
  const { selected } = useParent();
  if (!selected) return null;
  return <TestsTab key={selected.id} id={selected.id} />;
}
