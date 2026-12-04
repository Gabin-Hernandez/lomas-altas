"use client";

import { useEffect, useState, type FormEvent } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { AlertCircle, Eye, EyeOff, Loader2, Lock } from "lucide-react";
import { useAdminAuth } from "@/components/admin/AdminAuthProvider";
import { validateLoginCredentials } from "@/lib/admin/auth";
import { sanitizeClientAdminRedirectPath } from "@/lib/admin/client-auth";
import type { LoginCredentials } from "@/lib/admin/types";

interface LoginFormProps {
  nextPath?: string;
  sessionExpired?: boolean;
}

const LABEL_CLASS =
  "font-sans text-[11px] font-semibold uppercase tracking-[0.16em] text-[#5c4a2c]";

const INPUT_CLASS =
  "mt-1.5 w-full rounded-sm border border-forest/30 bg-cream/60 px-3.5 py-2.5 font-sans text-sm text-forest placeholder:text-[#5c4a2c]/60 transition-colors focus:border-forest focus:bg-white focus:outline-none focus:ring-2 focus:ring-gold-dark/40 aria-[invalid=true]:border-clay";

export default function LoginForm({
  nextPath,
  sessionExpired = false,
}: LoginFormProps) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { status, errorMessage: providerError, signIn } = useAdminAuth();

  const resolvedNext = sanitizeClientAdminRedirectPath(
    searchParams.get("next") ?? nextPath
  );
  const resolvedExpired =
    sessionExpired ||
    searchParams.get("reason") === "expired" ||
    status === "expired";

  const [credentials, setCredentials] = useState<LoginCredentials>({
    email: "",
    password: "",
  });
  const [touched, setTouched] = useState<{ email?: boolean; password?: boolean }>({});
  const [submitted, setSubmitted] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  useEffect(() => {
    if (status === "authenticated") {
      router.replace(resolvedNext);
    }
  }, [status, resolvedNext, router]);

  const errors = validateLoginCredentials(credentials);
  const emailError = touched.email || submitted ? errors.email : undefined;
  const passwordError = touched.password || submitted ? errors.password : undefined;

  const isCheckingSession = status === "hydrating" || status === "validating";
  const displayedError =
    authError ??
    (status === "connection_error"
      ? providerError
      : resolvedExpired
      ? providerError ?? "Tu sesión ha expirado. Inicia sesión nuevamente."
      : null);

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (loading || isCheckingSession) return;

    setSubmitted(true);
    setAuthError(null);

    if (errors.email || errors.password) {
      return;
    }

    setLoading(true);
    const result = await signIn(credentials);

    if (!result.ok) {
      setLoading(false);
      setAuthError(result.message);
      return;
    }

    router.replace(resolvedNext);
  };

  return (
    <form
      noValidate
      onSubmit={handleSubmit}
      className="form-lomas space-y-5"
      aria-label="Inicio de sesión administrativo"
    >
      {displayedError && (
        <div
          role="alert"
          className="flex items-start gap-2.5 rounded-sm border border-clay/30 bg-clay/[0.06] px-4 py-3 text-xs leading-relaxed text-clay"
        >
          <AlertCircle aria-hidden className="mt-0.5 size-4 shrink-0" />
          <div>
            <p className="font-semibold">
              {status === "connection_error" && !authError
                ? "Error de conexión"
                : "No se pudo iniciar sesión"}
            </p>
            <p className="mt-0.5">{displayedError}</p>
          </div>
        </div>
      )}

      <div>
        <label htmlFor="admin-email" className={LABEL_CLASS}>
          Correo electrónico <span className="text-clay">*</span>
        </label>
        <input
          id="admin-email"
          name="email"
          type="email"
          autoComplete="email"
          inputMode="email"
          value={credentials.email}
          placeholder="nombre@lomasaltas.mx"
          aria-invalid={Boolean(emailError)}
          aria-describedby={emailError ? "admin-email-error" : undefined}
          onChange={(e) => setCredentials((prev) => ({ ...prev, email: e.target.value }))}
          onBlur={() => setTouched((prev) => ({ ...prev, email: true }))}
          className={INPUT_CLASS}
        />
        {emailError && (
          <p id="admin-email-error" className="mt-1.5 flex items-center gap-1.5 text-xs text-clay">
            <AlertCircle aria-hidden className="size-3.5 shrink-0" />
            {emailError}
          </p>
        )}
      </div>

      <div>
        <label htmlFor="admin-password" className={LABEL_CLASS}>
          Contraseña <span className="text-clay">*</span>
        </label>
        <div className="relative mt-1.5">
          <input
            id="admin-password"
            name="password"
            type={showPassword ? "text" : "password"}
            autoComplete="current-password"
            value={credentials.password}
            placeholder="••••••••"
            aria-invalid={Boolean(passwordError)}
            aria-describedby={passwordError ? "admin-password-error" : undefined}
            onChange={(e) => setCredentials((prev) => ({ ...prev, password: e.target.value }))}
            onBlur={() => setTouched((prev) => ({ ...prev, password: true }))}
            className="w-full rounded-sm border border-forest/30 bg-cream/60 px-3.5 py-2.5 pr-10 font-sans text-sm text-forest placeholder:text-[#5c4a2c]/60 transition-colors focus:border-forest focus:bg-white focus:outline-none focus:ring-2 focus:ring-gold-dark/40 aria-[invalid=true]:border-clay"
          />
          <button
            type="button"
            onClick={() => setShowPassword((prev) => !prev)}
            aria-label={showPassword ? "Ocultar contraseña" : "Mostrar contraseña"}
            className="absolute inset-y-0 right-0 flex items-center px-3 text-[#5c4a2c]/70 hover:transform-none hover:text-forest"
          >
            {showPassword ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
          </button>
        </div>
        {passwordError && (
          <p id="admin-password-error" className="mt-1.5 flex items-center gap-1.5 text-xs text-clay">
            <AlertCircle aria-hidden className="size-3.5 shrink-0" />
            {passwordError}
          </p>
        )}
      </div>

      <button
        type="submit"
        disabled={loading || isCheckingSession}
        aria-disabled={loading || isCheckingSession}
        className="flex w-full items-center justify-center gap-2 rounded-sm bg-forest px-4 py-3 font-sans text-xs font-semibold uppercase tracking-[0.18em] text-cream transition-colors hover:bg-forest-dark focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-gold-dark disabled:cursor-not-allowed disabled:opacity-60"
      >
        {loading || isCheckingSession ? (
          <>
            <Loader2 aria-hidden className="size-4 animate-spin" />
            <span>Verificando…</span>
          </>
        ) : (
          <>
            <Lock aria-hidden className="size-3.5" />
            <span>Iniciar sesión</span>
          </>
        )}
      </button>
    </form>
  );
}
