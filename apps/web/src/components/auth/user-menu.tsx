"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { KeyRound, LogIn, LogOut, MonitorSmartphone, UserRound } from "lucide-react";
import { useToast } from "@/components/ui/toast";
import { isLive } from "@/config/features";
import { t } from "@/i18n";
import { initials } from "@/lib/format";
import { logout, useSession } from "@/lib/role";
import { cn } from "@/lib/utils";

const a = t.auth;

/**
 * Foydalanuvchi menyusi: ism (sessiyadan), Profilim, parolni almashtirish, chiqish,
 * barcha qurilmalardan chiqish. Dev rejimida login qilinmagan bo'lsa — "Kirish" havolasi.
 */
export function UserMenu({
  fallbackName,
  subtitle,
  profileHref,
  compact = false,
}: {
  /** Login qilinmagan (dev) holatda ko'rsatiladigan ism */
  fallbackName: string;
  subtitle: string;
  profileHref: string;
  /** Faqat avatar (mobil sarlavha) */
  compact?: boolean;
}) {
  const { user } = useSession();
  const router = useRouter();
  const { push } = useToast();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const name = user?.fullName ?? fallbackName;

  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => {
      if (!ref.current?.contains(e.target as Node)) setOpen(false);
    };
    const esc = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("mousedown", close);
    document.addEventListener("keydown", esc);
    return () => {
      document.removeEventListener("mousedown", close);
      document.removeEventListener("keydown", esc);
    };
  }, [open]);

  const out = async (all: boolean) => {
    const n = await logout(all);
    push({ kind: "success", title: all ? a.loggedOutAll(n) : a.loggedOut });
    router.replace("/login");
  };

  const item =
    "flex w-full items-center gap-2.5 rounded-md px-3 py-2 text-left text-sm hover:bg-secondary focus-visible:bg-secondary focus-visible:outline-none";

  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={`${a.account}: ${name}`}
        onClick={() => setOpen((v) => !v)}
        className="flex items-center gap-2.5 rounded-full focus-visible:ring-[3px] focus-visible:ring-ring/40 focus-visible:outline-none"
      >
        <span className="grid size-9 place-items-center rounded-full bg-primary text-sm font-bold text-primary-foreground">
          {initials(name)}
        </span>
        {!compact && (
          <span className="hidden text-left leading-tight xl:block">
            <span className="block text-sm font-semibold">{name}</span>
            <span className="block text-xs text-muted-foreground">
              {user ? subtitle : a.devMode}
            </span>
          </span>
        )}
      </button>
      {open && (
        <div
          role="menu"
          className={cn(
            "absolute right-0 z-50 mt-2 w-64 rounded-lg border bg-card p-1.5 shadow-overlay",
          )}
        >
          <div className="px-3 py-2">
            <p className="truncate text-sm font-semibold">{name}</p>
            <p className="truncate text-xs text-muted-foreground">{user ? subtitle : a.devMode}</p>
          </div>
          <div className="my-1 h-px bg-border" />
          {isLive(profileHref) && (
            <Link
              role="menuitem"
              href={profileHref}
              className={item}
              onClick={() => setOpen(false)}
            >
              <UserRound className="size-4" aria-hidden /> {t.roleNav.profile}
            </Link>
          )}
          {user ? (
            <>
              <Link role="menuitem" href="/parol" className={item} onClick={() => setOpen(false)}>
                <KeyRound className="size-4" aria-hidden /> {a.changeVoluntary}
              </Link>
              <div className="my-1 h-px bg-border" />
              <button role="menuitem" type="button" className={item} onClick={() => out(false)}>
                <LogOut className="size-4" aria-hidden /> {a.logout}
              </button>
              <button
                role="menuitem"
                type="button"
                className={cn(item, "text-destructive")}
                onClick={() => out(true)}
              >
                <MonitorSmartphone className="size-4" aria-hidden /> {a.logoutAll}
              </button>
            </>
          ) : (
            <Link role="menuitem" href="/login" className={item} onClick={() => setOpen(false)}>
              <LogIn className="size-4" aria-hidden /> {a.submit}
            </Link>
          )}
        </div>
      )}
    </div>
  );
}
