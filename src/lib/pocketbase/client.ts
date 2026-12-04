import PocketBase, { type AuthRecord, type BaseAuthStore } from "pocketbase";
import { ADMIN_ROLES, type AdminRole, type AdminUser } from "@/lib/admin/types";
import { SessionAuthStore } from "@/lib/pocketbase/session-auth-store";

/**
 * Browser-only PocketBase client infrastructure.
 *
 * Strictly separated from `src/lib/pocketbase/server.ts`:
 * - Never imports `next/headers`, `cookies()`, or any server-only module.
 * - Uses only the public `NEXT_PUBLIC_POCKETBASE_URL` environment variable.
 * - Never falls back silently to `localhost`.
 * - Never embeds or exposes privileged `_superusers` credentials.
 */

export class PocketBaseConfigError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "PocketBaseConfigError";
  }
}

export function isBrowserContext(): boolean {
  return typeof window !== "undefined";
}

function normalizeAndValidateUrl(raw: string | undefined): string {
  const trimmed = raw?.trim() ?? "";
  if (!trimmed) {
    throw new PocketBaseConfigError(
      "Falta configurar NEXT_PUBLIC_POCKETBASE_URL para conectar el panel administrativo con PocketBase."
    );
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new PocketBaseConfigError(
      "NEXT_PUBLIC_POCKETBASE_URL no tiene un formato de URL válido."
    );
  }

  if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
    throw new PocketBaseConfigError(
      "NEXT_PUBLIC_POCKETBASE_URL debe utilizar el protocolo http:// o https://."
    );
  }

  return trimmed.replace(/\/+$/, "");
}

/**
 * Reads and validates `NEXT_PUBLIC_POCKETBASE_URL` without any fallback to localhost.
 */
export function getPublicPocketBaseUrl(): string {
  return normalizeAndValidateUrl(process.env.NEXT_PUBLIC_POCKETBASE_URL);
}

/**
 * Creates a PocketBase client configured with `SessionAuthStore` (or a custom store).
 * Intended for browser usage and isolated testing.
 */
export function createBrowserPocketBase(
  baseUrl?: string,
  authStore?: BaseAuthStore
): PocketBase {
  const resolvedUrl =
    baseUrl !== undefined
      ? normalizeAndValidateUrl(baseUrl)
      : getPublicPocketBaseUrl();
  const store = authStore ?? new SessionAuthStore();
  const pb = new PocketBase(resolvedUrl, store);
  pb.autoCancellation(false);
  return pb;
}

let browserSingleton: PocketBase | null = null;
let browserSingletonUrl: string | null = null;

/**
 * Returns the reusable singleton PocketBase client for the browser.
 * Throws if invoked outside a browser environment or if `NEXT_PUBLIC_POCKETBASE_URL` is missing.
 */
export function getBrowserPocketBase(): PocketBase {
  if (!isBrowserContext()) {
    throw new Error(
      "getBrowserPocketBase() solo puede ejecutarse en el navegador."
    );
  }

  const url = getPublicPocketBaseUrl();
  if (!browserSingleton || browserSingletonUrl !== url) {
    browserSingleton = createBrowserPocketBase(url, new SessionAuthStore());
    browserSingletonUrl = url;
  }

  return browserSingleton;
}

/**
 * Resets the browser singleton instance (for test isolation only).
 */
export function resetBrowserPocketBaseSingleton(): void {
  browserSingleton = null;
  browserSingletonUrl = null;
}

export function isValidEditorialRole(value: unknown): value is AdminRole {
  return (
    typeof value === "string" &&
    (ADMIN_ROLES as readonly string[]).includes(value)
  );
}

/**
 * Maps a PocketBase `users` AuthRecord into a strongly-typed `AdminUser`.
 * Returns `null` if the record lacks a valid editorial role (`admin` | `editor`).
 */
export function mapBrowserPocketBaseUserToAdminUser(
  record: AuthRecord | null | undefined,
  baseUrl?: string
): AdminUser | null {
  if (
    !record ||
    typeof record.id !== "string" ||
    typeof record.email !== "string"
  ) {
    return null;
  }

  if (!isValidEditorialRole(record.role)) {
    return null;
  }

  const name =
    typeof record.name === "string" && record.name.trim().length > 0
      ? record.name.trim()
      : record.email;

  let avatarUrl: string | undefined;
  if (
    typeof record.avatar === "string" &&
    record.avatar.trim().length > 0 &&
    typeof record.collectionId === "string" &&
    record.collectionId.trim().length > 0
  ) {
    const resolvedBase = baseUrl ? baseUrl.replace(/\/+$/, "") : "";
    if (resolvedBase) {
      avatarUrl = `${resolvedBase}/api/files/${record.collectionId}/${record.id}/${encodeURIComponent(record.avatar)}`;
    }
  }

  return {
    id: record.id,
    name,
    email: record.email,
    role: record.role,
    ...(avatarUrl ? { avatarUrl } : {}),
  };
}
