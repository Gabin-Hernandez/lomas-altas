import PocketBase, {
  ClientResponseError,
  getTokenPayload,
  isTokenExpired,
} from "pocketbase";
import { validateLoginCredentials } from "@/lib/admin/auth";
import type {
  AdminUser,
  LoginCredentials,
  ServiceResult,
} from "@/lib/admin/types";
import {
  getBrowserPocketBase,
  mapBrowserPocketBaseUserToAdminUser,
  PocketBaseConfigError,
} from "@/lib/pocketbase/client";

/**
 * Client-side PocketBase authentication & editorial authorization utilities.
 *
 * Security notes:
 * - Client-side role checks control UI visibility and navigation ONLY.
 *   Authoritative permission enforcement ALWAYS belongs to PocketBase collection rules.
 * - `clientSignOut()` clears browser storage and notifies other tabs via `BroadcastChannel`,
 *   but does NOT revoke the JWT on the PocketBase server (stateless JWTs remain valid until
 *   expiration unless the user's `tokenKey` is rotated or the user is deleted/demoted).
 * - `authRefresh()` issues a new JWT while the current token is still valid; reducing token TTL
 *   alone does not stop an attacker with an already-stolen valid JWT from refreshing it.
 */

export const AUTH_BROADCAST_CHANNEL_NAME = "lomas_altas_admin_auth";

export type ClientAuthStatus =
  | "hydrating"
  | "validating"
  | "authenticated"
  | "unauthenticated"
  | "expired"
  | "connection_error";

export interface ClientSessionSnapshot {
  status: ClientAuthStatus;
  user: AdminUser | null;
  expiresAt: string | null;
  /** True only after PocketBase `authRefresh()` or `authWithPassword()` confirmed the session. */
  isValidated: boolean;
  errorMessage: string | null;
}

const GENERIC_INVALID_CREDENTIALS_MESSAGE =
  "Correo electrónico o contraseña incorrectos.";
const NON_EDITORIAL_ROLE_MESSAGE =
  "Tu cuenta no tiene permisos editoriales para acceder al panel.";
const CONNECTION_ERROR_MESSAGE =
  "No se pudo conectar con PocketBase. Verifica tu conexión e intenta nuevamente.";
const SESSION_EXPIRED_MESSAGE =
  "Tu sesión ha expirado o fue revocada. Inicia sesión nuevamente.";
const ROLE_REVOKED_MESSAGE =
  "Tus permisos editoriales ya no están activos. Contacta a un administrador.";

/** Single-flight registry preventing concurrent duplicate `authRefresh()` calls per client. */
const inFlightRefreshMap = new WeakMap<PocketBase, Promise<ClientSessionSnapshot>>();

function extractExpiresAt(token: string): string | null {
  if (!token) return null;
  try {
    const payload = getTokenPayload(token);
    if (typeof payload?.exp === "number" && Number.isFinite(payload.exp)) {
      return new Date(payload.exp * 1000).toISOString();
    }
    return null;
  } catch {
    return null;
  }
}

function isNetworkOrTransientError(err: unknown): boolean {
  if (err instanceof ClientResponseError) {
    // status === 0 indicates fetch/network error or aborted request in PocketBase SDK
    return err.status === 0 || err.status >= 502;
  }
  if (err instanceof TypeError) {
    return true;
  }
  return false;
}

function getHttpStatus(err: unknown): number | null {
  if (err instanceof ClientResponseError) {
    return err.status;
  }
  if (
    err &&
    typeof err === "object" &&
    "status" in err &&
    typeof (err as { status?: unknown }).status === "number"
  ) {
    return (err as { status: number }).status;
  }
  return null;
}

function resolveClient(pb?: PocketBase): PocketBase {
  return pb ?? getBrowserPocketBase();
}

/**
 * Broadcasts a logout event to other open tabs if `BroadcastChannel` is supported.
 * Gracefully no-ops in unsupported or restricted environments.
 */
export function broadcastLogout(): void {
  if (typeof BroadcastChannel === "undefined") {
    return;
  }
  try {
    const channel = new BroadcastChannel(AUTH_BROADCAST_CHANNEL_NAME);
    channel.postMessage({ type: "logout", at: Date.now() });
    channel.close();
  } catch {
    // Ignore BroadcastChannel errors (e.g. opaque origin or browser restriction)
  }
}

