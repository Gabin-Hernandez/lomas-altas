import type PocketBase from "pocketbase";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { hasPermission } from "@/lib/admin/permissions";
import type { AdminPermission, AdminRole, AdminUser } from "@/lib/admin/types";
import {
  createServerPocketBase,
  mapPocketBaseUserToAdminUser,
} from "@/lib/pocketbase/server";

export const AUTH_COOKIE_NAME = "pb_auth";

const DEFAULT_COOKIE_MAX_AGE_SECONDS = 60 * 60 * 24; // 24h fallback if JWT exp unavailable

export interface ServerSessionResult {
  status: "authenticated" | "unauthenticated";
  user: AdminUser | null;
  pb: PocketBase | null;
  refreshedToken: string | null;
  expiresAt: string | null;
  expired: boolean;
}

/**
 * Prevents open redirects by allowing only internal `/admin/*` paths
 * (excluding `/admin/login` to prevent redirect loops).
 */
export function sanitizeAdminRedirectPath(raw: string | null | undefined): string {
  if (!raw || typeof raw !== "string") return "/admin/dashboard";
  const trimmed = raw.trim();
  if (
    !trimmed.startsWith("/admin/") ||
    trimmed.startsWith("//") ||
    trimmed.includes("://") ||
    trimmed.includes("\\") ||
    trimmed === "/admin/login" ||
    trimmed.startsWith("/admin/login?")
  ) {
    return "/admin/dashboard";
  }
  return trimmed;
}

/**
 * Verifies same-origin for cookie-authenticated state-changing requests (CSRF defense).
 */
export function assertSameOrigin(request: Request): boolean {
  const origin = request.headers.get("origin");
  const referer = request.headers.get("referer");
  const host = request.headers.get("x-forwarded-host") ?? request.headers.get("host");

  if (!host) return false;

  const source = origin ?? referer;
  if (!source) {
    // Allow non-browser server/test clients only when Sec-Fetch-Site is absent or same-origin
    const fetchSite = request.headers.get("sec-fetch-site");
    return !fetchSite || fetchSite === "same-origin" || fetchSite === "none";
  }

  try {
    const parsed = new URL(source);
    return parsed.host === host;
  } catch {
    return false;
  }
}

/**
 * Reads the JWT `exp` claim solely to align cookie `maxAge` with token expiration.
 * Never used to trust claims — PocketBase `authRefresh()` validates the signature.
 */
function extractJwtExp(token: string): number | null {
  try {
    const parts = token.split(".");
    if (parts.length !== 3) return null;
    const payloadJson = Buffer.from(parts[1], "base64url").toString("utf8");
    const payload = JSON.parse(payloadJson) as { exp?: unknown };
    return typeof payload.exp === "number" ? payload.exp : null;
  } catch {
    return null;
  }
}

export function buildSessionCookieOptions(token?: string) {
  let maxAge = DEFAULT_COOKIE_MAX_AGE_SECONDS;
  if (token) {
    const exp = extractJwtExp(token);
    if (exp) {
      const remaining = Math.floor(exp - Date.now() / 1000);
      maxAge = Math.max(0, remaining);
    }
  }

  return {
    name: AUTH_COOKIE_NAME,
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax" as const,
    path: "/",
    maxAge,
  };
}

export function buildClearedCookieOptions() {
  return {
    name: AUTH_COOKIE_NAME,
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax" as const,
    path: "/",
    maxAge: 0,
  };
}

/**
 * Reads and cryptographically validates the current user session against PocketBase
 * using a fresh per-request client instance.
 */
