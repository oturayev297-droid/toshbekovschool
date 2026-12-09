"use client";

import { useEffect } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { LogIn } from "lucide-react";
import { ROLE_HOME } from "@/config/nav";
import { t } from "@/i18n";
import { useRole, useSession } from "@/lib/role";
import s from "./landing.module.css";

const l = t.landing;

/** Kirgan foydalanuvchi (yoki dev rol) — kabinetga; aks holda — kirish sahifasiga */
function useLandingTarget() {
  const role = useRole();
  const { user } = useSession();
  const router = useRouter();

  useEffect(() => {
    if (user?.mustChangePassword) router.replace("/parol");
  }, [user, router]);

  return { href: role ? ROLE_HOME[role] : "/login", loggedIn: !!user && !!role, user };
}

/** «Kirish» / «Kabinetimga o'tish» tugmasi (binafsha gradient, hover porlash) */
export function LandingCta({ size = "lg" }: { size?: "sm" | "lg" }) {
  const { href, loggedIn } = useLandingTarget();
  return (
    <Link href={href} className={size === "sm" ? `${s.cta} ${s.ctaSm}` : s.cta}>
      <LogIn aria-hidden="true" className={s.ctaIcon} /> {loggedIn ? l.toCabinet : l.login}
    </Link>
  );
}

/** CTA ostidagi izoh: kirgan bo'lsa — kim ekanligi, aks holda — hisob qanday ochilishi */
export function LandingAuthNote() {
  const { loggedIn, user } = useLandingTarget();
  return <p className={s.note}>{loggedIn && user ? l.loggedAs(user.fullName) : l.accountsNote}</p>;
}
