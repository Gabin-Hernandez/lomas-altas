"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import type PocketBase from "pocketbase";
import {
  clientRefreshSession,
  clientSignIn,
  clientSignOut,
  hasClientSession,
  hasEditorialRole,
  isAdminUser,
  isClientSessionValidated,
  isEditorUser,
  subscribeToLogoutBroadcast,
  type ClientSessionSnapshot,
} from "@/lib/admin/client-auth";
import type { LoginCredentials, ServiceResult } from "@/lib/admin/types";
import {
  getBrowserPocketBase,
  isBrowserContext,
} from "@/lib/pocketbase/client";

const FOCUS_REVALIDATE_COOLDOWN_MS = 30_000;

export interface AdminAuthContextValue extends ClientSessionSnapshot {
  hasSession: boolean;
  isAdmin: boolean;
  isEditor: boolean;
  hasEditorialAccess: boolean;
  /** True when the last transition to `unauthenticated` was an explicit logout. */
  signedOutManually: boolean;
  signIn: (credentials: LoginCredentials) => Promise<ServiceResult<ClientSessionSnapshot>>;
  signOut: () => void;
  refreshSession: () => Promise<ClientSessionSnapshot>;
}

const INITIAL_SNAPSHOT: ClientSessionSnapshot = {
  status: "hydrating",
  user: null,
  expiresAt: null,
  isValidated: false,
  errorMessage: null,
};

const AdminAuthContext = createContext<AdminAuthContextValue | null>(null);

interface AdminAuthProviderProps {
  children: ReactNode;
  /** Optional custom PocketBase instance (useful for isolated tests). */
  client?: PocketBase;
}

/**
 * Centralized client-side authentication provider for the upcoming static CMS.
 *
 * Lifecycle:
 * - Starts in `"hydrating"` to prevent private UI flashes or premature redirects.
 * - Validates any existing `sessionStorage` token via single-flight `authRefresh()`.
 * - Revalidates calmly on tab visibility/focus (minimum 30s cooldown, no aggressive polling).
 * - Synchronizes logout across tabs via `BroadcastChannel`.
 */
