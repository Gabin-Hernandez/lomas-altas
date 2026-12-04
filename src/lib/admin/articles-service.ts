import type {
  Article,
  ArticleDashboardMetrics,
  ArticleFormInput,
  ArticleListQuery,
  ArticleStatus,
  PaginatedResult,
  ServiceResult,
} from "./types";

/**
 * Persistence service contract for blog articles.
 *
 * Client components (`ArticleForm`, `ArticlesTableView`) call `articlesService`,
 * which communicates exclusively with authenticated Next.js Route Handlers
 * (`/api/admin/articles/*`). Server Components read directly via
 * `src/lib/pocketbase/articles.ts` using the per-request authenticated client.
 */
export interface ArticlesService {
  list(query?: ArticleListQuery): Promise<ServiceResult<PaginatedResult<Article>>>;
  getById(id: string): Promise<ServiceResult<Article | null>>;
  getDashboardMetrics(): Promise<ServiceResult<ArticleDashboardMetrics>>;
  create(input: ArticleFormInput, imageFile?: File | null): Promise<ServiceResult<Article>>;
  update(
    id: string,
    input: Partial<ArticleFormInput>,
    imageFile?: File | null
  ): Promise<ServiceResult<Article>>;
  publish(id: string, publishedAt?: string): Promise<ServiceResult<Article>>;
  changeStatus(id: string, status: ArticleStatus): Promise<ServiceResult<Article>>;
  delete(id: string): Promise<ServiceResult<void>>;
}

const SLUG_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

export function generateSlug(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9\s-]/g, "")
    .replace(/\s+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "");
}

export function validateArticleInput(
  input: ArticleFormInput
): Partial<Record<keyof ArticleFormInput, string>> {
  const errors: Partial<Record<keyof ArticleFormInput, string>> = {};

  if (input.title.trim().length < 5) {
    errors.title = "El título debe tener al menos 5 caracteres.";
  }

  const slug = input.slug.trim();
  if (!slug) {
    errors.slug = "Define un slug o URL amigable para el artículo.";
  } else if (!SLUG_RE.test(slug)) {
    errors.slug = "Usa solo letras minúsculas, números y guiones (sin espacios ni acentos).";
  }

  if (input.excerpt.trim().length < 15) {
    errors.excerpt = "Escribe un extracto de al menos 15 caracteres.";
  } else if (input.excerpt.trim().length > 320) {
    errors.excerpt = "El extracto no debe superar los 320 caracteres.";
  }

  if (input.content.trim().length < 40) {
    errors.content = "El contenido del artículo debe tener al menos 40 caracteres.";
  }

  if (!input.category.trim()) {
    errors.category = "Selecciona una categoría.";
  }

  if (input.author.trim().length < 2) {
    errors.author = "Indica el nombre del autor.";
  }

  if (input.status === "published" && !input.publishedAt.trim()) {
    errors.publishedAt = "Para publicar el artículo debes indicar una fecha de publicación.";
  }

  if (input.seoTitle.trim().length > 70) {
    errors.seoTitle = "El título SEO no debe superar los 70 caracteres.";
  }

  if (input.seoDescription.trim().length > 170) {
    errors.seoDescription = "La descripción SEO no debe superar los 170 caracteres.";
  }

  return errors;
}

export function formatAdminDate(isoOrDate: string | null): string {
  if (!isoOrDate) return "Sin fecha";
  const normalized = isoOrDate.length === 10 ? `${isoOrDate}T12:00:00.000Z` : isoOrDate;
  const date = new Date(normalized);
  if (Number.isNaN(date.getTime())) return isoOrDate;
  return new Intl.DateTimeFormat("es-MX", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  }).format(date);
}

