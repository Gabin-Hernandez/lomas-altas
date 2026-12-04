import type PocketBase from "pocketbase";
import type { ClientResponseError, RecordModel } from "pocketbase";
import { createServerPocketBase, getPocketBaseUrl } from "@/lib/pocketbase/server";
import type {
  AdminUser,
  Article,
  ArticleContentFormat,
  ArticleDashboardMetrics,
  ArticleFormInput,
  ArticleListQuery,
  ArticleStatus,
  PaginatedResult,
  ServiceResult,
} from "@/lib/admin/types";

export const ALLOWED_ARTICLE_IMAGE_MIME_TYPES = [
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/avif",
] as const;

export const MAX_ARTICLE_IMAGE_BYTES = 5 * 1024 * 1024; // 5 MB

const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}(?:[T\s]\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?(?:Z|[+-]\d{2}:\d{2})?)?$/;
const SLUG_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

export function isValidIsoPublishedDate(value: string): boolean {
  if (!ISO_DATE_RE.test(value)) return false;
  const normalized = value.length === 10 ? `${value}T12:00:00.000Z` : value.replace(" ", "T");
  const date = new Date(normalized);
  if (Number.isNaN(date.getTime())) return false;
  // Guard against calendar rollovers like 2026-02-31
  const [year, month, day] = value.slice(0, 10).split("-").map(Number);
  return (
    date.getUTCFullYear() === year &&
    date.getUTCMonth() + 1 === month &&
    date.getUTCDate() === day
  );
}

function toPocketBaseDate(value: string | null | undefined): string {
  const trimmed = (value ?? "").trim();
  if (!trimmed) return "";
  if (trimmed.length === 10) {
    return `${trimmed} 12:00:00.000Z`;
  }
  return trimmed.replace("T", " ");
}

function fromPocketBaseDate(value: unknown): string | null {
  if (typeof value !== "string" || !value.trim()) return null;
  return value.trim().slice(0, 10);
}

function normalizeContentFormat(value: unknown): ArticleContentFormat {
  if (value === "markdown" || value === "html" || value === "plain") {
    return value;
  }
  return "plain";
}

function normalizeStatus(value: unknown): ArticleStatus {
  return value === "published" ? "published" : "draft";
}

function normalizeTags(value: unknown): string[] | undefined {
  if (!Array.isArray(value)) return undefined;
  const clean = value.filter((item): item is string => typeof item === "string" && item.trim().length > 0);
  return clean.length > 0 ? clean : undefined;
}

export function mapPocketBaseRecordToArticle(record: RecordModel): Article {
  const filename = typeof record.featuredImage === "string" ? record.featuredImage.trim() : "";
  const featuredImage = filename
    ? `${getPocketBaseUrl()}/api/files/${record.collectionId}/${record.id}/${encodeURIComponent(filename)}`
    : "";

  const seoTitle = typeof record.seoTitle === "string" && record.seoTitle.trim() ? record.seoTitle.trim() : undefined;
  const seoDescription =
    typeof record.seoDescription === "string" && record.seoDescription.trim()
      ? record.seoDescription.trim()
      : undefined;

  return {
    id: record.id,
    title: typeof record.title === "string" ? record.title : "",
    slug: typeof record.slug === "string" ? record.slug : "",
    excerpt: typeof record.excerpt === "string" ? record.excerpt : "",
    content: typeof record.content === "string" ? record.content : "",
    contentFormat: normalizeContentFormat(record.contentFormat),
    featuredImage,
    featuredImageAlt:
      typeof record.featuredImageAlt === "string" && record.featuredImageAlt.trim()
        ? record.featuredImageAlt.trim()
        : undefined,
    category: typeof record.category === "string" ? record.category : "",
    tags: normalizeTags(record.tags),
    author: typeof record.authorName === "string" ? record.authorName : "",
    publishedAt: fromPocketBaseDate(record.publishedAt),
    status: normalizeStatus(record.status),
    ...(seoTitle || seoDescription ? { seo: { title: seoTitle, description: seoDescription } } : {}),
    createdAt: typeof record.created === "string" ? record.created : "",
    updatedAt: typeof record.updated === "string" ? record.updated : "",
  };
}

