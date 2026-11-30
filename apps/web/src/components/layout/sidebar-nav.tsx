"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import type { NavItem } from "@/config/nav";
import { t } from "@/i18n";
import { api } from "@/lib/api";
import { cn } from "@/lib/utils";

/** Faol havola: kabinet ildizi (masalan /direktor) faqat aniq mos kelsa, qolganlari prefiks bo'yicha */
export function isNavActive(pathname: string, href: string, root: string) {
  return href === root ? pathname === root : pathname === href || pathname.startsWith(`${href}/`);
}

/** Tasdiq kutayotgan o'quvchilar soni (direktor — hammasi, zavuch — o'zi kiritganlar) */
function useReviewCount(enabled: boolean) {
  const [n, setN] = useState(0);
  useEffect(() => {
    if (!enabled) return;
    const load = () =>
      api<{ pending: number }>("/api/students/review/count")
        .then((r) => setN(r.pending))
        .catch(() => setN(0));
    void load();
    window.addEventListener("review-change", load);
    window.addEventListener("role-change", load);
    return () => {
      window.removeEventListener("review-change", load);
      window.removeEventListener("role-change", load);
    };
  }, [enabled]);
  return n;
}

export function SidebarNav({ items, onNavigate }: { items: NavItem[]; onNavigate?: () => void }) {
  const pathname = usePathname();
  const root = items[0].href;
  const reviewCount = useReviewCount(items.some((i) => i.badge === "review"));
  return (
    <nav aria-label={t.nav.main} className="flex flex-col gap-0.5">
      {items.map(({ label, href, icon: Icon, badge }) => {
        const active = isNavActive(pathname, href, root);
        const count = badge === "review" ? reviewCount : 0;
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
            {count > 0 && (
              <span
                className="ml-auto rounded-full bg-accent px-2 text-xs font-bold text-white tabular-nums"
                aria-label={`${count} ta`}
              >
                {count}
              </span>
            )}
          </Link>
        );
      })}
    </nav>
  );
}
