"use client";

import type { ReactNode } from "react";
import { useRouter } from "next/navigation";

/**
 * Kabinet bo'limlari: har bo'lim alohida marshrut (masalan /oqituvchi/guruhlar).
 * Navigatsiya (sidebar yoki pastki menyu) rol layout'ida; bu yerda faqat faol bo'lim chiziladi.
 * `go(k)` — bo'lim ichidagi tugmalardan boshqa bo'limga o'tish.
 */
export function CabinetSections<K extends string>({
  active,
  hrefs,
  children,
}: {
  active: K;
  hrefs: Record<K, string>;
  children: (active: K, go: (k: K) => void) => ReactNode;
}) {
  const router = useRouter();
  return <>{children(active, (k) => router.push(hrefs[k]))}</>;
}
