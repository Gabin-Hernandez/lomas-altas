import type { AdminPermission, AdminRole, AdminUser } from "./types";

/**
 * Centralized role-to-permission matrix prepared for future authorization.
 *
 * IMPORTANT:
 * Real authorization is NOT active yet. When authentication and persistence
 * are integrated, every permission check MUST be enforced on the server
 * (Route Handlers, Server Actions, and/or middleware), never solely in the UI.
 */

export const ROLE_LABELS: Record<AdminRole, string> = {
  admin: "Administrador",
  editor: "Editor",
};

export const ROLE_DESCRIPTIONS: Record<AdminRole, string> = {
  admin: "Acceso completo al panel administrativo y gestión integral de artículos.",
  editor: "Creación y edición de artículos según los permisos que se definan.",
};

export const ROLE_PERMISSIONS: Record<AdminRole, readonly AdminPermission[]> = {
  admin: [
    "admin:access",
    "articles:read",
    "articles:create",
    "articles:update",
    "articles:publish",
    "articles:unpublish",
    "articles:delete",
  ],
  editor: [
    "admin:access",
    "articles:read",
    "articles:create",
    "articles:update",
  ],
};

export function getPermissionsForRole(role: AdminRole): readonly AdminPermission[] {
  return ROLE_PERMISSIONS[role];
}

export function hasPermission(
  user: Pick<AdminUser, "role"> | null | undefined,
  permission: AdminPermission
): boolean {
  if (!user) return false;
  return ROLE_PERMISSIONS[user.role].includes(permission);
}

export function hasAnyPermission(
  user: Pick<AdminUser, "role"> | null | undefined,
  permissions: readonly AdminPermission[]
): boolean {
  if (!user) return false;
  const granted = ROLE_PERMISSIONS[user.role];
  return permissions.some((permission) => granted.includes(permission));
}

export function hasAllPermissions(
  user: Pick<AdminUser, "role"> | null | undefined,
  permissions: readonly AdminPermission[]
): boolean {
  if (!user) return false;
  const granted = ROLE_PERMISSIONS[user.role];
  return permissions.every((permission) => granted.includes(permission));
}