export function AdminAuthProvider({ children, client }: AdminAuthProviderProps) {
  const [snapshot, setSnapshot] = useState<ClientSessionSnapshot>(INITIAL_SNAPSHOT);
  const [signedOutManually, setSignedOutManually] = useState(false);
  const lastValidatedAtRef = useRef<number>(0);
  const mountedRef = useRef<boolean>(true);

  const getClientSafe = useCallback((): PocketBase | null => {
    if (client) return client;
    if (!isBrowserContext()) return null;
    try {
      return getBrowserPocketBase();
    } catch {
      return null;
    }
  }, [client]);

  const refreshSession = useCallback(async (): Promise<ClientSessionSnapshot> => {
    const pb = getClientSafe();
    if (!pb) {
      const next: ClientSessionSnapshot = {
        status: "connection_error",
        user: null,
        expiresAt: null,
        isValidated: false,
        errorMessage:
          "Falta configurar NEXT_PUBLIC_POCKETBASE_URL para conectar con PocketBase.",
      };
      if (mountedRef.current) setSnapshot(next);
      return next;
    }

    if (pb.authStore.token && mountedRef.current) {
      setSnapshot((prev) =>
        prev.status === "authenticated"
          ? prev
          : { ...prev, status: "validating", errorMessage: null }
      );
    }

    const result = await clientRefreshSession(pb);
    if (result.status === "authenticated") {
      lastValidatedAtRef.current = Date.now();
    }

    if (mountedRef.current) {
      setSnapshot(result);
    }
    return result;
  }, [getClientSafe]);

  const signIn = useCallback(
    async (
      credentials: LoginCredentials
    ): Promise<ServiceResult<ClientSessionSnapshot>> => {
      const pb = getClientSafe();
      const result = await clientSignIn(credentials, pb ?? undefined);
      if (result.ok && mountedRef.current) {
        lastValidatedAtRef.current = Date.now();
        setSignedOutManually(false);
        setSnapshot(result.data);
      }
      return result;
    },
    [getClientSafe]
  );

  const signOut = useCallback(() => {
    const pb = getClientSafe();
    const next = clientSignOut(pb ?? undefined);
    lastValidatedAtRef.current = 0;
    if (mountedRef.current) {
      setSignedOutManually(true);
      setSnapshot(next);
    }
  }, [getClientSafe]);

  // Initial hydration + authStore synchronization + cross-tab logout listener
  useEffect(() => {
    mountedRef.current = true;
    const pb = getClientSafe();

    if (!pb) {
      queueMicrotask(() => {
        if (!mountedRef.current) return;
        setSnapshot({
          status: "connection_error",
          user: null,
          expiresAt: null,
          isValidated: false,
          errorMessage:
            "Falta configurar NEXT_PUBLIC_POCKETBASE_URL para conectar con PocketBase.",
        });
      });
      return () => {
        mountedRef.current = false;
      };
    }

    const initTimer = queueMicrotask(() => {
      void refreshSession();
    });
    void initTimer;

    const unsubscribeStore = pb.authStore.onChange((token) => {
      if (!mountedRef.current) return;
      if (!token) {
        setSnapshot((prev) =>
          prev.status === "expired"
            ? prev
            : {
                status: "unauthenticated",
                user: null,
                expiresAt: null,
                isValidated: false,
                errorMessage: null,
              }
        );
      }
    });

    const unsubscribeBroadcast = subscribeToLogoutBroadcast(() => {
      pb.authStore.clear();
      lastValidatedAtRef.current = 0;
      if (mountedRef.current) {
        setSignedOutManually(true);
        setSnapshot({
          status: "unauthenticated",
          user: null,
          expiresAt: null,
          isValidated: false,
          errorMessage: null,
        });
      }
    });

    return () => {
      mountedRef.current = false;
      unsubscribeStore();
      unsubscribeBroadcast();
    };
  }, [getClientSafe, refreshSession]);

  // Calm revalidation when returning focus to the tab (min 30s cooldown)
  useEffect(() => {
    if (!isBrowserContext()) return;

    const handleReturnToTab = () => {
      if (typeof document !== "undefined" && document.visibilityState === "hidden") {
        return;
      }
      const pb = getClientSafe();
      if (!pb || !pb.authStore.token) return;

      const elapsed = Date.now() - lastValidatedAtRef.current;
      if (elapsed < FOCUS_REVALIDATE_COOLDOWN_MS) return;

      void refreshSession();
    };

    document.addEventListener("visibilitychange", handleReturnToTab);
    window.addEventListener("focus", handleReturnToTab);

    return () => {
      document.removeEventListener("visibilitychange", handleReturnToTab);
      window.removeEventListener("focus", handleReturnToTab);
    };
  }, [getClientSafe, refreshSession]);

  const value = useMemo<AdminAuthContextValue>(
    () => ({
      ...snapshot,
      hasSession: hasClientSession(snapshot),
      isValidated: isClientSessionValidated(snapshot),
      isAdmin: isAdminUser(snapshot.user),
      isEditor: isEditorUser(snapshot.user),
      hasEditorialAccess: hasEditorialRole(snapshot.user),
      signedOutManually,
      signIn,
      signOut,
      refreshSession,
    }),
    [snapshot, signedOutManually, signIn, signOut, refreshSession]
  );

  return (
    <AdminAuthContext.Provider value={value}>
      {children}
    </AdminAuthContext.Provider>
  );
}

export function useAdminAuth(): AdminAuthContextValue {
  const ctx = useContext(AdminAuthContext);
  if (!ctx) {
    throw new Error("useAdminAuth debe utilizarse dentro de <AdminAuthProvider>.");
  }
  return ctx;
}
