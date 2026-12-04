import type {
  AdminPermission,
  AdminUser,
  AuthSession,
  LoginCredentials,
  ServiceResult,
} from "./types";

/**
 * Authentication service contract.
 *
 * UI components call this interface, which communicates exclusively with
 * Next.js server Route Handlers (`/api/admin/auth/*`) backed by PocketBase
 * and HttpOnly cookies. Tokens are never exposed to browser JavaScript.
 */
export interface AuthService {
  signIn(credentials: LoginCredentials): Promise<ServiceResult<AuthSession>>;
  signOut(): Promise<ServiceResult<void>>;
  getSession(): Promise<AuthSession>;
  getCurrentUser(): Promise<AdminUser | null>;
}

export interface RouteGuardResult {
  allowed: boolean;
  reason?: "unconfigured" | "unauthenticated" | "forbidden";
  redirectTo?: string;
}

export interface RouteGuard {
  checkAccess(requiredPermissions?: readonly AdminPermission[]): Promise<RouteGuardResult>;
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[a-zA-Z]{2,}$/;

export function validateLoginCredentials(
  credentials: LoginCredentials
): Partial<Record<keyof LoginCredentials, string>> {
  const errors: Partial<Record<keyof LoginCredentials, string>> = {};
  const email = credentials.email.trim();

  if (!email) {
    errors.email = "Ingresa tu correo electrónico.";
  } else if (!EMAIL_RE.test(email)) {
    errors.email = "Ingresa un correo electrónico válido. Ejemplo: admin@lomasaltas.mx";
  }

  if (!credentials.password) {
    errors.password = "Ingresa tu contraseña.";
  } else if (credentials.password.length < 8) {
    errors.password = "La contraseña debe tener al menos 8 caracteres.";
  }

  return errors;
}

export const pocketbaseAuthService: AuthService = {
  async signIn(credentials) {
    try {
      const response = await fetch("/api/admin/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify({
          email: credentials.email.trim(),
          password: credentials.password,
        }),
      });

      const payload = (await response.json().catch(() => null)) as
        | ServiceResult<AuthSession>
        | null;

      if (!response.ok || !payload || !payload.ok) {
        return {
          ok: false,
          code: payload && !payload.ok ? payload.code : "UNAUTHORIZED",
          message:
            payload && !payload.ok
              ? payload.message
              : "Correo electrónico o contraseña incorrectos.",
        };
      }

      return payload;
    } catch {
      return {
        ok: false,
        code: "UNKNOWN_ERROR",
        message: "No se pudo conectar con el servidor. Verifica tu conexión e intenta nuevamente.",
      };
    }
  },

  async signOut() {
    try {
      const response = await fetch("/api/admin/auth/logout", {
        method: "POST",
        credentials: "same-origin",
      });

      if (!response.ok) {
        return {
          ok: false,
          code: "UNKNOWN_ERROR",
          message: "No se pudo cerrar la sesión. Intenta nuevamente.",
        };
      }

      return { ok: true, data: undefined };
    } catch {
      return {
        ok: false,
        code: "UNKNOWN_ERROR",
        message: "Error de red al cerrar la sesión.",
      };
    }
  },

  async getSession() {
    try {
      const response = await fetch("/api/admin/auth/session", {
        method: "GET",
        credentials: "same-origin",
        cache: "no-store",
      });
      if (!response.ok) {
        return { status: "unauthenticated", user: null, expiresAt: null };
      }
      const data = (await response.json()) as AuthSession;
      return data;
    } catch {
      return { status: "unauthenticated", user: null, expiresAt: null };
    }
  },

  async getCurrentUser() {
    const session = await this.getSession();
    return session.user;
  },
};

/** Active auth adapter connected to Next.js server routes + PocketBase HttpOnly sessions. */
export const authService: AuthService = pocketbaseAuthService;
