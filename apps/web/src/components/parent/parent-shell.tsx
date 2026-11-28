"use client";

import { createContext, type ReactNode, useContext, useState } from "react";
import { MobileShell } from "@/components/layout/mobile-shell";
import { initials } from "@/lib/format";
import { cn } from "@/lib/utils";
import { type ChildBundle, children as allChildren, parentAccount } from "@/mock/parent";
import { t } from "@/i18n";

const ChildContext = createContext<ChildBundle>(allChildren[0]);
/** Tanlangan farzand — ota-ona faqat o'z farzandlarini ko'radi */
export const useChild = () => useContext(ChildContext);

export function ParentShell({ children }: { children: ReactNode }) {
  const [childId, setChildId] = useState(parentAccount.childIds[0]);
  const child = allChildren.find((c) => c.student.id === childId) ?? allChildren[0];

  return (
    <ChildContext.Provider value={child}>
      <MobileShell
        role="otaona"
        user={{
          name: parentAccount.fullName,
          subtitle: t.parent.role(parentAccount.fullName),
          profileHref: "/ota-ona/profil",
        }}
        top={
          <>
            {/* Farzand tanlash */}
            <div
              role="radiogroup"
              aria-label={t.parent.child}
              className="flex gap-2 overflow-x-auto pt-4 pb-1"
            >
              {allChildren.map((c) => {
                const on = c.student.id === childId;
                return (
                  <button
                    key={c.student.id}
                    type="button"
                    role="radio"
                    aria-checked={on}
                    onClick={() => setChildId(c.student.id)}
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
                      {initials(c.student.fullName)}
                    </span>
                    <span className="text-left leading-tight">
                      <span className="block font-semibold">
                        {c.student.fullName.split(" ")[0]}
                      </span>
                      <span
                        className={cn("block text-xs", on ? "opacity-80" : "text-muted-foreground")}
                      >
                        {c.student.grade} sinf
                      </span>
                    </span>
                  </button>
                );
              })}
            </div>
          </>
        }
      >
        {children}
      </MobileShell>
    </ChildContext.Provider>
  );
}
