import type { Article, PaginatedResult } from "@/lib/admin/types";
import {
  pbGetPublishedArticleBySlug,
  pbGetPublishedArticles,
  pbGetPublishedCategories,
  pbGetPublishedSlugs,
  pbGetRelatedPublishedArticles,
} from "@/lib/pocketbase/articles";

/**
 * Public read-only blog service connected to PocketBase.
 *
 * Reuses the shared `Article` domain model from `src/lib/admin/types.ts`
 * without duplicating types. Queries run without authentication and
 * strictly return only published articles with a valid `publishedAt`.
 */

export interface PublicArticlesQuery {
  page?: number;
  pageSize?: number;
  category?: string;
}

export interface PublicBlogService {
  getPublishedArticles(query?: PublicArticlesQuery): Promise<PaginatedResult<Article>>;
  getPublishedArticleBySlug(slug: string): Promise<Article | null>;
  getRelatedArticles(article: Article, limit?: number): Promise<Article[]>;
  getPublishedSlugs(): Promise<string[]>;
  getPublishedCategories(): Promise<string[]>;
}

/** Single publication gate: drafts and unscheduled articles are never public. */
export function isPubliclyPublished(article: Article): boolean {
  return article.status === "published" && Boolean(article.publishedAt);
}

export function formatBlogDate(isoDate: string | null): string {
  if (!isoDate) return "";
  const normalized = isoDate.length === 10 ? `${isoDate}T12:00:00.000Z` : isoDate;
  const date = new Date(normalized);
  if (Number.isNaN(date.getTime())) return isoDate;
  return new Intl.DateTimeFormat("es-MX", {
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  }).format(date);
}

export function estimateReadingTimeMinutes(content: string): number {
  const words = content.trim().split(/\s+/).filter(Boolean).length;
  return Math.max(1, Math.round(words / 200));
}

export const pocketbasePublicBlogService: PublicBlogService = {
  getPublishedArticles(query = {}) {
    return pbGetPublishedArticles(query);
  },
  getPublishedArticleBySlug(slug) {
    return pbGetPublishedArticleBySlug(slug);
  },
  getRelatedArticles(article, limit = 3) {
    return pbGetRelatedPublishedArticles(article, limit);
  },
  getPublishedSlugs() {
    return pbGetPublishedSlugs();
  },
  getPublishedCategories() {
    return pbGetPublishedCategories();
  },
};

export const publicBlogService: PublicBlogService = pocketbasePublicBlogService;
