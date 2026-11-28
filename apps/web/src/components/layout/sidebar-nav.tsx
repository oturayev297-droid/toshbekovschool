"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { NavItem } from "@/config/nav";
import { t } from "@/i18n";
import { cn } from "@/lib/utils";

/** Faol havola: kabinet ildizi (masalan /direktor) faqat aniq mos kelsa, qolganlari prefiks bo'yicha */
export function isNavActive(pathname: string, href: string, root: string) {
  return href === root ? pathname === root : pathname === href || pathname.startsWith(`${href}/`);
}

export function SidebarNav({ items, onNavigate }: { items: NavItem[]; onNavigate?: () => void }) {
  const pathname = usePathname();
  const root = items[0].href;
  return (
    <nav aria-label={t.nav.main} className="flex flex-col gap-0.5">
      {items.map(({ label, href, icon: Icon }) => {
        const active = isNavActive(pathname, href, root);
        return (
          <Link
            key={href}
            href={href}
            onClick={onNavigate}
            aria-current={active ? "page" : undefined}
            className={cn(
              "group relative flex h-10 items-center gap-3 rounded-md px-3 text-sm font-medium text-sidebar-foreground transition-colors",
              "hover:bg-sidebar-active hover:text-sidebar-active-foreground",
              "focus-visible:ring-2 focus-visible:ring-accent-soft focus-visible:outline-none",
              active && "bg-sidebar-active text-sidebar-active-foreground",
            )}
          >
            {active && (
              <span
                aria-hidden
                className="absolute top-2 bottom-2 left-0 w-1 rounded-r-full bg-accent-soft"
              />
            )}
            <Icon className="size-[18px] shrink-0" aria-hidden />
            <span className="truncate">{label}</span>
          </Link>
        );
      })}
    </nav>
  );
}
