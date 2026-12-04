import type { ArticleStatus } from "@/lib/admin/types";
import { getBrowserPocketBase } from "@/lib/pocketbase/client";

export type BlogRevalidationAction = "publish" | "update" | "unpublish" | "delete";

export interface BlogRevalidationPayload {
  action: BlogRevalidationAction;
  articleId?: string;
  slug?: string;
  previousSlug?: string;
}

export interface BlogRevalidationResult {
  ok: boolean;
  revalidatedPaths?: string[];
  message?: string;
  status?: number;
}

const REVALIDATE_ENDPOINT = "/internal/revalidate-blog/";

/**
 * Determines whether a CMS save operation affects the public blog and builds
 * the minimal revalidation payload. Returns `null` when a draft remains a draft
 * (no unnecessary revalidation).
 */
export function buildRevalidationPayloadAfterSave(params: {
  mode: "create" | "edit";
  articleId: string;
  previousStatus: ArticleStatus | null;
  nextStatus: ArticleStatus;
  previousSlug?: string;
  nextSlug: string;
}): BlogRevalidationPayload | null {
  const { mode, articleId, previousStatus, nextStatus, previousSlug, nextSlug } = params;
  const normalizedNextSlug = nextSlug.trim().toLowerCase();
  const normalizedPrevSlug = previousSlug?.trim().toLowerCase() || undefined;

  if (mode === "create") {
    if (nextStatus !== "published") return null;
    return {
      action: "publish",
      articleId,
      slug: normalizedNextSlug,
    };
  }

  const wasPublished = previousStatus === "published";
  const isPublished = nextStatus === "published";

  // Draft edited and still draft -> never touches public blog
  if (!wasPublished && !isPublished) {
    return null;
  }

  const slugChanged = Boolean(normalizedPrevSlug && normalizedPrevSlug !== normalizedNextSlug);

  if (!wasPublished && isPublished) {
    return {
      action: "publish",
      articleId,
      slug: normalizedNextSlug,
      ...(slugChanged ? { previousSlug: normalizedPrevSlug } : {}),
    };
  }

  if (wasPublished && !isPublished) {
    return {
      action: "unpublish",
      articleId,
      slug: normalizedNextSlug,
      ...(slugChanged ? { previousSlug: normalizedPrevSlug } : {}),
    };
  }

  // Published article edited while staying published
  return {
    action: "update",
    articleId,
    slug: normalizedNextSlug,
    ...(slugChanged ? { previousSlug: normalizedPrevSlug } : {}),
  };
}

/**
 * Determines whether deleting an article affects the public blog.
 */
export function buildRevalidationPayloadAfterDelete(params: {
  articleId: string;
  status: ArticleStatus;
  slug: string;
}): BlogRevalidationPayload | null {
  if (params.status !== "published") return null;
  return {
    action: "delete",
    articleId: params.articleId,
    slug: params.slug.trim().toLowerCase(),
  };
}

/**
 * Requests immediate on-demand revalidation of the public blog from the browser
 * CMS using the administrator's active PocketBase Bearer token (no shared secret
 * is ever embedded in client code).
 */
export async function requestBlogRevalidation(
  payload: BlogRevalidationPayload
): Promise<BlogRevalidationResult> {
  let token = "";
  try {
    const pb = getBrowserPocketBase();
    token = pb.authStore.token?.trim() ?? "";
  } catch {
    return {
      ok: false,
      message: "No se pudo leer la sesión editorial para solicitar la actualización pública.",
    };
  }

  if (!token) {
    return {
      ok: false,
      status: 401,
      message: "Tu sesión editorial expiró antes de solicitar la actualización pública.",
    };
  }

  try {
    const response = await fetch(REVALIDATE_ENDPOINT, {
      method: "POST",
      credentials: "same-origin",
      cache: "no-store",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify(payload),
    });

    const data = (await response.json().catch(() => null)) as {
      ok?: boolean;
      revalidatedPaths?: string[];
      message?: string;
    } | null;

    if (!response.ok || !data?.ok) {
      return {
        ok: false,
        status: response.status,
        message:
          data?.message ||
          `El servidor devolvió HTTP ${response.status} al actualizar el blog público.`,
      };
    }

    return {
      ok: true,
      revalidatedPaths: Array.isArray(data.revalidatedPaths) ? data.revalidatedPaths : [],
    };
  } catch {
    return {
      ok: false,
      message: "No se pudo conectar con el servidor para actualizar el blog público.",
    };
  }
}