function mapPocketBaseError<T>(err: unknown, fallbackMessage: string): ServiceResult<T> {
  const pbErr = err as ClientResponseError | undefined;
  const status = typeof pbErr?.status === "number" ? pbErr.status : 500;
  const fieldErrors = (pbErr?.response?.data ?? {}) as Record<string, { code?: string; message?: string }>;

  if (fieldErrors.slug?.code === "validation_not_unique") {
    return {
      ok: false,
      code: "VALIDATION_ERROR",
      message: "Ya existe un artículo con ese slug. Elige una URL amigable diferente.",
    };
  }

  if (fieldErrors.featuredImage) {
    return {
      ok: false,
      code: "VALIDATION_ERROR",
      message:
        "La imagen destacada no es válida. Solo se admiten JPEG, PNG, WebP o AVIF de hasta 5 MB.",
    };
  }

  if (status === 401) {
    return {
      ok: false,
      code: "UNAUTHORIZED",
      message: "Tu sesión ha expirado. Inicia sesión nuevamente.",
    };
  }

  if (status === 403) {
    return {
      ok: false,
      code: "FORBIDDEN",
      message: "No tienes permisos para realizar esta operación.",
    };
  }

  if (status === 404) {
    return {
      ok: false,
      code: "NOT_FOUND",
      message: "El artículo no existe o no tienes permisos para modificarlo.",
    };
  }

  if (status === 400) {
    return {
      ok: false,
      code: "VALIDATION_ERROR",
      message: "Revisa los datos enviados. Algunos campos obligatorios o formatos no son válidos.",
    };
  }

  return {
    ok: false,
    code: "UNKNOWN_ERROR",
    message: fallbackMessage,
  };
}

export function validateUploadedImage(file: File): string | null {
  if (file.size === 0) return "El archivo de imagen está vacío.";
  if (file.size > MAX_ARTICLE_IMAGE_BYTES) {
    return "La imagen supera el límite máximo de 5 MB.";
  }
  if (
    !(ALLOWED_ARTICLE_IMAGE_MIME_TYPES as readonly string[]).includes(file.type)
  ) {
    return "Formato de imagen no permitido. Usa JPEG, PNG, WebP o AVIF (SVG no permitido).";
  }
  return null;
}

function validateServerArticlePayload(
  input: Partial<Omit<ArticleFormInput, "publishedAt">> & { publishedAt?: string | null },
  isCreate: boolean,
  existingContext?: { status: ArticleStatus; publishedAt: string }
): string | null {
  if (isCreate || input.title !== undefined) {
    if (!input.title || input.title.trim().length < 5) {
      return "El título debe tener al menos 5 caracteres.";
    }
  }

  if (isCreate || input.slug !== undefined) {
    const slug = (input.slug ?? "").trim();
    if (!slug || !SLUG_RE.test(slug)) {
      return "El slug debe contener solo letras minúsculas, números y guiones.";
    }
  }

  if (isCreate || input.excerpt !== undefined) {
    const excerpt = (input.excerpt ?? "").trim();
    if (excerpt.length < 15 || excerpt.length > 320) {
      return "El extracto debe tener entre 15 y 320 caracteres.";
    }
  }

  if (isCreate || input.content !== undefined) {
    if (!input.content || input.content.trim().length < 40) {
      return "El contenido del artículo debe tener al menos 40 caracteres.";
    }
  }

  const effectiveStatus: ArticleStatus = input.status ?? existingContext?.status ?? "draft";
  const effectivePublishedAt: string =
    input.publishedAt !== undefined
      ? (input.publishedAt ?? "").trim()
      : existingContext?.publishedAt ?? "";

  if (effectivePublishedAt !== "") {
    if (!isValidIsoPublishedDate(effectivePublishedAt)) {
      return "La fecha de publicación debe tener un formato ISO válido (AAAA-MM-DD).";
    }
  }

  if (effectiveStatus === "published" && !effectivePublishedAt) {
    return "Para publicar o mantener publicado el artículo debes indicar una fecha de publicación válida.";
  }

  if (input.seoTitle && input.seoTitle.trim().length > 70) {
    return "El título SEO no debe superar los 70 caracteres.";
  }

  if (input.seoDescription && input.seoDescription.trim().length > 170) {
    return "La descripción SEO no debe superar los 170 caracteres.";
  }

  return null;
}

// =============================================================================
// PUBLIC READ-ONLY OPERATIONS (No authentication, published + valid date ONLY)
// =============================================================================

