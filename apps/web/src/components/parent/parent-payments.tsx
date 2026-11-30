"use client";

import { FinanceTab } from "@/components/students/profile/student-card";
import { useParent } from "./parent-shell";

/**
 * Ota-ona → To'lov: tanlangan farzandning oylik to'lovi, qarzi va to'lov tarixi (haqiqiy API).
 * API faqat o'z farzandini qaytaradi.
 */
export function ParentPaymentsLive() {
  const { selected } = useParent();
  if (!selected) return null;
  return <FinanceTab key={selected.id} id={selected.id} fullName={selected.fullName} />;
}
