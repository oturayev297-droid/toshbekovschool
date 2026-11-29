"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { Logo } from "@/components/brand/logo";
import { ROLE_HOME } from "@/config/nav";
import { useRole, useSession } from "@/lib/role";

/** Ildiz: login qilingan bo'lsa — rol kabinetiga; aks holda — kirish sahifasiga */
export default function RootPage() {
  const role = useRole();
  const { user } = useSession();
  const router = useRouter();
  useEffect(() => {
    if (role === undefined) return;
    if (user?.mustChangePassword) router.replace("/parol");
    else if (role) router.replace(ROLE_HOME[role]);
    else router.replace("/login");
  }, [role, user, router]);
  return (
    <main className="grid min-h-screen place-items-center px-4 text-center">
      <Logo size={40} className="justify-center" />
    </main>
  );
}
