"use client";

import { useEffect, useState } from "react";
import type { AuthConfig, AuthUser } from "@toshbekov/shared";
import { CABINET_ROLES, type CabinetRole } from "@/config/nav";

/** Dev rejimi: login qilinmagan bo'lsa rolni "Rol: …" tugmasi bilan almashtirish mumkin */
export const DEV_ROLE_SWITCH = process.env.NODE_ENV !== "production";
const KEY = "dev-role";
const BASE = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:4000";

// --- Sessiya (login) holati: bitta manba, sahifalar orasida saqlanadi ---

type SessionState = { loaded: boolean; user: AuthUser | null; config: AuthConfig | null };
let session: SessionState = { loaded: false, user: null, config: null };
let loading: Promise<void> | null = null;

const emit = () => window.dispatchEvent(new Event("role-change"));

/** /api/auth/me va /api/auth/config (cookie bilan). Xato bo'lsa — kirilmagan deb hisoblanadi */
export function loadSession(force = false): Promise<void> {
  if (loading && !force) return loading;
  loading = (async () => {
    const get = async <T>(path: string): Promise<T | null> => {
      try {
        const r = await fetch(`${BASE}${path}`, { credentials: "include" });
        return r.ok ? ((await r.json()) as T) : null;
      } catch {
        return null;
      }
    };
    const [me, config] = await Promise.all([
      get<{ user: AuthUser }>("/api/auth/me"),
      get<AuthConfig>("/api/auth/config"),
    ]);
    session = { loaded: true, user: me?.user ?? null, config };
    emit();
  })();
  return loading;
}

export function getSession() {
  return session;
}

/** Joriy foydalanuvchining kabinet roli (admin/tarbiyachi/psixolog/oshpaz — hali kabineti yo'q) */
const cabinetOf = (role: string): CabinetRole | null =>
  (CABINET_ROLES as readonly string[]).includes(role) ? (role as CabinetRole) : null;

/**
 * Joriy rol:
 * - login qilingan → sessiyadagi rol;
 * - dev rejimi va login yo'q → localStorage (standart — direktor);
 * - production va login yo'q → null (kirish sahifasiga).
 */
export function getRole(): CabinetRole | null {
  if (session.user) return cabinetOf(session.user.role);
  if (!DEV_ROLE_SWITCH) return null;
  const v = window.localStorage.getItem(KEY);
  return cabinetOf(v ?? "") ?? "direktor";
}

export function setRole(role: CabinetRole) {
  window.localStorage.setItem(KEY, role);
  emit();
}

/** Rol (brauzerda aniqlanadi): undefined — hali aniqlanmagan (sessiya yuklanmoqda) */
export function useRole() {
  const [role, setState] = useState<CabinetRole | null | undefined>(undefined);
  useEffect(() => {
    const update = () => setState(session.loaded ? getRole() : undefined);
    update();
    void loadSession();
    window.addEventListener("role-change", update);
    return () => window.removeEventListener("role-change", update);
  }, []);
  return role;
}

/** Sessiya: foydalanuvchi va sozlama (Google yoqilganmi, dev rejimi) */
export function useSession() {
  const [s, setS] = useState<SessionState>(session);
  useEffect(() => {
    const update = () => setS({ ...session });
    update();
    void loadSession();
    window.addEventListener("role-change", update);
    return () => window.removeEventListener("role-change", update);
  }, []);
  return s;
}

/** Chiqish (joriy yoki barcha qurilmalardan). Qaytadi: yopilgan sessiyalar soni */
export async function logout(all = false): Promise<number> {
  const r = await fetch(`${BASE}/api/auth/${all ? "logout-all" : "logout"}`, {
    method: "POST",
    credentials: "include",
    headers: { "content-type": "application/json" },
    body: "{}",
  });
  const json = (await r.json().catch(() => ({}))) as { ended?: number };
  session = { ...session, user: null };
  emit();
  return json.ended ?? 1;
}
