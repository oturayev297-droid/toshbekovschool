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

const BASE = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:4000";
export const DEV_ROLE_SWITCH = process.env.NODE_ENV !== "production";
const ROLE_KEY = "dev-role";

/** Dev "rolni almashtirish": tanlangan rol (productionda doim null) */
export function getDevRole(): Role | null {
  if (!DEV_ROLE_SWITCH || typeof window === "undefined") return null;
  const parsed = RoleSchema.safeParse(window.localStorage.getItem(ROLE_KEY) ?? "direktor");
  return parsed.success ? parsed.data : "direktor";
}
export function setDevRole(role: Role) {
  window.localStorage.setItem(ROLE_KEY, role);
  window.dispatchEvent(new Event("dev-role-change"));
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

/** Ma'lumot yuklash: loading / error / data + reload. Dev rol o'zgarsa qayta yuklanadi. */
export function useApi<T>(path: string) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<ApiRequestError | null>(null);
  const [loading, setLoading] = useState(true);

  const reload = useCallback(async () => {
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
    window.addEventListener("dev-role-change", on);
    return () => window.removeEventListener("dev-role-change", on);
  }, [reload]);

  return { data, error, loading, reload, setData };
}
