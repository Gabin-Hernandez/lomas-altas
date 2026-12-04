"use client";

import { useEffect, type ReactNode } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { AlertTriangle, Loader2, RefreshCw } from "lucide-react";
import { useAdminAuth } from "@/components/admin/AdminAuthProvider";
import AdminShell from "@/components/admin/AdminShell";
import { sanitizeClientAdminRedirectPath } from "@/lib/admin/client-auth";

interface AdminAuthGuardProps {
  children: ReactNode;
}

/**
 * Client-side navigation guard for `/admin/(panel)/*`.
 *
 * - Never flashes private content while `hydrating` or `validating`.
 * - Redirects unauthenticated or expired sessions to `/admin/login`.
 * - Displays an informative recovery state on temporary `connection_error`
 *   without clearing a potentially valid session.
 *
 * Security note: This guard protects UI and navigation only.
 * Authoritative access control is enforced by PocketBase collection rules.
 */
export default function AdminAuthGuard({ children }: AdminAuthGuardProps) {
  const { status, user, errorMessage, signedOutManually, refreshSession } = useAdminAuth();
  const router = useRouter();
  const pathname = usePathname() ?? "/admin/dashboard";

  useEffect(() => {
    if (status !== "unauthenticated" && status !== "expired") {
      return;
    }

    const params = new URLSearchParams();
    if (!signedOutManually) {
      const search = typeof window !== "undefined" ? window.location.search : "";
      const currentFull = `${pathname}${search}`;
      const safeNext = sanitizeClientAdminRedirectPath(currentFull);
      if (safeNext !== "/admin/dashboard" && safeNext !== "/admin/dashboard/") {
        params.set("next", safeNext);
      }
    }
    if (status === "expired") {
      params.set("reason", "expired");
    }
    const qs = params.toString();
    router.replace(qs ? `/admin/login?${qs}` : "/admin/login");
  }, [status, signedOutManually, pathname, router]);

  if (status === "hydrating" || status === "validating") {
    return (
      <div className="flex min-h-screen items-center justify-center bg-cream px-4">
        <div className="flex flex-col items-center gap-3 text-center">
          <Loader2 aria-hidden className="size-7 animate-spin text-forest" />
          <p className="font-sans text-xs font-medium uppercase tracking-[0.18em] text-[#5c4a2c]">
            Verificando sesión editorial…
          </p>
        </div>
      </div>
    );
  }

  if (status === "connection_error") {
    return (
      <div className="flex min-h-screen items-center justify-center bg-cream px-4">
        <div className="w-full max-w-md rounded-sm border border-forest/15 bg-white p-6 text-center shadow-md">
          <span className="mx-auto inline-flex rounded-sm bg-gold-light/35 p-3 text-forest">
            <AlertTriangle aria-hidden className="size-6 text-gold-dark" />
          </span>
          <h1 className="mt-4 font-serif text-2xl font-medium text-forest">
            No se pudo conectar con PocketBase
          </h1>
          <p className="mt-2 font-sans text-xs leading-relaxed text-[#5c4a2c]">
            {errorMessage ??
              "Ocurrió un problema temporal de conexión al validar tu sesión. Tu sesión local no fue cerrada."}
          </p>
          <div className="mt-5 flex flex-wrap items-center justify-center gap-3">
            <button
              type="button"
              onClick={() => void refreshSession()}
              className="inline-flex items-center gap-2 rounded-sm bg-forest px-4 py-2.5 font-sans text-xs font-semibold uppercase tracking-[0.14em] text-cream transition-colors hover:bg-forest-dark"
            >
              <RefreshCw aria-hidden className="size-3.5" />
              Reintentar
            </button>
            <Link
              href="/admin/login"
              className="inline-flex items-center rounded-sm border border-forest/25 px-4 py-2.5 font-sans text-xs font-medium text-forest hover:bg-cream"
            >
              Ir al inicio de sesión
            </Link>
          </div>
        </div>
      </div>
    );
  }

  if (status !== "authenticated" || !user) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-cream px-4">
        <div className="flex flex-col items-center gap-3 text-center">
          <Loader2 aria-hidden className="size-6 animate-spin text-forest" />
          <p className="font-sans text-xs text-[#5c4a2c]">
            Redirigiendo al inicio de sesión…
          </p>
        </div>
      </div>
    );
  }

  return <AdminShell user={user}>{children}</AdminShell>;
}