/**
 * Subscribes to logout broadcasts from other tabs.
 * Returns a cleanup function; safely no-ops if `BroadcastChannel` is unavailable.
 */
export function subscribeToLogoutBroadcast(onLogout: () => void): () => void {
  if (typeof BroadcastChannel === "undefined") {
    return () => {};
  }

  let channel: BroadcastChannel | null = null;
  try {
    channel = new BroadcastChannel(AUTH_BROADCAST_CHANNEL_NAME);
    channel.onmessage = (event: MessageEvent) => {
      if (event.data && typeof event.data === "object" && event.data.type === "logout") {
        onLogout();
      }
    };
  } catch {
    return () => {};
  }

  return () => {
    try {
      channel?.close();
    } catch {
      // Ignore close errors
    }
  };
}

/**
 * Authenticates an editorial user directly against PocketBase `users` collection.
 * Rejects users without an editorial role (`admin` | `editor`) and clears the store.
 */
export async function clientSignIn(
  credentials: LoginCredentials,
  pb?: PocketBase
): Promise<ServiceResult<ClientSessionSnapshot>> {
  const email = credentials.email.trim();
  const password = credentials.password;

  const validationErrors = validateLoginCredentials({ email, password });
  if (validationErrors.email || validationErrors.password) {
    return {
      ok: false,
      code: "VALIDATION_ERROR",
      message:
        validationErrors.email ??
        validationErrors.password ??
        "Credenciales inválidas.",
    };
  }

  let client: PocketBase;
  try {
    client = resolveClient(pb);
  } catch (err) {
    return {
      ok: false,
      code: "AUTH_NOT_CONFIGURED",
      message:
        err instanceof PocketBaseConfigError
          ? err.message
          : "El cliente de autenticación no está configurado.",
    };
  }

  try {
    const authData = await client
      .collection("users")
      .authWithPassword(email, password);

    const user = mapBrowserPocketBaseUserToAdminUser(
      authData.record,
      client.baseURL
    );

    if (!user) {
      client.authStore.clear();
      return {
        ok: false,
        code: "FORBIDDEN",
        message: NON_EDITORIAL_ROLE_MESSAGE,
      };
    }

    return {
      ok: true,
      data: {
        status: "authenticated",
        user,
        expiresAt: extractExpiresAt(authData.token),
        isValidated: true,
        errorMessage: null,
      },
    };
  } catch (err) {
    client.authStore.clear();

    if (isNetworkOrTransientError(err)) {
      return {
        ok: false,
        code: "UNKNOWN_ERROR",
        message: CONNECTION_ERROR_MESSAGE,
      };
    }

    const status = getHttpStatus(err);
    if (status === 400 || status === 401 || status === 403) {
      return {
        ok: false,
        code: "UNAUTHORIZED",
        message: GENERIC_INVALID_CREDENTIALS_MESSAGE,
      };
    }

    return {
      ok: false,
      code: "UNKNOWN_ERROR",
      message: CONNECTION_ERROR_MESSAGE,
    };
  }
}

/**
 * Clears the local PocketBase `authStore` and notifies other tabs via `BroadcastChannel`.
 * Note: this does NOT revoke the JWT on the PocketBase server.
 */
export function clientSignOut(pb?: PocketBase): ClientSessionSnapshot {
  try {
    const client = resolveClient(pb);
    client.authStore.clear();
  } catch {
    // Even if client is unconfigured or outside browser, logout must not throw
  }

  broadcastLogout();

  return {
    status: "unauthenticated",
    user: null,
    expiresAt: null,
    isValidated: false,
    errorMessage: null,
  };
}

/**
 * Validates and refreshes the current client session against PocketBase using `authRefresh()`.
 *
 * - Deduplicates concurrent calls per PocketBase client instance (single-flight).
 * - Never trusts the role cached in `sessionStorage`; always re-checks the role returned by PocketBase.
 * - Clears the store on confirmed expiration, revocation, user deletion, or role demotion.
 * - Preserves the stored token and reports `connection_error` on transient network outages.
 */
