"use client";

import { createContext, type ReactNode, useContext, useEffect, useState } from "react";
import { Info } from "lucide-react";
import type { MyChild } from "@toshbekov/shared";
import { LoadState } from "@/components/api/load-state";
import { MobileShell } from "@/components/layout/mobile-shell";
import { t } from "@/i18n";
import { useApi } from "@/lib/api";
import { initials } from "@/lib/format";
import { cn } from "@/lib/utils";
import { type ChildBundle, children as mockChildren, parentAccount } from "@/mock/parent";

type ParentCtx = {
  /** Haqiqiy farzandlar (API: /api/me/children) */
  children: MyChild[];
  /** Tanlangan farzand (haqiqiy) */
  selected: MyChild | null;
  /**
   * Maket sahifalari (hisobot, to'lov, menyu, testlar, yotoqxona) uchun — hali mock; tanlangan
   * farzand ismi bo'yicha moslanadi. Har sahifa "Maket" belgisi bilan (keyingi bosqichlarda API).
   */
  mock: ChildBundle;
};

const ParentContext = createContext<ParentCtx>({
  children: [],
  selected: null,
  mock: mockChildren[0],
});
/** Tanlangan farzand — ota-ona faqat o'z farzandlarini ko'radi */
export const useParent = () => useContext(ParentContext);
/** Maket sahifalari uchun (mock bundle) */
export const useChild = () => useContext(ParentContext).mock;

/** Maket sahifalari tepasidagi ogohlantirish */
export function MockBanner() {
  return (
    <p className="mb-4 flex items-start gap-2 rounded-md border border-dashed border-warning/60 bg-warning-soft/40 px-3 py-2 text-xs text-warning">
      <Info className="mt-0.5 size-3.5 shrink-0" aria-hidden /> {t.studentsApi.mockBanner}
    </p>
  );
}

const KEY = "parent-child";

export function ParentShell({ children: page }: { children: ReactNode }) {
  const q = useApi<{ items: MyChild[] }>("/api/me/children");
  const items = q.data?.items ?? [];
  const [childId, setChildId] = useState<string | null>(null);

  // Tanlov sahifalar orasida saqlanadi; faqat o'z farzandlari orasidan
  useEffect(() => {
    if (!q.data) return;
    const saved = window.sessionStorage.getItem(KEY);
    setChildId(
      (cur) =>
        [cur, saved].find((id) => id && items.some((c) => c.id === id)) ?? items[0]?.id ?? null,
    );
  }, [q.data]);

  const selected = items.find((c) => c.id === childId) ?? null;
  const mock =
    mockChildren.find((c) => c.student.fullName === selected?.fullName) ?? mockChildren[0];
  const s = t.studentsApi;

  return (
    <ParentContext.Provider value={{ children: items, selected, mock }}>
      <MobileShell
        role="otaona"
        user={{
          name: parentAccount.fullName,
          subtitle: t.parent.role(parentAccount.fullName),
          profileHref: "/ota-ona/profil",
        }}
        top={
          <LoadState
            loading={q.loading && !q.data}
            error={q.error}
            empty={q.data?.items.length === 0}
            emptyTitle={s.noMyChildren}
            emptyHint={s.noMyChildrenHint}
            onRetry={q.reload}
          >
            {/* Farzand tanlash */}
            <div
              role="radiogroup"
              aria-label={s.pickChild}
              className="flex gap-2 overflow-x-auto pt-4 pb-1"
            >
              {items.map((c) => {
                const on = c.id === childId;
                return (
                  <button
                    key={c.id}
                    type="button"
                    role="radio"
                    aria-checked={on}
                    onClick={() => {
                      setChildId(c.id);
                      window.sessionStorage.setItem(KEY, c.id);
                    }}
                    className={cn(
                      "flex shrink-0 items-center gap-2.5 rounded-full border py-1.5 pr-4 pl-1.5 text-sm transition-colors",
                      "focus-visible:ring-[3px] focus-visible:ring-ring/40 focus-visible:outline-none",
                      on
                        ? "border-primary bg-primary text-primary-foreground"
                        : "bg-card hover:bg-secondary",
                    )}
                  >
                    <span
                      className={cn(
                        "grid size-8 place-items-center rounded-full text-xs font-bold",
                        on ? "bg-white/15" : "bg-surface-soft text-primary",
                      )}
                    >
                      {initials(c.fullName)}
                    </span>
                    <span className="text-left leading-tight">
                      <span className="block font-semibold">{c.fullName.split(" ")[0]}</span>
                      <span
                        className={cn("block text-xs", on ? "opacity-80" : "text-muted-foreground")}
                      >
                        {c.className ? `${c.className} sinf` : "—"}
                      </span>
                    </span>
                  </button>
                );
              })}
            </div>
          </LoadState>
        }
      >
        {page}
      </MobileShell>
    </ParentContext.Provider>
  );
}