function buildArticleFormData(input: Partial<ArticleFormInput>, imageFile?: File | null): FormData {
  const form = new FormData();
  if (input.title !== undefined) form.set("title", input.title);
  if (input.slug !== undefined) form.set("slug", input.slug);
  if (input.excerpt !== undefined) form.set("excerpt", input.excerpt);
  if (input.content !== undefined) form.set("content", input.content);
  if (input.contentFormat !== undefined) form.set("contentFormat", input.contentFormat);
  if (input.featuredImageAlt !== undefined) form.set("featuredImageAlt", input.featuredImageAlt);
  if (input.category !== undefined) form.set("category", input.category);
  if (input.author !== undefined) form.set("author", input.author);
  if (input.publishedAt !== undefined) form.set("publishedAt", input.publishedAt);
  if (input.status !== undefined) form.set("status", input.status);
  if (input.seoTitle !== undefined) form.set("seoTitle", input.seoTitle);
  if (input.seoDescription !== undefined) form.set("seoDescription", input.seoDescription);
  if (input.tags !== undefined) form.set("tags", JSON.stringify(input.tags));
  if (imageFile) form.set("featuredImage", imageFile);
  return form;
}

async function parseApiResult<T>(response: Response): Promise<ServiceResult<T>> {
  const payload = (await response.json().catch(() => null)) as ServiceResult<T> | null;
  if (payload && typeof payload.ok === "boolean") {
    return payload;
  }
  return {
    ok: false,
    code: response.status === 401 ? "UNAUTHORIZED" : response.status === 403 ? "FORBIDDEN" : "UNKNOWN_ERROR",
    message: "No se pudo completar la operación.",
  };
}

/**
 * Browser-safe adapter backed by authenticated Next.js Route Handlers (`/api/admin/articles/*`).
 */
export const apiArticlesService: ArticlesService = {
  async list(query = {}) {
    const params = new URLSearchParams();
    if (query.page) params.set("page", String(query.page));
    if (query.pageSize) params.set("pageSize", String(query.pageSize));
    if (query.search) params.set("search", query.search);
    if (query.status) params.set("status", query.status);
    if (query.category) params.set("category", query.category);

    const res = await fetch(`/api/admin/articles?${params.toString()}`, {
      method: "GET",
      credentials: "same-origin",
      cache: "no-store",
    });
    return parseApiResult<PaginatedResult<Article>>(res);
  },

  async getById(id) {
    const res = await fetch(`/api/admin/articles/${encodeURIComponent(id)}`, {
      method: "GET",
      credentials: "same-origin",
      cache: "no-store",
    });
    return parseApiResult<Article | null>(res);
  },

  async getDashboardMetrics() {
    const res = await this.list({ page: 1, pageSize: 100 });
    if (!res.ok) return res;
    const items = res.data.items;
    return {
      ok: true,
      data: {
        total: res.data.total,
        published: items.filter((a) => a.status === "published").length,
        drafts: items.filter((a) => a.status === "draft").length,
        recentlyUpdated: items.slice(0, 5),
      },
    };
  },

  async create(input, imageFile) {
    const body = imageFile ? buildArticleFormData(input, imageFile) : JSON.stringify(input);
    const res = await fetch("/api/admin/articles", {
      method: "POST",
      credentials: "same-origin",
      headers: imageFile ? undefined : { "Content-Type": "application/json" },
      body,
    });
    return parseApiResult<Article>(res);
  },

  async update(id, input, imageFile) {
    const body = imageFile ? buildArticleFormData(input, imageFile) : JSON.stringify(input);
    const res = await fetch(`/api/admin/articles/${encodeURIComponent(id)}`, {
      method: "PATCH",
      credentials: "same-origin",
      headers: imageFile ? undefined : { "Content-Type": "application/json" },
      body,
    });
    return parseApiResult<Article>(res);
  },

  async publish(id, publishedAt) {
    return this.update(id, {
      status: "published",
      ...(publishedAt ? { publishedAt } : {}),
    });
  },

  async changeStatus(id, status) {
    return this.update(id, { status });
  },

  async delete(id) {
    const res = await fetch(`/api/admin/articles/${encodeURIComponent(id)}`, {
      method: "DELETE",
      credentials: "same-origin",
    });
    return parseApiResult<void>(res);
  },
};

export const articlesService: ArticlesService = apiArticlesService;
