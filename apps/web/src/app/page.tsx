"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { Logo } from "@/components/brand/logo";
import { ROLE_HOME } from "@/config/nav";
import { t } from "@/i18n";
import { useRole } from "@/lib/role";

/** Ildiz: rol kabinetiga yo'naltiradi. Productionda (rol yo'q) — kirish talab qilinadi (12-bosqich). */
export default function RootPage() {
  const role = useRole();
  const router = useRouter();
  useEffect(() => {
    if (role) router.replace(ROLE_HOME[role]);
  }, [role, router]);
  return (
    <main className="grid min-h-screen place-items-center px-4 text-center">
      <div>
        <Logo size={40} className="justify-center" />
        {role === null && <p className="mt-6 text-sm">{t.noAccess.login}</p>}
      </div>
    </main>
  );
}
