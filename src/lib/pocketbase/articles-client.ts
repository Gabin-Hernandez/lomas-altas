import PocketBase, {
  ClientResponseError,
  type RecordModel,
} from "pocketbase";
import type { ArticlesService } from "@/lib/admin/articles-service";
import type {
  Article,
  ArticleContentFormat,
  ArticleDashboardMetrics,
  ArticleFormInput,
  ArticleListQuery,
  ArticleStatus,
  PaginatedResult,
  ServiceErrorCode,
} from "@/lib/admin/types";
import {
  getBrowserPocketBase,
  isValidEditorialRole,
  PocketBaseConfigError,
} from "@/lib/pocketbase/client";

/**
 * Browser-only PocketBase CRUD & image adapter for `articles`.
 *
 * Strictly separated from `src/lib/pocketbase/articles.ts` (server BFF):
 * - Uses only `getBrowserPocketBase()` (or an injected client for isolated tests).
 * - Never imports `next/headers`, `next/cache`, or `src/lib/pocketbase/server.ts`.
 * - Performs client-side UX validations, while relying on PocketBase collection
 *   rules and schema constraints as the authoritative security boundary.
 * - Note: Direct client mutations update PocketBase immediately, but do NOT
 *   automatically rebuild the static HTML of `/blog` on Hostinger. A separate
 *   rebuild/deploy strategy (CI/CD or secure server webhook) is required later.
 */

export const ALLOWED_CLIENT_ARTICLE_IMAGE_MIME_TYPES = [
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/avif",
] as const;

export const MAX_CLIENT_ARTICLE_IMAGE_BYTES = 5 * 1024 * 1024; // 5 MB

const ISO_DATE_RE =
  /^\d{4}-\d{2}-\d{2}(?:[T\s]\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?(?:Z|[+-]\d{2}:\d{2})?)?$/;
const SLUG_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

export type ClientArticleResult<T> =
  | { ok: true; data: T }
  | {
      ok: false;
      code: ServiceErrorCode;
      message: string;
      httpStatus?: number;
      isNetworkError?: boolean;
      fieldErrors?: Record<string, string>;
    };

export interface ClientArticleListQuery extends ArticleListQuery {
  sort?: string;
}

export interface ClientArticleMutationOptions {
  imageFile?: File | null;
  /** When `true` (and no `imageFile` is provided), clears `featuredImage` on PocketBase. */
  removeFeaturedImage?: boolean;
}

export type ClientArticleUpdateInput = Partial<
  Omit<ArticleFormInput, "publishedAt" | "featuredImage">
> & {
  publishedAt?: string | null;
};

export interface ArticleImageUrlOptions {
  thumb?: string;
  download?: boolean;
}

function resolveClient(pb?: PocketBase): PocketBase {
  return pb ?? getBrowserPocketBase();
}

