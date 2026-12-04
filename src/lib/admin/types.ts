/**
 * Domain types and service contracts for the Lomas Altas blog administration module.
 *
 * Designed to stay completely decoupled from any specific database, ORM,
 * or authentication provider until infrastructure decisions are made.
 */

export const ARTICLE_STATUSES = ["draft", "published"] as const;
export type ArticleStatus = (typeof ARTICLE_STATUSES)[number];

export const ARTICLE_STATUS_LABELS: Record<ArticleStatus, string> = {
  draft: "Borrador",
  published: "Publicado",
};

export const ARTICLE_CATEGORIES = [
  "Arquitectura",
  "Vida en Lomas Verdes",
  "Interiorismo",
  "Inversión inmobiliaria",
  "Amenidades y comunidad",
  "Avance de obra",
] as const;

export type ArticleCategory = (typeof ARTICLE_CATEGORIES)[number] | (string & {});

/**
 * Declares how `Article.content` is encoded so the model can evolve from plain
 * text to Markdown or rich HTML/MDX without changing the core schema.
 */
export type ArticleContentFormat = "plain" | "markdown" | "html";

export interface ArticleSeoMetadata {
  /** Optional custom <title> for search engines (falls back to `article.title`). */
  title?: string;
  /** Optional custom meta description (falls back to `article.excerpt`). */
  description?: string;
}

export interface Article {
  id: string;
  title: string;
  slug: string;
  excerpt: string;
  content: string;
  /** Optional encoding hint for future rich editorial rendering. */
  contentFormat?: ArticleContentFormat;
  featuredImage: string;
  featuredImageAlt?: string;
  category: ArticleCategory;
  /** Prepared for future tag-based taxonomy and filtering. */
  tags?: string[];
  author: string;
  /** ISO date string (YYYY-MM-DD) when scheduled/published, or null for unscheduled drafts. */
  publishedAt: string | null;
  status: ArticleStatus;
  /** Optional SEO overrides for the future public blog. */
  seo?: ArticleSeoMetadata;
  /** ISO timestamp strings */
  createdAt: string;
  updatedAt: string;
}

export interface ArticleFormInput {
  title: string;
  slug: string;
  excerpt: string;
  content: string;
  contentFormat?: ArticleContentFormat;
  featuredImage: string;
  featuredImageAlt: string;
  category: string;
  tags?: string[];
  author: string;
  publishedAt: string;
  status: ArticleStatus;
  seoTitle: string;
  seoDescription: string;
}

export interface ArticleListQuery {
  search?: string;
  status?: ArticleStatus | "all";
  category?: string | "all";
  tag?: string;
  page?: number;
  pageSize?: number;
}

export interface PaginatedResult<T> {
  items: T[];
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
}

export interface ArticleDashboardMetrics {
  total: number;
  published: number;
  drafts: number;
  recentlyUpdated: Article[];
}

export type ServiceErrorCode =
  | "AUTH_NOT_CONFIGURED"
  | "PERSISTENCE_NOT_CONFIGURED"
  | "VALIDATION_ERROR"
  | "UNAUTHORIZED"
  | "FORBIDDEN"
  | "NOT_FOUND"
  | "UNKNOWN_ERROR";

export type ServiceResult<T> =
  | { ok: true; data: T }
  | { ok: false; code: ServiceErrorCode; message: string };

/** Roles prepared for future server- and client-side authorization. */
export const ADMIN_ROLES = ["admin", "editor"] as const;
export type AdminRole = (typeof ADMIN_ROLES)[number];

export const ADMIN_PERMISSIONS = [
  "admin:access",
  "articles:read",
  "articles:create",
  "articles:update",
  "articles:publish",
  "articles:unpublish",
  "articles:delete",
] as const;
export type AdminPermission = (typeof ADMIN_PERMISSIONS)[number];

export interface AdminUser {
  id: string;
  name: string;
  email: string;
  role: AdminRole;
  avatarUrl?: string;
}

export type AuthSessionStatus =
  | "unconfigured"
  | "loading"
  | "authenticated"
  | "unauthenticated";

export interface AuthSession {
  status: AuthSessionStatus;
  user: AdminUser | null;
  expiresAt?: string | null;
}

export interface LoginCredentials {
  email: string;
  password: string;
}
