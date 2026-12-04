import PocketBase, { type RecordModel } from "pocketbase";
import { ADMIN_ROLES, type AdminRole, type AdminUser } from "@/lib/admin/types";

/**
 * Server-only PocketBase client factory.
 *
 * Always creates a fresh `PocketBase` instance per request so `authStore` is
 * never shared across concurrent SSR requests or users.
 */

function assertServerContext(): void {
  if (typeof window !== "undefined") {
    throw new Error("PocketBase server client cannot be used in browser code.");
  }
}

export function getPocketBaseUrl(): string {
  assertServerContext();
  const raw =
    process.env.POCKETBASE_URL?.trim() ||
    process.env.NEXT_PUBLIC_POCKETBASE_URL?.trim();
  if (!raw) {
    throw new Error(
      "Missing POCKETBASE_URL (or NEXT_PUBLIC_POCKETBASE_URL) environment variable. Configure PocketBase URL in server environment."
    );
  }
  let parsed: URL;
  try {
    parsed = new URL(raw);
  } catch {
    throw new Error(`Invalid PocketBase URL: "${raw}"`);
  }
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    throw new Error(`Invalid PocketBase URL protocol: "${parsed.protocol}"`);
  }
  return raw.replace(/\/+$/, "");
}

export function createServerPocketBase(): PocketBase {
  assertServerContext();
  const pb = new PocketBase(getPocketBaseUrl());
  pb.autoCancellation(false);
  return pb;
}

export function isValidAdminRole(value: unknown): value is AdminRole {
  return typeof value === "string" && (ADMIN_ROLES as readonly string[]).includes(value);
}

/**
 * Maps a PocketBase `users` record into our strongly-typed `AdminUser`.
 * Returns `null` if the record lacks a valid editorial role (`admin` | `editor`).
 */
export function mapPocketBaseUserToAdminUser(record: RecordModel | null | undefined): AdminUser | null {
  if (!record || typeof record.id !== "string" || typeof record.email !== "string") {
    return null;
  }

  const role = record.role;
  if (!isValidAdminRole(role)) {
    return null;
  }

  const name =
    typeof record.name === "string" && record.name.trim().length > 0
      ? record.name.trim()
      : record.email;

  const avatar =
    typeof record.avatar === "string" && record.avatar.trim().length > 0
      ? `${getPocketBaseUrl()}/api/files/${record.collectionId}/${record.id}/${encodeURIComponent(record.avatar)}`
      : undefined;

  return {
    id: record.id,
    name,
    email: record.email,
    role,
    ...(avatar ? { avatarUrl: avatar } : {}),
  };
}
