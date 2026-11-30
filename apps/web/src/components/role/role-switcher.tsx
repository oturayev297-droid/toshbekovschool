"use client";

import { useRouter } from "next/navigation";
import { CABINET_ROLES, type CabinetRole, ROLE_HOME } from "@/config/nav";
import { t } from "@/i18n";
import { DEV_ROLE_SWITCH, setRole, useRole, useSession } from "@/lib/role";
import { cn } from "@/lib/utils";

/**
 * "Rol: …" — faqat dev rejimida. Tanlansa rol saqlanadi va shu rol kabinetiga o'tiladi.
 * Productionda ko'rinmaydi: rolni login aniqlaydi (4-bosqich).
 */
export function RoleSwitcher({
  className,
  floating = false,
}: {
  className?: string;
  /** Mobil: pastki o'ng burchakda suzuvchi kichik tugma */
  floating?: boolean;
}) {
  const role = useRole();
  const { user } = useSession();
  const router = useRouter();
  // Login qilingan bo'lsa rolni sessiya belgilaydi — almashtirish yo'q
  if (!DEV_ROLE_SWITCH || !role || user) return null;

  return (
    <label
      title={t.roleSwitch.hint}
      className={cn(
        "relative inline-flex h-9 shrink-0 items-center gap-1.5 rounded-full border border-dashed border-warning/60 bg-warning-soft/40 pr-2 pl-3 text-xs font-semibold text-warning",
        floating &&
          "fixed right-3 z-40 h-8 border-solid bg-card/95 pr-1.5 pl-2.5 shadow-overlay backdrop-blur",
        className,
      )}
    >
      {t.roleSwitch.label}:
      <select
        aria-label={t.roleSwitch.label}
        value={role}
        onChange={(e) => {
          const r = e.target.value as CabinetRole;
          setRole(r);
          router.push(ROLE_HOME[r]);
        }}
        className="cursor-pointer bg-transparent font-semibold text-foreground focus-visible:outline-none"
      >
        {CABINET_ROLES.map((r) => (
          <option key={r} value={r}>
            {t.roles[r]}
          </option>
        ))}
      </select>
    </label>
  );
}