export async function pbGetPublishedArticles(query?: {
  page?: number;
  pageSize?: number;
  category?: string;
}): Promise<PaginatedResult<Article>> {
  const page = Math.max(1, query?.page ?? 1);
  const pageSize = Math.max(1, Math.min(50, query?.pageSize ?? 12));

  try {
    const pb = createServerPocketBase();
    const category = query?.category?.trim();
    const filter =
      category && category !== "all"
        ? pb.filter('status = "published" && publishedAt != "" && category = {:category}', {
            category,
          })
        : 'status = "published" && publishedAt != ""';

    const list = await pb.collection("articles").getList(page, pageSize, {
      filter,
      sort: "-publishedAt",
    });

    return {
      items: list.items.map(mapPocketBaseRecordToArticle),
      total: list.totalItems,
      page: list.page,
      pageSize: list.perPage,
      totalPages: Math.max(1, list.totalPages),
    };
  } catch {
    return { items: [], total: 0, page, pageSize, totalPages: 1 };
  }
}

export async function pbGetPublishedArticleBySlug(slug: string): Promise<Article | null> {
  const normalized = slug.trim().toLowerCase();
  if (!normalized) return null;

  try {
    const pb = createServerPocketBase();
    const filter = pb.filter(
      'slug = {:slug} && status = "published" && publishedAt != ""',
      { slug: normalized }
    );
    const record = await pb.collection("articles").getFirstListItem(filter);
    return mapPocketBaseRecordToArticle(record);
  } catch {
    return null;
  }
}

export async function pbGetRelatedPublishedArticles(
  article: Article,
  limit = 3
): Promise<Article[]> {
  try {
    const pb = createServerPocketBase();
    const filter = pb.filter(
      'id != {:id} && status = "published" && publishedAt != ""',
      { id: article.id }
    );
    const list = await pb.collection("articles").getList(1, 20, {
      filter,
      sort: "-publishedAt",
    });

    const mapped = list.items.map(mapPocketBaseRecordToArticle);
    const sameCategory = mapped.filter((item) => item.category === article.category);
    const others = mapped.filter((item) => item.category !== article.category);
    return [...sameCategory, ...others].slice(0, limit);
  } catch {
    return [];
  }
}

export async function pbGetPublishedSlugs(): Promise<string[]> {
  try {
    const pb = createServerPocketBase();
    const records = await pb.collection("articles").getFullList({
      filter: 'status = "published" && publishedAt != ""',
      fields: "slug",
      sort: "-publishedAt",
    });
    return records
      .map((r) => (typeof r.slug === "string" ? r.slug : ""))
      .filter(Boolean);
  } catch {
    return [];
  }
}

export async function pbGetPublishedCategories(): Promise<string[]> {
  try {
    const pb = createServerPocketBase();
    const records = await pb.collection("articles").getFullList({
      filter: 'status = "published" && publishedAt != ""',
      fields: "category",
    });
    const set = new Set(
      records
        .map((r) => (typeof r.category === "string" ? r.category.trim() : ""))
        .filter(Boolean)
    );
    return Array.from(set);
  } catch {
    return [];
  }
}

// =============================================================================
// AUTHENTICATED ADMIN OPERATIONS (Uses per-request authenticated PocketBase)
// =============================================================================

export async function pbAdminListArticles(
  pb: PocketBase,
  query: ArticleListQuery = {}
): Promise<ServiceResult<PaginatedResult<Article>>> {
  try {
    const page = Math.max(1, query.page ?? 1);
    const pageSize = Math.max(1, Math.min(200, query.pageSize ?? 50));

    const clauses: string[] = [];
    const params: Record<string, unknown> = {};

    if (query.status && query.status !== "all") {
      clauses.push("status = {:status}");
      params.status = query.status;
    }
    if (query.category && query.category !== "all") {
      clauses.push("category = {:category}");
      params.category = query.category;
    }
    if (query.search && query.search.trim()) {
      clauses.push(
        "(title ~ {:q} || slug ~ {:q} || excerpt ~ {:q} || authorName ~ {:q} || category ~ {:q})"
      );
      params.q = query.search.trim();
    }

    const filter = clauses.length > 0 ? pb.filter(clauses.join(" && "), params) : "";
    const list = await pb.collection("articles").getList(page, pageSize, {
      filter,
      sort: "-updated",
    });

    return {
      ok: true,
      data: {
        items: list.items.map(mapPocketBaseRecordToArticle),
        total: list.totalItems,
        page: list.page,
        pageSize: list.perPage,
        totalPages: Math.max(1, list.totalPages),
      },
    };
  } catch (err) {
    return mapPocketBaseError(err, "No se pudieron cargar los artículos.");
  }
}

