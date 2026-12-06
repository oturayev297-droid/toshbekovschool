"use client";

import { useCallback, useEffect, useState } from "react";
import {
  type ApiError,
  ApiErrorSchema,
  DEV_ROLE_HEADER,
  type Role,
  RoleSchema,
} from "@toshbekov/shared";
import { t } from "@/i18n";
import { getRole } from "@/lib/role";
import { API_BASE } from "@/config/api";

const BASE = API_BASE;

/**
 * Dev "rolni almashtirish": rol yuqoridagi «Rol: …» tugmasidan (lib/role.ts) olinadi va
 * x-dev-role headeri bilan yuboriladi. Productionda null — API 401 qaytaradi (4-bosqichda login).
 */
export function getDevRole(): Role | null {
  if (typeof window === "undefined") return null;
  const parsed = RoleSchema.safeParse(getRole());
  return parsed.success ? parsed.data : null;
}

/** API xatosi: yagona formatdagi code, o'zbekcha message va maydon xatolari */
export class ApiRequestError extends Error {
  constructor(
    public code: ApiError["error"]["code"] | "NETWORK",
    message: string,
    public status: number,
    public details?: Record<string, string>,
  ) {
    super(message);
  }
}

export async function api<T>(
  path: string,
  init: { method?: string; body?: unknown } = {},
): Promise<T> {
  const headers: Record<string, string> = {};
  const role = getDevRole();
  if (role) headers[DEV_ROLE_HEADER] = role;
  if (init.body !== undefined) headers["content-type"] = "application/json";

  let res: Response;
  try {
    res = await fetch(`${BASE}${path}`, {
      method: init.method ?? "GET",
      // Sessiya cookie'si (login) — web va API boshqa manzilda
      credentials: "include",
      headers,
      body: init.body !== undefined ? JSON.stringify(init.body) : undefined,
    });
  } catch {
    throw new ApiRequestError("NETWORK", t.api.network, 0);
  }
  if (res.status === 204) return undefined as T;
  const json: unknown = await res.json().catch(() => null);
  if (!res.ok) {
    const parsed = ApiErrorSchema.safeParse(json);
    if (parsed.success) {
      const e = parsed.data.error;
      throw new ApiRequestError(e.code, e.message, res.status, e.details);
    }
    throw new ApiRequestError("INTERNAL", t.api.unknown, res.status);
  }
  return json as T;
}

/** Fayl (masalan chek rasmi) — sessiya bilan; xato bo'lsa ApiRequestError */
export async function apiBlob(path: string): Promise<Blob> {
  const headers: Record<string, string> = {};
  const role = getDevRole();
  if (role) headers[DEV_ROLE_HEADER] = role;
  let res: Response;
  try {
    res = await fetch(`${BASE}${path}`, { credentials: "include", headers });
  } catch {
    throw new ApiRequestError("NETWORK", t.api.network, 0);
  }
  if (!res.ok) {
    const parsed = ApiErrorSchema.safeParse(await res.json().catch(() => null));
    throw parsed.success
      ? new ApiRequestError(parsed.data.error.code, parsed.data.error.message, res.status)
      : new ApiRequestError("INTERNAL", t.api.unknown, res.status);
  }
  return res.blob();
}

/**
 * Ma'lumot yuklash: loading / error / data + reload. Dev rol o'zgarsa qayta yuklanadi.
 * path bo'sh bo'lsa — so'rov yuborilmaydi (shartli yuklash).
 */
export function useApi<T>(path: string) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<ApiRequestError | null>(null);
  const [loading, setLoading] = useState(true);

  const reload = useCallback(async () => {
    if (!path) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      setData(await api<T>(path));
    } catch (e) {
      setError(
        e instanceof ApiRequestError ? e : new ApiRequestError("INTERNAL", t.api.unknown, 0),
      );
      setData(null);
    } finally {
      setLoading(false);
    }
  }, [path]);

  useEffect(() => {
    void reload();
    const on = () => void reload();
    window.addEventListener("role-change", on);
    return () => window.removeEventListener("role-change", on);
  }, [reload]);

  return { data, error, loading, reload, setData };
}
