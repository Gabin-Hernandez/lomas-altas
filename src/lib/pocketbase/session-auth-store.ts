import { BaseAuthStore, type AuthRecord } from "pocketbase";

const DEFAULT_STORAGE_KEY = "lomas_pb_auth";

interface StoredAuthPayload {
  token: string;
  record: AuthRecord;
}

const ALLOWED_RECORD_KEYS = [
  "id",
  "collectionId",
  "collectionName",
  "email",
  "name",
  "role",
  "avatar",
  "verified",
  "created",
  "updated",
] as const;

function sanitizeAuthRecord(record: AuthRecord): AuthRecord {
  if (!record || typeof record !== "object") {
    return null;
  }

  const sanitized: Record<string, unknown> = {};
  for (const key of ALLOWED_RECORD_KEYS) {
    if (key in record && record[key] !== undefined) {
      sanitized[key] = record[key];
    }
  }

  if (typeof sanitized.id !== "string" || sanitized.id.length === 0) {
    return null;
  }

  return sanitized as AuthRecord;
}

function getSafeSessionStorage(): Storage | null {
  if (typeof window === "undefined") {
    return null;
  }
  try {
    return window.sessionStorage ?? null;
  } catch {
    return null;
  }
}

/**
 * Custom PocketBase `BaseAuthStore` backed by `window.sessionStorage`.
 *
 * Behavior:
 * - Persists across page reloads within the same browser tab.
 * - Cleared automatically by the browser when the tab is closed.
 * - Falls back gracefully to in-memory storage when `window` or `sessionStorage`
 *   is unavailable or blocked (e.g., SSR, private mode restrictions).
 * - Automatically purges malformed/corrupt JSON entries.
 * - Never writes to `localStorage` and never stores passwords.
 *
 * Security note:
 * `sessionStorage` reduces cross-session persistence compared to `localStorage`,
 * but it does NOT protect the JWT against an active XSS vulnerability in the same origin.
 */
export class SessionAuthStore extends BaseAuthStore {
  private readonly storageKey: string;
  private memoryFallback: StoredAuthPayload | null = null;

  constructor(storageKey = DEFAULT_STORAGE_KEY) {
    super();
    this.storageKey = storageKey;
    const initial = this.readStorage();
    if (initial) {
      this.baseToken = initial.token;
      this.baseModel = initial.record;
    }
  }

  override get token(): string {
    const stored = this.readStorage();
    return stored ? stored.token : this.baseToken;
  }

  override get record(): AuthRecord {
    const stored = this.readStorage();
    return stored ? stored.record : this.baseModel;
  }

  override save(token: string, record?: AuthRecord): void {
    const cleanToken = typeof token === "string" ? token : "";
    const cleanRecord = sanitizeAuthRecord(record ?? null);
    this.writeStorage({ token: cleanToken, record: cleanRecord });
    super.save(cleanToken, cleanRecord);
  }

  override clear(): void {
    this.removeStorage();
    super.clear();
  }

  private readStorage(): StoredAuthPayload | null {
    const storage = getSafeSessionStorage();
    if (!storage) {
      return this.memoryFallback;
    }

    let raw: string | null = null;
    try {
      raw = storage.getItem(this.storageKey);
    } catch {
      return this.memoryFallback;
    }

    if (!raw) {
      return null;
    }

    try {
      const parsed = JSON.parse(raw) as Partial<StoredAuthPayload> | null;
      if (
        !parsed ||
        typeof parsed !== "object" ||
        typeof parsed.token !== "string"
      ) {
        this.removeStorage();
        return null;
      }

      const record =
        parsed.record === null || parsed.record === undefined
          ? null
          : sanitizeAuthRecord(parsed.record);

      return { token: parsed.token, record };
    } catch {
      // Corrupt data in sessionStorage — purge cleanly
      this.removeStorage();
      return null;
    }
  }

  private writeStorage(payload: StoredAuthPayload): void {
    this.memoryFallback = payload;
    const storage = getSafeSessionStorage();
    if (!storage) {
      return;
    }

    try {
      storage.setItem(this.storageKey, JSON.stringify(payload));
    } catch {
      // Quota exceeded or storage blocked — keep in-memory fallback without throwing
    }
  }

  private removeStorage(): void {
    this.memoryFallback = null;
    const storage = getSafeSessionStorage();
    if (!storage) {
      return;
    }

    try {
      storage.removeItem(this.storageKey);
    } catch {
      // Ignore storage access errors on clear
    }
  }
}
