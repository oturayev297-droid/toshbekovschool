"use client";

import { DormTab } from "@/components/students/profile/student-card";
import { useParent } from "./parent-shell";

/** Ota-ona → Yotoqxona: tanlangan farzandning xonasi va oxirgi kunlar belgilari (haqiqiy API) */
export function ParentDormLive() {
  const { selected } = useParent();
  if (!selected) return null;
  return <DormTab key={selected.id} id={selected.id} manage={false} />;
}
