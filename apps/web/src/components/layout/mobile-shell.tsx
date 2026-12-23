"use client";

import type { ReactNode } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Logo } from "@/components/brand/logo";
import { UserMenu } from "@/components/auth/user-menu";
import { RoleSwitcher } from "@/components/role/role-switcher";
import { ROLE_BOTTOM, ROLE_NAV } from "@/config/nav";
import { t } from "@/i18n";
import { cn } from "@/lib/utils";
import { useSession } from "@/lib/role";
import { LiveGate } from "./live-gate";
import { isNavActive } from "./sidebar-nav";
import type { ShellUser } from "./topbar";

/**
 * O'quvchi va ota-ona kabineti (mobil-birinchi): mobilda pastki navigatsiya (`bottom` dagilar),
 * planshet/desktopda yuqori tablar (hammasi).
 */
export function MobileShell({
  role,
  user,
  top,
  children,
}: {
  role: "oquvchi" | "otaona";
  user: ShellUser;
  /** Sarlavha ostidagi qo'shimcha qism (masalan, farzand tanlash) */
  top?: ReactNode;
  children: ReactNode;
}) {
  const pathname = usePathname();
  const { user: session } = useSession();
  // Login qilinganda — sessiyadagi ism; dev rejimida — namunaviy profil
  const subtitle = session ? `${t.roles[role]} · ${session.fullName}` : user.subtitle;
  const items = ROLE_NAV[role];
  const bottom = ROLE_BOTTOM[role] ?? [];
  const root = items[0].href;
  const on = (href: string) => isNavActive(pathname, href, root);
  const bottomItems = bottom.flatMap((h) => items.filter((i) => i.href === h));

  return (
    <div
      className={cn(
        "min-h-screen bg-background md:pb-8",
        bottomItems.length > 1 ? "pb-20" : "pb-8",
      )}
    >
      <header className="sticky top-0 z-20 border-b bg-card/90 backdrop-blur">
        <div className="mx-auto flex h-14 w-full max-w-5xl items-center gap-3 px-4">
          <Link
            href={root}
            className="shrink-0 rounded-md focus-visible:outline-2"
            aria-label={t.common.home}
          >
            <Logo size={28} withText={false} />
          </Link>
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm leading-tight font-bold text-primary">{t.brand}</p>
            <p className="truncate text-xs text-muted-foreground">{subtitle}</p>
          </div>
          <RoleSwitcher className="hidden md:inline-flex" />
          <UserMenu
            compact
            fallbackName={user.name}
            subtitle={subtitle}
            profileHref={user.profileHref}
          />
        </div>
      </header>

      <div className="mx-auto w-full max-w-5xl px-4">
        {top}
        <nav
          aria-label={t.cabinet.sections}
          className="mt-3 hidden gap-1 overflow-x-auto overflow-y-hidden border-b [scrollbar-width:none] md:flex"
        >
          {items.length > 1 &&
            items.map(({ href, label, icon: Icon }) => (
              <Link
                key={href}
                href={href}
                aria-current={on(href) ? "page" : undefined}
                className={cn(
                  "-mb-px inline-flex h-11 shrink-0 items-center gap-2 border-b-2 border-transparent px-3 text-sm font-medium text-muted-foreground hover:text-foreground",
                  on(href) && "border-accent text-primary",
                )}
              >
                <Icon className="size-4" aria-hidden /> {label}
              </Link>
            ))}
        </nav>
        <main id="main" className="py-4 md:py-6">
          <LiveGate role={role}>{children}</LiveGate>
        </main>
      </div>

      <RoleSwitcher floating className="dev-role-floating bottom-[5.25rem] md:hidden" />
      {bottomItems.length > 1 && (
        <nav
          aria-label={t.cabinet.sections}
          className="fixed inset-x-0 bottom-0 z-30 border-t bg-card/95 pb-[env(safe-area-inset-bottom)] backdrop-blur md:hidden"
        >
          <ul
            className="mx-auto grid max-w-md"
            style={{ gridTemplateColumns: `repeat(${bottomItems.length}, minmax(0, 1fr))` }}
          >
            {bottomItems.map(({ href, label, icon: Icon }) => {
              const active = on(href);
              return (
                <li key={href}>
                  <Link
                    href={href}
                    aria-current={active ? "page" : undefined}
                    className={cn(
                      "flex h-16 flex-col items-center justify-center gap-1 text-[11px] font-medium",
                      active ? "text-accent" : "text-muted-foreground",
                    )}
                  >
                    <span
                      className={cn(
                        "grid h-7 w-12 place-items-center rounded-full transition-colors",
                        active && "bg-accent-soft",
                      )}
                    >
                      <Icon className="size-5" aria-hidden />
                    </span>
                    {label}
                  </Link>
                </li>
              );
            })}
          </ul>
        </nav>
      )}
    </div>
  );
}
