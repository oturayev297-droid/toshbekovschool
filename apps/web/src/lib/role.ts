"use client";

import { useEffect, useState } from "react";
import { CABINET_ROLES, type CabinetRole } from "@/config/nav";

/** Dev rejimi: rolni "Rol: …" tugmasi bilan almashtirish mumkin. Productionda rolni login aniqlaydi. */
export const DEV_ROLE_SWITCH = process.env.NODE_ENV !== "production";
const KEY = "dev-role";

/** Joriy rol. Dev: localStorage (standart — direktor). Production: login bo'lmaguncha null. */
export function getRole(): CabinetRole | null {
  if (!DEV_ROLE_SWITCH) return null; // 12-bosqichda: sessiyadan
  const v = window.localStorage.getItem(KEY);
  return (CABINET_ROLES as readonly string[]).includes(v ?? "") ? (v as CabinetRole) : "direktor";
}

export function setRole(role: CabinetRole) {
  window.localStorage.setItem(KEY, role);
  window.dispatchEvent(new Event("role-change"));
}

/** Rol (brauzerda aniqlanadi): undefined — hali aniqlanmagan */
export function useRole() {
  const [role, setState] = useState<CabinetRole | null | undefined>(undefined);
  useEffect(() => {
    const update = () => setState(getRole());
    update();
    window.addEventListener("role-change", update);
    return () => window.removeEventListener("role-change", update);
  }, []);
  return role;
}