export async function pbAdminGetArticleById(
  pb: PocketBase,
  id: string
): Promise<ServiceResult<Article | null>> {
  try {
    const record = await pb.collection("articles").getOne(id);
    return { ok: true, data: mapPocketBaseRecordToArticle(record) };
  } catch (err) {
    const status = (err as ClientResponseError | undefined)?.status;
    if (status === 404) {
      return { ok: true, data: null };
    }
    return mapPocketBaseError(err, "No se pudo consultar el artículo.");
  }
}

export async function pbAdminGetDashboardMetrics(
  pb: PocketBase
): Promise<ServiceResult<ArticleDashboardMetrics>> {
  try {
    const [allList, publishedList, draftList] = await Promise.all([
      pb.collection("articles").getList(1, 5, { sort: "-updated" }),
      pb.collection("articles").getList(1, 1, { filter: 'status = "published"', fields: "id" }),
      pb.collection("articles").getList(1, 1, { filter: 'status = "draft"', fields: "id" }),
    ]);

    return {
      ok: true,
      data: {
        total: allList.totalItems,
        published: publishedList.totalItems,
        drafts: draftList.totalItems,
        recentlyUpdated: allList.items.map(mapPocketBaseRecordToArticle),
      },
    };
  } catch (err) {
    return mapPocketBaseError(err, "No se pudieron consultar las métricas del dashboard.");
  }
}

export async function pbAdminCreateArticle(
  pb: PocketBase,
  user: AdminUser,
  input: ArticleFormInput,
  imageFile?: File | null
): Promise<ServiceResult<Article>> {
  // Server-side role enforcement (defense in depth alongside PocketBase rules)
  if (user.role === "editor") {
    if (input.status !== "draft") {
      return {
        ok: false,
        code: "FORBIDDEN",
        message: "Los editores solo pueden crear artículos en estado borrador.",
      };
    }
    if (input.publishedAt && input.publishedAt.trim() !== "") {
      return {
        ok: false,
        code: "FORBIDDEN",
        message: "Solo un administrador puede asignar fecha de publicación.",
      };
    }
  }

  const validationError = validateServerArticlePayload(input, true);
  if (validationError) {
    return { ok: false, code: "VALIDATION_ERROR", message: validationError };
  }

  if (imageFile) {
    const imageError = validateUploadedImage(imageFile);
    if (imageError) {
      return { ok: false, code: "VALIDATION_ERROR", message: imageError };
    }
  }

  try {
    const formData = new FormData();
    formData.set("title", input.title.trim());
    formData.set("slug", input.slug.trim().toLowerCase());
    formData.set("excerpt", input.excerpt.trim());
    formData.set("content", input.content);
    formData.set("contentFormat", input.contentFormat ?? "plain");
    formData.set("featuredImageAlt", input.featuredImageAlt.trim());
    formData.set("category", input.category.trim());
    formData.set("authorName", input.author.trim());
    formData.set("authorUser", user.id);
    formData.set("status", user.role === "editor" ? "draft" : input.status);
    formData.set("seoTitle", input.seoTitle.trim());
    formData.set("seoDescription", input.seoDescription.trim());
    if (input.tags) {
      formData.set("tags", JSON.stringify(input.tags));
    }
    if (user.role === "admin" && input.publishedAt.trim()) {
      formData.set("publishedAt", toPocketBaseDate(input.publishedAt));
    }
    if (imageFile) {
      formData.set("featuredImage", imageFile);
    }

    const created = await pb.collection("articles").create(formData);
    return { ok: true, data: mapPocketBaseRecordToArticle(created) };
  } catch (err) {
    return mapPocketBaseError(err, "No se pudo crear el artículo.");
  }
}

