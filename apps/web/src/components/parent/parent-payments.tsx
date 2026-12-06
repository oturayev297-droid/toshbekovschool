"use client";

import { ParentPaymentFlow } from "@/components/payments/parent-claims";
import { FinanceTab } from "@/components/students/profile/student-card";
import { useParent } from "./parent-shell";

/**
 * Ota-ona → To'lov: maktab rekvizitlari, «To'lov qildim» va xabarlar holati, so'ng tanlangan
 * farzandning oylik to'lovi, qarzi va to'lov tarixi (haqiqiy API, faqat o'z farzandi).
 */
export function ParentPaymentsLive() {
  const { selected } = useParent();
  if (!selected) return null;
  return (
    <div key={selected.id} className="space-y-6">
      <ParentPaymentFlow studentId={selected.id} fullName={selected.fullName} />
      <FinanceTab id={selected.id} fullName={selected.fullName} />
    </div>
  );
}