export function isValidClientIsoDate(value: string): boolean {
  const trimmed = value.trim();
  if (!ISO_DATE_RE.test(trimmed)) return false;
  const normalized =
    trimmed.length === 10
      ? `${trimmed}T12:00:00.000Z`
      : trimmed.replace(" ", "T");
  const date = new Date(normalized);
  if (Number.isNaN(date.getTime())) return false;
  const [year, month, day] = trimmed.slice(0, 10).split("-").map(Number);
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

function todayBrowserIsoDate(): string {
  const now = new Date();
  const y = now.getUTCFullYear();
  const m = String(now.getUTCMonth() + 1).padStart(2, "0");
  const d = String(now.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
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
  const clean = value.filter(
    (item): item is string => typeof item === "string" && item.trim().length > 0
  );
  return clean.length > 0 ? clean : undefined;
}

/**
 * Generates the official PocketBase file URL using the SDK `pb.files.getURL()`.
 * Never hardcodes domains and returns `""` when no valid filename is present.
 */
export function getArticleImageUrl(
  pb: PocketBase,
  record: Pick<RecordModel, "id" | "collectionId" | "collectionName"> & {
    featuredImage?: unknown;
  },
  options?: ArticleImageUrlOptions
): string {
  const filename =
    typeof record.featuredImage === "string" ? record.featuredImage.trim() : "";
  if (!filename || !record.id || (!record.collectionId && !record.collectionName)) {
    return "";
  }
  return pb.files.getURL(record, filename, options);
}

export function mapClientRecordToArticle(
  pb: PocketBase,
  record: RecordModel
): Article {
  const featuredImage = getArticleImageUrl(pb, record);
  const seoTitle =
    typeof record.seoTitle === "string" && record.seoTitle.trim()
      ? record.seoTitle.trim()
      : undefined;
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
      typeof record.featuredImageAlt === "string" &&
      record.featuredImageAlt.trim()
        ? record.featuredImageAlt.trim()
        : undefined,
    category: typeof record.category === "string" ? record.category : "",
    tags: normalizeTags(record.tags),
    author: typeof record.authorName === "string" ? record.authorName : "",
    publishedAt: fromPocketBaseDate(record.publishedAt),
    status: normalizeStatus(record.status),
    ...(seoTitle || seoDescription
      ? { seo: { title: seoTitle, description: seoDescription } }
      : {}),
    createdAt: typeof record.created === "string" ? record.created : "",
    updatedAt: typeof record.updated === "string" ? record.updated : "",
  };
}

export function validateClientArticleImage(file: File): string | null {
  if (file.size === 0) {
    return "El archivo de imagen está vacío.";
  }
  if (file.size > MAX_CLIENT_ARTICLE_IMAGE_BYTES) {
    return "La imagen supera el límite máximo de 5 MB.";
  }
  if (
    !(ALLOWED_CLIENT_ARTICLE_IMAGE_MIME_TYPES as readonly string[]).includes(
      file.type
    )
  ) {
    return "Formato de imagen no permitido. Usa JPEG, PNG, WebP o AVIF (SVG no permitido).";
  }
  return null;
}

const FIELD_ERROR_LABELS: Record<string, string> = {
  title: "El título debe tener entre 5 y 255 caracteres.",
  slug: "El slug debe usar solo minúsculas, números y guiones, y ser único.",
  excerpt: "El extracto debe tener entre 15 y 320 caracteres.",
  content: "El contenido del artículo debe tener al menos 40 caracteres.",
  seoTitle: "El título SEO no debe superar los 70 caracteres.",
  seoDescription: "La descripción SEO no debe superar los 170 caracteres.",
  publishedAt: "La fecha de publicación debe tener un formato ISO válido.",
  featuredImage:
    "La imagen destacada no es válida. Solo se admiten JPEG, PNG, WebP o AVIF de hasta 5 MB.",
};

/**
 * Translates PocketBase SDK / network errors into structured, UI-safe results.
 * Never logs or exposes JWTs, passwords, or internal auth headers.
 */
export function mapPocketBaseClientError<T>(
  err: unknown,
  fallbackMessage: string
): ClientArticleResult<T> {
  if (err instanceof PocketBaseConfigError) {
    return {
      ok: false,
      code: "PERSISTENCE_NOT_CONFIGURED",
      message: err.message,
    };
  }

  if (err instanceof TypeError) {
    return {
      ok: false,
      code: "UNKNOWN_ERROR",
      httpStatus: 0,
      isNetworkError: true,
      message:
        "No se pudo conectar con PocketBase. Verifica tu conexión e intenta nuevamente.",
    };
  }

  const pbErr =
    err instanceof ClientResponseError
      ? err
      : (err as Partial<ClientResponseError> | undefined);
  const status = typeof pbErr?.status === "number" ? pbErr.status : 0;

  if (status === 0 || status >= 502) {
    return {
      ok: false,
      code: "UNKNOWN_ERROR",
      httpStatus: status,
      isNetworkError: true,
      message:
        "No se pudo conectar con PocketBase. Verifica tu conexión e intenta nuevamente.",
    };
  }

  const rawData = (pbErr?.response?.data ?? {}) as Record<
    string,
    { code?: string; message?: string }
  >;
  const fieldErrors: Record<string, string> = {};

  for (const [field, info] of Object.entries(rawData)) {
    if (field === "slug" && info?.code === "validation_not_unique") {
      fieldErrors.slug =
        "Ya existe un artículo con ese slug. Elige una URL amigable diferente.";
    } else if (FIELD_ERROR_LABELS[field]) {
      fieldErrors[field] = FIELD_ERROR_LABELS[field];
    } else if (typeof info?.message === "string" && info.message.trim()) {
      fieldErrors[field] = info.message.trim();
    }
  }

  if (rawData.slug?.code === "validation_not_unique") {
    return {
      ok: false,
      code: "VALIDATION_ERROR",
      httpStatus: 400,
      fieldErrors,
      message:
        "Ya existe un artículo con ese slug. Elige una URL amigable diferente.",
    };
  }

  if (rawData.featuredImage) {
    return {
      ok: false,
      code: "VALIDATION_ERROR",
      httpStatus: 400,
      fieldErrors,
      message: FIELD_ERROR_LABELS.featuredImage,
    };
  }

  if (status === 401) {
    return {
      ok: false,
      code: "UNAUTHORIZED",
      httpStatus: 401,
      message: "Tu sesión ha expirado o es inválida. Inicia sesión nuevamente.",
    };
  }

  if (status === 403) {
    return {
      ok: false,
      code: "FORBIDDEN",
      httpStatus: 403,
      message: "No tienes permisos para realizar esta operación.",
    };
  }

  if (status === 404) {
    return {
      ok: false,
      code: "NOT_FOUND",
      httpStatus: 404,
      message:
        "El artículo no existe o no tienes permisos para realizar esta operación.",
    };
  }

  if (status === 400) {
    const firstFieldMsg = Object.values(fieldErrors)[0];
    return {
      ok: false,
      code: "VALIDATION_ERROR",
      httpStatus: 400,
      ...(Object.keys(fieldErrors).length > 0 ? { fieldErrors } : {}),
      message:
        firstFieldMsg ??
        "Revisa los datos enviados. Algunos campos obligatorios, permisos o formatos no son válidos.",
    };
  }

  return {
    ok: false,
    code: "UNKNOWN_ERROR",
    httpStatus: status,
    message: fallbackMessage,
  };
}

function validateClientArticlePayload(
  input: ClientArticleUpdateInput,
  isCreate: boolean
): Record<string, string> {
  const errors: Record<string, string> = {};

  if (isCreate || input.title !== undefined) {
    const title = (input.title ?? "").trim();
    if (title.length < 5) {
      errors.title = "El título debe tener al menos 5 caracteres.";
    } else if (title.length > 255) {
      errors.title = "El título no debe superar los 255 caracteres.";
    }
  }

  if (isCreate || input.slug !== undefined) {
    const slug = (input.slug ?? "").trim();
    if (!slug || !SLUG_RE.test(slug)) {
      errors.slug =
        "El slug debe contener solo letras minúsculas, números y guiones.";
    }
  }

  if (isCreate || input.excerpt !== undefined) {
    const excerpt = (input.excerpt ?? "").trim();
    if (excerpt.length < 15 || excerpt.length > 320) {
      errors.excerpt = "El extracto debe tener entre 15 y 320 caracteres.";
    }
  }

  if (isCreate || input.content !== undefined) {
    const content = (input.content ?? "").trim();
    if (content.length < 40) {
      errors.content =
        "El contenido del artículo debe tener al menos 40 caracteres.";
    }
  }

  if (input.seoTitle !== undefined && input.seoTitle.trim().length > 70) {
    errors.seoTitle = "El título SEO no debe superar los 70 caracteres.";
  }

  if (
    input.seoDescription !== undefined &&
    input.seoDescription.trim().length > 170
  ) {
    errors.seoDescription =
      "La descripción SEO no debe superar los 170 caracteres.";
  }

  if (input.publishedAt !== undefined) {
    const pub = (input.publishedAt ?? "").trim();
    if (pub !== "" && !isValidClientIsoDate(pub)) {
      errors.publishedAt =
        "La fecha de publicación debe tener un formato ISO válido (AAAA-MM-DD).";
    }
  }

  if (
    isCreate &&
    input.status === "published" &&
    !(input.publishedAt ?? "").trim()
  ) {
    errors.publishedAt =
      "Para publicar el artículo debes indicar una fecha de publicación válida.";
  }

  return errors;
}

function getCurrentAuthInfo(pb: PocketBase): {
  isAuthenticated: boolean;
  userId: string | null;
  role: "admin" | "editor" | null;
} {
  const token = pb.authStore.token;
  const record = pb.authStore.record;
  if (!token || !record || typeof record.id !== "string") {
    return { isAuthenticated: false, userId: null, role: null };
  }
  const role = isValidEditorialRole(record.role) ? record.role : null;
  return { isAuthenticated: true, userId: record.id, role };
}

// =============================================================================
// READ OPERATIONS
// =============================================================================

export async function listArticles(
  query: ClientArticleListQuery = {},
  pb?: PocketBase
): Promise<ClientArticleResult<PaginatedResult<Article>>> {
  let client: PocketBase;
  try {
    client = resolveClient(pb);
  } catch (err) {
    return mapPocketBaseClientError(err, "No se pudo inicializar PocketBase.");
  }

  try {
    const page = Math.max(1, query.page ?? 1);
    const pageSize = Math.max(1, Math.min(200, query.pageSize ?? 50));
    const auth = getCurrentAuthInfo(client);

    const clauses: string[] = [];
    const params: Record<string, unknown> = {};

    if (!auth.isAuthenticated || !auth.role) {
      // Explicit public filter alongside PocketBase `listRule`
      clauses.push('status = "published" && publishedAt != ""');
    } else if (query.status && query.status !== "all") {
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

    const filter =
      clauses.length > 0 ? client.filter(clauses.join(" && "), params) : "";
    const defaultSort =
      auth.isAuthenticated && auth.role ? "-updated" : "-publishedAt";
    const sort = query.sort ?? defaultSort;

    const list = await client.collection("articles").getList(page, pageSize, {
      filter,
      sort,
    });

    return {
      ok: true,
      data: {
        items: list.items.map((item) => mapClientRecordToArticle(client, item)),
        total: list.totalItems,
        page: list.page,
        pageSize: list.perPage,
        totalPages: Math.max(1, list.totalPages),
      },
    };
  } catch (err) {
    return mapPocketBaseClientError(err, "No se pudieron cargar los artículos.");
  }
}

export async function getArticleById(
  id: string,
  pb?: PocketBase
): Promise<ClientArticleResult<Article>> {
  const cleanId = id.trim();
  if (!cleanId) {
    return {
      ok: false,
      code: "NOT_FOUND",
      httpStatus: 404,
      message: "Identificador de artículo inválido.",
    };
  }

  let client: PocketBase;
  try {
    client = resolveClient(pb);
  } catch (err) {
    return mapPocketBaseClientError(err, "No se pudo inicializar PocketBase.");
  }

  try {
    const record = await client.collection("articles").getOne(cleanId);
    return {
      ok: true,
      data: mapClientRecordToArticle(client, record),
    };
  } catch (err) {
    return mapPocketBaseClientError(err, "No se pudo consultar el artículo.");
  }
}

export async function getArticleBySlug(
  slug: string,
  pb?: PocketBase
): Promise<ClientArticleResult<Article>> {
  const normalized = slug.trim().toLowerCase();
  if (!normalized) {
    return {
      ok: false,
      code: "NOT_FOUND",
      httpStatus: 404,
      message: "Slug de artículo inválido.",
    };
  }

  let client: PocketBase;
  try {
    client = resolveClient(pb);
  } catch (err) {
    return mapPocketBaseClientError(err, "No se pudo inicializar PocketBase.");
  }

  try {
    const filter = client.filter("slug = {:slug}", { slug: normalized });
    const record = await client.collection("articles").getFirstListItem(filter);
    return {
      ok: true,
      data: mapClientRecordToArticle(client, record),
    };
  } catch (err) {
    return mapPocketBaseClientError(err, "No se pudo consultar el artículo.");
  }
}

export async function getDashboardMetrics(
  pb?: PocketBase
): Promise<ClientArticleResult<ArticleDashboardMetrics>> {
  let client: PocketBase;
  try {
    client = resolveClient(pb);
  } catch (err) {
    return mapPocketBaseClientError(err, "No se pudo inicializar PocketBase.");
  }

  try {
    const [allList, publishedList, draftList] = await Promise.all([
      client.collection("articles").getList(1, 5, { sort: "-updated" }),
      client
        .collection("articles")
        .getList(1, 1, { filter: 'status = "published"', fields: "id" }),
      client
        .collection("articles")
        .getList(1, 1, { filter: 'status = "draft"', fields: "id" }),
    ]);

    return {
      ok: true,
      data: {
        total: allList.totalItems,
        published: publishedList.totalItems,
        drafts: draftList.totalItems,
        recentlyUpdated: allList.items.map((item) =>
          mapClientRecordToArticle(client, item)
        ),
      },
    };
  } catch (err) {
    return mapPocketBaseClientError(
      err,
      "No se pudieron consultar las métricas del dashboard."
    );
  }
}

// =============================================================================
// WRITE OPERATIONS (PocketBase rules remain the authoritative security layer)
// =============================================================================

export async function createArticle(
  input: ArticleFormInput,
  options: Pick<ClientArticleMutationOptions, "imageFile"> = {},
  pb?: PocketBase
): Promise<ClientArticleResult<Article>> {
  let client: PocketBase;
  try {
    client = resolveClient(pb);
  } catch (err) {
    return mapPocketBaseClientError(err, "No se pudo inicializar PocketBase.");
  }

  const auth = getCurrentAuthInfo(client);
  if (!auth.isAuthenticated || !auth.userId) {
    return {
      ok: false,
      code: "UNAUTHORIZED",
      httpStatus: 401,
      message: "Debes iniciar sesión para crear artículos.",
    };
  }

  if (!auth.role) {
    return {
      ok: false,
      code: "FORBIDDEN",
      httpStatus: 403,
      message: "No tienes permisos editoriales para crear artículos.",
    };
  }

  // UX guard for editor role (PocketBase `createRule` enforces authoritatively)
  if (auth.role === "editor") {
    if (input.status !== "draft") {
      return {
        ok: false,
        code: "FORBIDDEN",
        httpStatus: 403,
        message: "Los editores solo pueden crear artículos en estado borrador.",
      };
    }
    if (input.publishedAt && input.publishedAt.trim() !== "") {
      return {
        ok: false,
        code: "FORBIDDEN",
        httpStatus: 403,
        message: "Solo un administrador puede asignar fecha de publicación.",
      };
    }
  }

  const fieldErrors = validateClientArticlePayload(input, true);
  if (Object.keys(fieldErrors).length > 0) {
    return {
      ok: false,
      code: "VALIDATION_ERROR",
      httpStatus: 400,
      fieldErrors,
      message: Object.values(fieldErrors)[0],
    };
  }

  if (options.imageFile) {
    const imageError = validateClientArticleImage(options.imageFile);
    if (imageError) {
      return {
        ok: false,
        code: "VALIDATION_ERROR",
        httpStatus: 400,
        fieldErrors: { featuredImage: imageError },
        message: imageError,
      };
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
    // Always bind authorUser to the authenticated user's own ID (prevents spoofing)
    formData.set("authorUser", auth.userId);
    formData.set("status", auth.role === "editor" ? "draft" : input.status);
    formData.set("seoTitle", input.seoTitle.trim());
    formData.set("seoDescription", input.seoDescription.trim());

    if (input.tags !== undefined) {
      formData.set("tags", JSON.stringify(input.tags));
    }
    if (auth.role === "admin" && input.publishedAt.trim()) {
      formData.set("publishedAt", toPocketBaseDate(input.publishedAt));
    }
    if (options.imageFile) {
      formData.set("featuredImage", options.imageFile);
    }

    const created = await client.collection("articles").create(formData);
    return {
      ok: true,
      data: mapClientRecordToArticle(client, created),
    };
  } catch (err) {
    return mapPocketBaseClientError(err, "No se pudo crear el artículo.");
  }
}

/**
 * Partial PATCH update: only sends fields explicitly provided in `input`.
 * Never clears `publishedAt` or `featuredImage` unless explicitly requested.
 */
export async function updateArticle(
  id: string,
  input: ClientArticleUpdateInput,
  options: ClientArticleMutationOptions = {},
  pb?: PocketBase
): Promise<ClientArticleResult<Article>> {
  const cleanId = id.trim();
  if (!cleanId) {
    return {
      ok: false,
      code: "NOT_FOUND",
      httpStatus: 404,
      message: "Identificador de artículo inválido.",
    };
  }

  let client: PocketBase;
  try {
    client = resolveClient(pb);
  } catch (err) {
    return mapPocketBaseClientError(err, "No se pudo inicializar PocketBase.");
  }

  const auth = getCurrentAuthInfo(client);
  if (!auth.isAuthenticated || !auth.userId) {
    return {
      ok: false,
      code: "UNAUTHORIZED",
      httpStatus: 401,
      message: "Debes iniciar sesión para editar artículos.",
    };
  }

  if (!auth.role) {
    return {
      ok: false,
      code: "FORBIDDEN",
      httpStatus: 403,
      message: "No tienes permisos editoriales para editar artículos.",
    };
  }

  // UX guard for editor role (PocketBase `updateRule` enforces authoritatively)
  if (auth.role === "editor") {
    if (input.status !== undefined && input.status !== "draft") {
      return {
        ok: false,
        code: "FORBIDDEN",
        httpStatus: 403,
        message: "Solo un administrador puede publicar o despublicar artículos.",
      };
    }
    if (input.publishedAt !== undefined) {
      return {
        ok: false,
        code: "FORBIDDEN",
        httpStatus: 403,
        message: "Solo un administrador puede modificar la fecha de publicación.",
      };
    }
  }

  const fieldErrors = validateClientArticlePayload(input, false);
  if (Object.keys(fieldErrors).length > 0) {
    return {
      ok: false,
      code: "VALIDATION_ERROR",
      httpStatus: 400,
      fieldErrors,
      message: Object.values(fieldErrors)[0],
    };
  }

  if (options.imageFile) {
    const imageError = validateClientArticleImage(options.imageFile);
    if (imageError) {
      return {
        ok: false,
        code: "VALIDATION_ERROR",
        httpStatus: 400,
        fieldErrors: { featuredImage: imageError },
        message: imageError,
      };
    }
  }

  try {
    const formData = new FormData();

    if (input.title !== undefined) formData.set("title", input.title.trim());
    if (input.slug !== undefined) {
      formData.set("slug", input.slug.trim().toLowerCase());
    }
    if (input.excerpt !== undefined) {
      formData.set("excerpt", input.excerpt.trim());
    }
    if (input.content !== undefined) formData.set("content", input.content);
    if (input.contentFormat !== undefined) {
      formData.set("contentFormat", input.contentFormat);
    }
    if (input.featuredImageAlt !== undefined) {
      formData.set("featuredImageAlt", input.featuredImageAlt.trim());
    }
    if (input.category !== undefined) {
      formData.set("category", input.category.trim());
    }
    if (input.author !== undefined) {
      formData.set("authorName", input.author.trim());
    }
    if (input.seoTitle !== undefined) {
      formData.set("seoTitle", input.seoTitle.trim());
    }
    if (input.seoDescription !== undefined) {
      formData.set("seoDescription", input.seoDescription.trim());
    }
    if (input.tags !== undefined) {
      formData.set("tags", JSON.stringify(input.tags));
    }

    if (auth.role === "admin") {
      if (input.status !== undefined) {
        formData.set("status", input.status);
      }
      if (input.publishedAt !== undefined) {
        formData.set("publishedAt", toPocketBaseDate(input.publishedAt));
      }
    }

    // Never allow forms to overwrite `authorUser` during normal edits
    if (options.imageFile) {
      formData.set("featuredImage", options.imageFile);
    } else if (options.removeFeaturedImage) {
      formData.set("featuredImage", "");
    }

    const updated = await client.collection("articles").update(cleanId, formData);
    return {
      ok: true,
      data: mapClientRecordToArticle(client, updated),
    };
  } catch (err) {
    return mapPocketBaseClientError(err, "No se pudo actualizar el artículo.");
  }
}

/**
 * Explicit admin-only publish operation.
 * Uses a caller-provided valid ISO date (or browser UTC today when omitted).
 */
export async function publishArticle(
  id: string,
  publishedAt?: string,
  pb?: PocketBase
): Promise<ClientArticleResult<Article>> {
  let client: PocketBase;
  try {
    client = resolveClient(pb);
  } catch (err) {
    return mapPocketBaseClientError(err, "No se pudo inicializar PocketBase.");
  }

  const auth = getCurrentAuthInfo(client);
  if (!auth.isAuthenticated) {
    return {
      ok: false,
      code: "UNAUTHORIZED",
      httpStatus: 401,
      message: "Debes iniciar sesión para publicar artículos.",
    };
  }
  if (auth.role !== "admin") {
    return {
      ok: false,
      code: "FORBIDDEN",
      httpStatus: 403,
      message: "Solo un administrador puede publicar artículos.",
    };
  }

  const resolvedDate =
    publishedAt === undefined ? todayBrowserIsoDate() : publishedAt.trim();

  if (!resolvedDate || !isValidClientIsoDate(resolvedDate)) {
    return {
      ok: false,
      code: "VALIDATION_ERROR",
      httpStatus: 400,
      fieldErrors: {
        publishedAt:
          "Para publicar el artículo debes indicar una fecha de publicación válida (AAAA-MM-DD).",
      },
      message:
        "Para publicar el artículo debes indicar una fecha de publicación válida (AAAA-MM-DD).",
    };
  }

  return updateArticle(
    id,
    { status: "published", publishedAt: resolvedDate },
    {},
    client
  );
}

/**
 * Explicit admin-only unpublish operation.
 * Sets `status: "draft"` and clears `publishedAt` while preserving all other fields.
 */
export async function unpublishArticle(
  id: string,
  pb?: PocketBase
): Promise<ClientArticleResult<Article>> {
  let client: PocketBase;
  try {
    client = resolveClient(pb);
  } catch (err) {
    return mapPocketBaseClientError(err, "No se pudo inicializar PocketBase.");
  }

  const auth = getCurrentAuthInfo(client);
  if (!auth.isAuthenticated) {
    return {
      ok: false,
      code: "UNAUTHORIZED",
      httpStatus: 401,
      message: "Debes iniciar sesión para despublicar artículos.",
    };
  }
  if (auth.role !== "admin") {
    return {
      ok: false,
      code: "FORBIDDEN",
      httpStatus: 403,
      message: "Solo un administrador puede despublicar artículos.",
    };
  }

  return updateArticle(id, { status: "draft", publishedAt: "" }, {}, client);
}

/**
 * Explicit admin-only single-article delete operation.
 */
export async function deleteArticle(
  id: string,
  pb?: PocketBase
): Promise<ClientArticleResult<void>> {
  const cleanId = id.trim();
  if (!cleanId) {
    return {
      ok: false,
      code: "NOT_FOUND",
      httpStatus: 404,
      message: "Identificador de artículo inválido.",
    };
  }

  let client: PocketBase;
  try {
    client = resolveClient(pb);
  } catch (err) {
    return mapPocketBaseClientError(err, "No se pudo inicializar PocketBase.");
  }

  const auth = getCurrentAuthInfo(client);
  if (!auth.isAuthenticated) {
    return {
      ok: false,
      code: "UNAUTHORIZED",
      httpStatus: 401,
      message: "Debes iniciar sesión para eliminar artículos.",
    };
  }
  if (auth.role !== "admin") {
    return {
      ok: false,
      code: "FORBIDDEN",
      httpStatus: 403,
      message: "Solo un administrador puede eliminar artículos.",
    };
  }

  try {
    await client.collection("articles").delete(cleanId);
    return { ok: true, data: undefined };
  } catch (err) {
    return mapPocketBaseClientError(err, "No se pudo eliminar el artículo.");
  }
}

/**
 * Drop-in `ArticlesService` implementation backed directly by the browser PocketBase SDK.
 * Prepared for Phase 2.9D UI integration without replacing `apiArticlesService` yet.
 */
export const clientArticlesService: ArticlesService = {
  list(query) {
    return listArticles(query);
  },
  async getById(id) {
    const res = await getArticleById(id);
    if (!res.ok && res.code === "NOT_FOUND") {
      return { ok: true, data: null };
    }
    return res;
  },
  getDashboardMetrics() {
    return getDashboardMetrics();
  },
  create(input, imageFile) {
    return createArticle(input, { imageFile });
  },
  update(id, input, imageFile) {
    return updateArticle(id, input, { imageFile });
  },
  publish(id, publishedAt) {
    return publishArticle(id, publishedAt);
  },
  changeStatus(id, status) {
    return status === "published" ? publishArticle(id) : unpublishArticle(id);
  },
  delete(id) {
    return deleteArticle(id);
  },
};