export async function pbAdminUpdateArticle(
  pb: PocketBase,
  user: AdminUser,
  id: string,
  input: Partial<Omit<ArticleFormInput, "publishedAt">> & {
    publishedAt?: string | null;
    authorUser?: string;
  },
  imageFile?: File | null
): Promise<ServiceResult<Article>> {
  let existing: RecordModel;
  try {
    existing = await pb.collection("articles").getOne(id);
  } catch (err) {
    return mapPocketBaseError(err, "El artículo no existe.");
  }

  const existingStatus = normalizeStatus(existing.status);
  const existingPublishedAt = fromPocketBaseDate(existing.publishedAt) ?? "";
  const existingAuthorUser = typeof existing.authorUser === "string" ? existing.authorUser : "";

  if (user.role === "editor") {
    if (existingStatus !== "draft") {
      return {
        ok: false,
        code: "FORBIDDEN",
        message: "Un editor no puede modificar artículos que ya están publicados.",
      };
    }
    if (input.status !== undefined && input.status !== existingStatus) {
      return {
        ok: false,
        code: "FORBIDDEN",
        message: "Solo un administrador puede publicar o despublicar artículos.",
      };
    }
    if (
      input.publishedAt !== undefined &&
      (input.publishedAt ?? "").trim() !== existingPublishedAt
    ) {
      return {
        ok: false,
        code: "FORBIDDEN",
        message: "Solo un administrador puede modificar la fecha de publicación.",
      };
    }
    if (input.authorUser !== undefined && input.authorUser !== existingAuthorUser) {
      return {
        ok: false,
        code: "FORBIDDEN",
        message: "Un editor no puede cambiar la relación de autoría interna.",
      };
    }
  }

  const validationError = validateServerArticlePayload(input, false, {
    status: existingStatus,
    publishedAt: existingPublishedAt,
  });
  if (validationError) {
    return { ok: false, code: "VALIDATION_ERROR", message: validationError };
  }

  if (imageFile) {
    const imageError = validateUploadedImage(imageFile);
    if (imageError) {
      return { ok: false, code: "VALIDATION_ERROR", message: imageError };
    }
  }

  try {
    const formData = new FormData();
    if (input.title !== undefined) formData.set("title", input.title.trim());
    if (input.slug !== undefined) formData.set("slug", input.slug.trim().toLowerCase());
    if (input.excerpt !== undefined) formData.set("excerpt", input.excerpt.trim());
    if (input.content !== undefined) formData.set("content", input.content);
    if (input.contentFormat !== undefined) formData.set("contentFormat", input.contentFormat);
    if (input.featuredImageAlt !== undefined) {
      formData.set("featuredImageAlt", input.featuredImageAlt.trim());
    }
    if (input.category !== undefined) formData.set("category", input.category.trim());
    if (input.author !== undefined) formData.set("authorName", input.author.trim());
    if (input.seoTitle !== undefined) formData.set("seoTitle", input.seoTitle.trim());
    if (input.seoDescription !== undefined) {
      formData.set("seoDescription", input.seoDescription.trim());
    }
    if (input.tags !== undefined) formData.set("tags", JSON.stringify(input.tags));

    if (user.role === "admin") {
      if (input.status !== undefined) formData.set("status", input.status);
      if (input.publishedAt !== undefined) {
        formData.set("publishedAt", toPocketBaseDate(input.publishedAt));
      }
      if (input.authorUser !== undefined) {
        formData.set("authorUser", input.authorUser);
      }
    }

    if (imageFile) {
      formData.set("featuredImage", imageFile);
    }

    const updated = await pb.collection("articles").update(id, formData);
    return { ok: true, data: mapPocketBaseRecordToArticle(updated) };
  } catch (err) {
    return mapPocketBaseError(err, "No se pudo actualizar el artículo.");
  }
}

export async function pbAdminDeleteArticle(
  pb: PocketBase,
  user: AdminUser,
  id: string
): Promise<ServiceResult<{ deletedSlug: string }>> {
  if (user.role !== "admin") {
    return {
      ok: false,
      code: "FORBIDDEN",
      message: "Solo un administrador puede eliminar artículos.",
    };
  }

  try {
    const existing = await pb.collection("articles").getOne(id, { fields: "id,slug" });
    await pb.collection("articles").delete(id);
    return {
      ok: true,
      data: { deletedSlug: typeof existing.slug === "string" ? existing.slug : "" },
    };
  } catch (err) {
    return mapPocketBaseError(err, "No se pudo eliminar el artículo.");
  }
}