export async function clientRefreshSession(
  pb?: PocketBase
): Promise<ClientSessionSnapshot> {
  let client: PocketBase;
  try {
    client = resolveClient(pb);
  } catch (err) {
    return {
      status: "connection_error",
      user: null,
      expiresAt: null,
      isValidated: false,
      errorMessage:
        err instanceof PocketBaseConfigError
          ? err.message
          : "El cliente de autenticación no está configurado.",
    };
  }

  const existingPromise = inFlightRefreshMap.get(client);
  if (existingPromise) {
    return existingPromise;
  }

  const run = (async (): Promise<ClientSessionSnapshot> => {
    const token = client.authStore.token;
    if (!token) {
      return {
        status: "unauthenticated",
        user: null,
        expiresAt: null,
        isValidated: false,
        errorMessage: null,
      };
    }

    if (isTokenExpired(token)) {
      client.authStore.clear();
      return {
        status: "expired",
        user: null,
        expiresAt: null,
        isValidated: false,
        errorMessage: SESSION_EXPIRED_MESSAGE,
      };
    }

    try {
      const authData = await client.collection("users").authRefresh();
      const user = mapBrowserPocketBaseUserToAdminUser(
        authData.record,
        client.baseURL
      );

      if (!user) {
        client.authStore.clear();
        return {
          status: "expired",
          user: null,
          expiresAt: null,
          isValidated: false,
          errorMessage: ROLE_REVOKED_MESSAGE,
        };
      }

      return {
        status: "authenticated",
        user,
        expiresAt: extractExpiresAt(authData.token),
        isValidated: true,
        errorMessage: null,
      };
    } catch (err) {
      if (isNetworkOrTransientError(err)) {
        // Temporary network outage: do NOT confuse with confirmed revocation or bad password
        return {
          status: "connection_error",
          user: null,
          expiresAt: extractExpiresAt(token),
          isValidated: false,
          errorMessage: CONNECTION_ERROR_MESSAGE,
        };
      }

      const status = getHttpStatus(err);
      if (status === 401 || status === 403 || status === 404) {
        client.authStore.clear();
        return {
          status: "expired",
          user: null,
          expiresAt: null,
          isValidated: false,
          errorMessage: SESSION_EXPIRED_MESSAGE,
        };
      }

      return {
        status: "connection_error",
        user: null,
        expiresAt: extractExpiresAt(token),
        isValidated: false,
        errorMessage: CONNECTION_ERROR_MESSAGE,
      };
    }
  })();

  inFlightRefreshMap.set(client, run);
  try {
    return await run;
  } finally {
    if (inFlightRefreshMap.get(client) === run) {
      inFlightRefreshMap.delete(client);
    }
  }
}

// =============================================================================
// Client Authorization Utilities (UI/Navigation ONLY — PocketBase enforces security)
// =============================================================================

export function hasClientSession(
  snapshot: Pick<ClientSessionSnapshot, "status" | "user">
): boolean {
  return snapshot.status === "authenticated" && snapshot.user !== null;
}

export function isClientSessionValidated(
  snapshot: Pick<ClientSessionSnapshot, "status" | "user" | "isValidated">
): boolean {
  return (
    snapshot.status === "authenticated" &&
    snapshot.isValidated &&
    snapshot.user !== null
  );
}

export function isAdminUser(
  user: Pick<AdminUser, "role"> | null | undefined
): boolean {
  return user?.role === "admin";
}

export function isEditorUser(
  user: Pick<AdminUser, "role"> | null | undefined
): boolean {
  return user?.role === "editor";
}

export function hasEditorialRole(
  user: Pick<AdminUser, "role"> | null | undefined
): boolean {
  return user?.role === "admin" || user?.role === "editor";
}

/**
 * Browser-safe redirect sanitizer: allows only internal `/admin/*` paths
 * (excluding `/admin/login` to prevent redirect loops).
 */
export function sanitizeClientAdminRedirectPath(
  raw: string | null | undefined
): string {
  if (!raw || typeof raw !== "string") return "/admin/dashboard";
  const trimmed = raw.trim();
  const normalized = trimmed.replace(/\/+(?=\?|$)/, "");
  if (
    !trimmed.startsWith("/admin/") ||
    trimmed.startsWith("//") ||
    trimmed.includes("://") ||
    trimmed.includes("\\") ||
    normalized === "/admin/login" ||
    normalized.startsWith("/admin/login?")
  ) {
    return "/admin/dashboard";
  }
  return trimmed;
}
