"use client";

import { useEffect, useState } from "react";
import { type Role, ROLES } from "@toshbekov/shared";
import { t } from "@/i18n";
import { DEV_ROLE_SWITCH, getDevRole, setDevRole } from "@/lib/api";

/**
 * Dev "rolni almashtirish" — faqat ishlab chiqish rejimida ko'rinadi (productionda o'chiq).
 * Tanlangan rol API so'rovlariga x-dev-role headeri bilan qo'shiladi; API RBAC shu rol bo'yicha tekshiradi.
 */
export function DevRoleSwitcher() {
  const [role, setRole] = useState<Role | null>(null);
  useEffect(() => setRole(getDevRole()), []);
  if (!DEV_ROLE_SWITCH || !role) return null;

  return (
    <label
      className="flex items-center gap-2 rounded-md border border-dashed border-warning/60 bg-warning-soft/40 px-2 py-1 text-xs font-semibold text-warning"
      title={t.devRole.hint}
    >
      <span className="hidden sm:inline">{t.devRole.label}</span>
      <span className="sm:hidden">DEV</span>
      <select
        aria-label={t.devRole.label}
        value={role}
        onChange={(e) => {
          const r = e.target.value as Role;
          setRole(r);
          setDevRole(r);
        }}
        className="rounded bg-card px-1.5 py-0.5 text-xs font-medium text-foreground"
      >
        {ROLES.map((r) => (
          <option key={r} value={r}>
            {t.devRole.names[r]}
          </option>
        ))}
      </select>
    </label>
  );
}