export async function getServerSession(): Promise<ServerSessionResult> {
  const cookieStore = await cookies();
  const token = cookieStore.get(AUTH_COOKIE_NAME)?.value?.trim();

  if (!token) {
    return {
      status: "unauthenticated",
      user: null,
      pb: null,
      refreshedToken: null,
      expiresAt: null,
      expired: false,
    };
  }

  const pb = createServerPocketBase();
  pb.authStore.save(token, null);

  if (!pb.authStore.isValid) {
    return {
      status: "unauthenticated",
      user: null,
      pb: null,
      refreshedToken: null,
      expiresAt: null,
      expired: true,
    };
  }

  try {
    const authData = await pb.collection("users").authRefresh();
    const user = mapPocketBaseUserToAdminUser(authData.record);

    if (!user) {
      return {
        status: "unauthenticated",
        user: null,
        pb: null,
        refreshedToken: null,
        expiresAt: null,
        expired: false,
      };
    }

    const exp = extractJwtExp(authData.token);
    return {
      status: "authenticated",
      user,
      pb,
      refreshedToken: authData.token,
      expiresAt: exp ? new Date(exp * 1000).toISOString() : null,
      expired: false,
    };
  } catch {
    return {
      status: "unauthenticated",
      user: null,
      pb: null,
      refreshedToken: null,
      expiresAt: null,
      expired: true,
    };
  }
}

/**
 * Server Component / Layout guard: verifies authenticated editorial session and
 * optional permission, redirecting to `/admin/login` on failure.
 */
export async function requireAdminSession(options?: {
  permission?: AdminPermission;
  roles?: readonly AdminRole[];
  nextPath?: string;
}): Promise<AdminUser> {
  const session = await getServerSession();

  if (session.status !== "authenticated" || !session.user) {
    const params = new URLSearchParams();
    if (options?.nextPath) {
      const safeNext = sanitizeAdminRedirectPath(options.nextPath);
      if (safeNext !== "/admin/dashboard") {
        params.set("next", safeNext);
      }
    }
    if (session.expired) {
      params.set("reason", "expired");
    }
    const qs = params.toString();
    redirect(qs ? `/admin/login?${qs}` : "/admin/login");
  }

  if (options?.roles && !options.roles.includes(session.user.role)) {
    redirect("/admin/dashboard?error=forbidden");
  }

  if (options?.permission && !hasPermission(session.user, options.permission)) {
    redirect("/admin/dashboard?error=forbidden");
  }

  return session.user;
}

/** Demands `admin` role in Server Components / Layouts. */
export async function requireAdminRole(nextPath?: string): Promise<AdminUser> {
  return requireAdminSession({ roles: ["admin"], nextPath });
}

/** Demands `admin` or `editor` role in Server Components / Layouts. */
export async function requireEditorialRole(nextPath?: string): Promise<AdminUser> {
  return requireAdminSession({ roles: ["admin", "editor"], nextPath });
}

export type ApiAuthResult =
  | { ok: true; user: AdminUser; pb: PocketBase; refreshedToken: string | null }
  | { ok: false; status: 401 | 403; message: string };

/**
 * Route Handler / Server Action authorization guard.
 * Validates session against PocketBase and enforces role/permission on the server.
 */
export async function authorizeApiRequest(options?: {
  permission?: AdminPermission;
  roles?: readonly AdminRole[];
}): Promise<ApiAuthResult> {
  const session = await getServerSession();

  if (session.status !== "authenticated" || !session.user || !session.pb) {
    return {
      ok: false,
      status: 401,
      message: session.expired
        ? "Tu sesión ha expirado. Inicia sesión nuevamente."
        : "Debes iniciar sesión para realizar esta operación.",
    };
  }

  if (options?.roles && !options.roles.includes(session.user.role)) {
    return {
      ok: false,
      status: 403,
      message: "No tienes permisos suficientes para realizar esta operación.",
    };
  }

  if (options?.permission && !hasPermission(session.user, options.permission)) {
    return {
      ok: false,
      status: 403,
      message: "No tienes permisos suficientes para realizar esta operación.",
    };
  }

  return {
    ok: true,
    user: session.user,
    pb: session.pb,
    refreshedToken: session.refreshedToken,
  };
}
