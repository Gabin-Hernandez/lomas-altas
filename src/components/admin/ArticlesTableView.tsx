"use client";

import { useEffect, useMemo, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import {
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Eye,
  FilePlus2,
  Loader2,
  Pencil,
  RefreshCw,
  Search,
  Trash2,
  X,
} from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import StatusBadge from "@/components/admin/StatusBadge";
import { formatAdminDate } from "@/lib/admin/articles-service";
import {
  buildRevalidationPayloadAfterDelete,
  requestBlogRevalidation,
  type BlogRevalidationPayload,
} from "@/lib/admin/revalidate-blog";
import { clientArticlesService } from "@/lib/pocketbase/articles-client";
import {
  ARTICLE_CATEGORIES,
  type AdminRole,
  type Article,
  type ArticleStatus,
} from "@/lib/admin/types";

interface ArticlesTableViewProps {
  initialArticles: Article[];
  userRole: AdminRole;
  onArticleDeleted?: (id: string) => void;
}

const PAGE_SIZE = 5;

export default function ArticlesTableView({
  initialArticles,
  userRole,
  onArticleDeleted,
}: ArticlesTableViewProps) {
  const [deletedIds, setDeletedIds] = useState<string[]>([]);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<ArticleStatus | "all">("all");
  const [categoryFilter, setCategoryFilter] = useState<string>("all");
  const [page, setPage] = useState(1);
  const [previewArticle, setPreviewArticle] = useState<Article | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [actionNotice, setActionNotice] = useState<{
    kind: "success" | "pending";
    message: string;
  } | null>(null);
  const [pendingRevalidation, setPendingRevalidation] =
    useState<BlogRevalidationPayload | null>(null);
  const [retryingRevalidation, setRetryingRevalidation] = useState(false);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return initialArticles.filter((article) => {
      if (deletedIds.includes(article.id)) return false;
      if (statusFilter !== "all" && article.status !== statusFilter) return false;
      if (categoryFilter !== "all" && article.category !== categoryFilter) return false;
      if (q) {
        const haystack = `${article.title} ${article.slug} ${article.author} ${article.category} ${article.excerpt}`.toLowerCase();
        if (!haystack.includes(q)) return false;
      }
      return true;
    });
  }, [initialArticles, deletedIds, search, statusFilter, categoryFilter]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const currentPage = Math.min(page, totalPages);
  const paginated = filtered.slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE);

  useEffect(() => {
    if (!previewArticle) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setPreviewArticle(null);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [previewArticle]);

  const hasActiveFilters =
    search.trim().length > 0 || statusFilter !== "all" || categoryFilter !== "all";

  const clearFilters = () => {
    setSearch("");
    setStatusFilter("all");
    setCategoryFilter("all");
    setPage(1);
  };

  const handleDelete = async (article: Article) => {
    if (userRole !== "admin" || deletingId) return;
    const confirmed = window.confirm(
      `¿Eliminar permanentemente el artículo "${article.title}"? Esta acción no se puede deshacer.`
    );
    if (!confirmed) return;

    setDeletingId(article.id);
    setActionError(null);
    setActionNotice(null);
    setPendingRevalidation(null);
    const result = await clientArticlesService.delete(article.id);
    setDeletingId(null);

    if (!result.ok) {
      setActionError(result.message);
      return;
    }

    setDeletedIds((prev) => [...prev, article.id]);
    onArticleDeleted?.(article.id);
    if (previewArticle?.id === article.id) {
      setPreviewArticle(null);
    }

    const revalidationPayload = buildRevalidationPayloadAfterDelete({
      articleId: article.id,
      status: article.status,
      slug: article.slug,
    });

    if (!revalidationPayload) {
      setActionNotice({
        kind: "success",
        message: "Borrador eliminado correctamente de PocketBase.",
      });
      return;
    }

    const revalResult = await requestBlogRevalidation(revalidationPayload);
    if (revalResult.ok) {
      setActionNotice({
        kind: "success",
        message: "Artículo eliminado de PocketBase y blog público actualizado.",
      });
    } else {
      console.error("[admin:revalidate] Revalidation failed after delete", {
        status: revalResult.status,
      });
      setPendingRevalidation(revalidationPayload);
      setActionNotice({
        kind: "pending",
        message: `El artículo se eliminó de PocketBase, pero la actualización del blog público quedó pendiente (${revalResult.message ?? "error de conexión"}).`,
      });
    }
  };

  const handleRetryRevalidation = async () => {
    if (!pendingRevalidation || retryingRevalidation) return;
    setRetryingRevalidation(true);
    const revalResult = await requestBlogRevalidation(pendingRevalidation);
    setRetryingRevalidation(false);

    if (revalResult.ok) {
      setPendingRevalidation(null);
      setActionNotice({
        kind: "success",
        message: "Blog público actualizado correctamente.",
      });
    } else {
      console.error("[admin:revalidate] Retry failed after delete", {
        status: revalResult.status,
      });
      setActionNotice({
        kind: "pending",
        message: `El artículo ya fue eliminado de PocketBase, pero el reintento falló (${revalResult.message ?? "error de conexión"}).`,
      });
    }
  };

  return (
    <div className="space-y-5">
      {actionError && (
        <div
          role="alert"
          className="rounded-sm border border-clay/35 bg-clay/[0.06] px-4 py-3 text-xs text-clay"
        >
          {actionError}
        </div>
      )}

      {actionNotice && (
        <div
          role="status"
          className={`flex flex-wrap items-center justify-between gap-3 rounded-sm border px-4 py-3 text-xs ${
            actionNotice.kind === "success"
              ? "border-forest/30 bg-forest/10 text-forest"
              : "border-gold-dark/35 bg-gold-light/25 text-forest"
          }`}
        >
          <span>{actionNotice.message}</span>
          {pendingRevalidation && (
            <button
              type="button"
              onClick={handleRetryRevalidation}
              disabled={retryingRevalidation}
              className="inline-flex items-center gap-1.5 rounded-sm border border-forest/30 bg-white px-3 py-1.5 font-sans text-[11px] font-medium text-forest transition-colors hover:bg-cream disabled:opacity-60"
            >
              {retryingRevalidation ? (
                <Loader2 aria-hidden className="size-3.5 animate-spin" />
              ) : (
                <RefreshCw aria-hidden className="size-3.5" />
              )}
              <span>
                {retryingRevalidation ? "Reintentando…" : "Reintentar actualización pública"}
              </span>
            </button>
          )}
        </div>
      )}

      {/* Toolbar: Search & Filters */}
      <Card className="border-forest/12 bg-white">
        <CardContent className="p-4 sm:p-5">
          <div className="grid grid-cols-1 gap-3 md:grid-cols-12">
            <div className="relative md:col-span-5">
              <label htmlFor="articles-search" className="sr-only">
                Buscar artículos
              </label>
              <Search
                aria-hidden
                className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-[#5c4a2c]/65"
              />
              <input
                id="articles-search"
                type="search"
                value={search}
                onChange={(e) => {
                  setSearch(e.target.value);
                  setPage(1);
                }}
                placeholder="Buscar por título, slug o autor…"
                className="w-full rounded-sm border border-forest/25 bg-cream/60 py-2.5 pl-9 pr-3 font-sans text-sm text-forest placeholder:text-[#5c4a2c]/60 focus:border-forest focus:bg-white focus:outline-none focus:ring-2 focus:ring-gold-dark/35"
              />
            </div>

            <div className="relative md:col-span-3">
              <label htmlFor="articles-status" className="sr-only">
                Filtrar por estado
              </label>
              <select
                id="articles-status"
                value={statusFilter}
                onChange={(e) => {
                  setStatusFilter(e.target.value as ArticleStatus | "all");
                  setPage(1);
                }}
                className="w-full appearance-none rounded-sm border border-forest/25 bg-cream/60 py-2.5 pl-3 pr-9 font-sans text-sm text-forest focus:border-forest focus:bg-white focus:outline-none focus:ring-2 focus:ring-gold-dark/35"
              >
                <option value="all">Todos los estados</option>
                <option value="published">Publicados</option>
                <option value="draft">Borradores</option>
              </select>
              <ChevronDown
                aria-hidden
                className="pointer-events-none absolute right-3 top-1/2 size-4 -translate-y-1/2 text-[#5c4a2c]/70"
              />
            </div>

            <div className="relative md:col-span-4">
              <label htmlFor="articles-category" className="sr-only">
                Filtrar por categoría
              </label>
              <select
                id="articles-category"
                value={categoryFilter}
                onChange={(e) => {
                  setCategoryFilter(e.target.value);
                  setPage(1);
                }}
                className="w-full appearance-none rounded-sm border border-forest/25 bg-cream/60 py-2.5 pl-3 pr-9 font-sans text-sm text-forest focus:border-forest focus:bg-white focus:outline-none focus:ring-2 focus:ring-gold-dark/35"
              >
                <option value="all">Todas las categorías</option>
                {ARTICLE_CATEGORIES.map((category) => (
                  <option key={category} value={category}>
                    {category}
                  </option>
                ))}
              </select>
              <ChevronDown
                aria-hidden
                className="pointer-events-none absolute right-3 top-1/2 size-4 -translate-y-1/2 text-[#5c4a2c]/70"
              />
            </div>
          </div>

          <div className="mt-3.5 flex flex-wrap items-center justify-between gap-3 border-t border-forest/10 pt-3.5 text-xs text-[#5c4a2c]">
            <p>
              Mostrando{" "}
              <span className="font-semibold text-forest">{paginated.length}</span> de{" "}
              <span className="font-semibold text-forest">{filtered.length}</span> artículos
            </p>
            {hasActiveFilters && (
              <button
                type="button"
                onClick={clearFilters}
                className="font-medium text-forest underline decoration-gold-dark/60 underline-offset-4 hover:text-forest-dark"
              >
                Limpiar filtros
              </button>
            )}
          </div>
        </CardContent>
      </Card>

      {/* Articles Table / Empty state */}
      <Card className="overflow-hidden border-forest/12 bg-white">
        {paginated.length === 0 ? (
          <CardContent className="flex flex-col items-center justify-center px-6 py-16 text-center">
            <p className="font-serif text-xl text-forest">No se encontraron artículos</p>
            <p className="mt-2 max-w-sm font-sans text-xs leading-relaxed text-[#5c4a2c]">
              {hasActiveFilters
                ? "Ajusta los criterios de búsqueda o los filtros para ver otros resultados."
                : "Todavía no hay artículos registrados en PocketBase. Crea tu primer artículo."}
            </p>
            <div className="mt-5 flex flex-wrap items-center justify-center gap-3">
              {hasActiveFilters && (
                <button
                  type="button"
                  onClick={clearFilters}
                  className="rounded-sm border border-forest/25 px-4 py-2 font-sans text-xs font-medium text-forest hover:bg-cream"
                >
                  Restablecer filtros
                </button>
              )}
              <Link
                href="/admin/articulos/nuevo"
                className="inline-flex items-center gap-2 rounded-sm bg-forest px-4 py-2 font-sans text-xs font-medium text-cream hover:bg-forest-dark"
              >
                <FilePlus2 aria-hidden className="size-3.5" />
                Nuevo artículo
              </Link>
            </div>
          </CardContent>
        ) : (
          <>
            {/* Desktop Table */}
            <div className="hidden overflow-x-auto md:block">
              <table className="w-full border-collapse text-left">
                <thead>
                  <tr className="border-b border-forest/12 bg-cream/70 font-sans text-[10px] font-semibold uppercase tracking-[0.18em] text-[#5c4a2c]">
                    <th scope="col" className="px-5 py-3.5">
                      Artículo
                    </th>
                    <th scope="col" className="px-4 py-3.5">
                      Categoría
                    </th>
                    <th scope="col" className="px-4 py-3.5">
                      Modificación
                    </th>
                    <th scope="col" className="px-4 py-3.5">
                      Estado
                    </th>
                    <th scope="col" className="px-5 py-3.5 text-right">
                      Acciones
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-forest/10 font-sans text-sm">
                  {paginated.map((article) => (
                    <tr key={article.id} className="transition-colors hover:bg-cream/45">
                      <td className="px-5 py-4">
                        <div className="flex items-center gap-3.5">
                          <div className="relative h-12 w-16 shrink-0 overflow-hidden rounded-sm border border-forest/10 bg-cream-dark">
                            {article.featuredImage ? (
                              <Image
                                src={article.featuredImage}
                                alt={article.featuredImageAlt ?? article.title}
                                fill
                                unoptimized={article.featuredImage.startsWith("http://127.0.0.1")}
                                sizes="64px"
                                className="object-cover"
                              />
                            ) : (
                              <div className="flex h-full items-center justify-center text-[10px] text-[#5c4a2c]/60">
                                Sin img
                              </div>
                            )}
                          </div>
                          <div className="min-w-0 max-w-md">
                            {userRole === "admin" || article.status === "draft" ? (
                              <Link
                                href={`/admin/articulos/editar/?id=${encodeURIComponent(article.id)}`}
                                className="line-clamp-1 font-medium text-forest hover:underline"
                              >
                                {article.title}
                              </Link>
                            ) : (
                              <span className="line-clamp-1 font-medium text-forest">
                                {article.title}
                              </span>
                            )}
                            <p className="mt-0.5 truncate text-xs text-[#5c4a2c]/80">
                              /blog/{article.slug}
                              {article.author ? ` · ${article.author}` : ""}
                            </p>
                          </div>
                        </div>
                      </td>
                      <td className="whitespace-nowrap px-4 py-4 text-xs text-[#5c4a2c]">
                        {article.category || "Sin categoría"}
                      </td>
                      <td className="whitespace-nowrap px-4 py-4 text-xs text-[#5c4a2c]">
                        <p className="font-medium text-forest">
                          {formatAdminDate(article.updatedAt)}
                        </p>
                        <p className="text-[11px] text-[#5c4a2c]/75">
                          Creado {formatAdminDate(article.createdAt)}
                        </p>
                      </td>
                      <td className="whitespace-nowrap px-4 py-4">
                        <StatusBadge status={article.status} />
                      </td>
                      <td className="whitespace-nowrap px-5 py-4 text-right">
                        <div className="inline-flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => setPreviewArticle(article)}
                            className="inline-flex items-center gap-1.5 rounded-sm border border-forest/20 px-2.5 py-1.5 text-xs font-medium text-forest transition-colors hover:bg-cream"
                          >
                            <Eye aria-hidden className="size-3.5" />
                            Consultar
                          </button>
                          {(userRole === "admin" || article.status === "draft") && (
                            <Link
                              href={`/admin/articulos/editar/?id=${encodeURIComponent(article.id)}`}
                              className="inline-flex items-center gap-1.5 rounded-sm bg-forest px-2.5 py-1.5 text-xs font-medium text-cream transition-colors hover:bg-forest-dark"
                            >
                              <Pencil aria-hidden className="size-3.5" />
                              Editar
                            </Link>
                          )}
                          {userRole === "admin" && (
                            <button
                              type="button"
                              disabled={deletingId === article.id}
                              onClick={() => void handleDelete(article)}
                              aria-label={`Eliminar ${article.title}`}
                              className="inline-flex items-center justify-center rounded-sm border border-clay/30 p-1.5 text-clay transition-colors hover:bg-clay hover:text-white disabled:opacity-50"
                            >
                              <Trash2 aria-hidden className="size-3.5" />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Mobile Cards */}
            <ul className="divide-y divide-forest/10 md:hidden">
              {paginated.map((article) => (
                <li key={article.id} className="space-y-3 p-4">
                  <div className="flex items-start gap-3">
                    <div className="relative h-14 w-20 shrink-0 overflow-hidden rounded-sm border border-forest/10 bg-cream-dark">
                      {article.featuredImage ? (
                        <Image
                          src={article.featuredImage}
                          alt={article.featuredImageAlt ?? article.title}
                          fill
                          unoptimized={article.featuredImage.startsWith("http://127.0.0.1")}
                          sizes="80px"
                          className="object-cover"
                        />
                      ) : (
                        <div className="flex h-full items-center justify-center text-[10px] text-[#5c4a2c]/60">
                          Sin img
                        </div>
                      )}
                    </div>
                    <div className="min-w-0 flex-1">
                      <StatusBadge status={article.status} />
                      {userRole === "admin" || article.status === "draft" ? (
                        <Link
                          href={`/admin/articulos/editar/?id=${encodeURIComponent(article.id)}`}
                          className="mt-1.5 block font-sans text-sm font-medium leading-snug text-forest hover:underline"
                        >
                          {article.title}
                        </Link>
                      ) : (
                        <span className="mt-1.5 block font-sans text-sm font-medium leading-snug text-forest">
                          {article.title}
                        </span>
                      )}
                      <p className="mt-1 text-xs text-[#5c4a2c]">
                        {article.category || "Sin categoría"} · Actualizado{" "}
                        {formatAdminDate(article.updatedAt)}
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => setPreviewArticle(article)}
                      className="flex flex-1 items-center justify-center gap-1.5 rounded-sm border border-forest/20 px-3 py-2 text-xs font-medium text-forest hover:bg-cream"
                    >
                      <Eye aria-hidden className="size-3.5" />
                      Consultar
                    </button>
                    {(userRole === "admin" || article.status === "draft") && (
                      <Link
                        href={`/admin/articulos/editar/?id=${encodeURIComponent(article.id)}`}
                        className="flex flex-1 items-center justify-center gap-1.5 rounded-sm bg-forest px-3 py-2 text-xs font-medium text-cream hover:bg-forest-dark"
                      >
                        <Pencil aria-hidden className="size-3.5" />
                        Editar
                      </Link>
                    )}
                    {userRole === "admin" && (
                      <button
                        type="button"
                        disabled={deletingId === article.id}
                        onClick={() => void handleDelete(article)}
                        aria-label={`Eliminar ${article.title}`}
                        className="inline-flex items-center justify-center rounded-sm border border-clay/30 p-2 text-clay hover:bg-clay hover:text-white disabled:opacity-50"
                      >
                        <Trash2 aria-hidden className="size-3.5" />
                      </button>
                    )}
                  </div>
                </li>
              ))}
            </ul>

            {/* Pagination footer */}
            <div className="flex items-center justify-between border-t border-forest/12 bg-cream/50 px-5 py-3.5 text-xs text-[#5c4a2c]">
              <span>
                Página <strong className="text-forest">{currentPage}</strong> de{" "}
                <strong className="text-forest">{totalPages}</strong>
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={currentPage <= 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  className="inline-flex items-center gap-1 rounded-sm border border-forest/20 bg-white px-3 py-1.5 font-medium text-forest transition-colors hover:bg-cream disabled:cursor-not-allowed disabled:opacity-45"
                >
                  <ChevronLeft aria-hidden className="size-3.5" />
                  Anterior
                </button>
                <button
                  type="button"
                  disabled={currentPage >= totalPages}
                  onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                  className="inline-flex items-center gap-1 rounded-sm border border-forest/20 bg-white px-3 py-1.5 font-medium text-forest transition-colors hover:bg-cream disabled:cursor-not-allowed disabled:opacity-45"
                >
                  Siguiente
                  <ChevronRight aria-hidden className="size-3.5" />
                </button>
              </div>
            </div>
          </>
        )}
      </Card>

      {/* Read-only Quick Preview Modal */}
      {previewArticle && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="preview-article-title"
          className="fixed inset-0 z-50 flex items-center justify-center p-4 sm:p-6"
        >
          <div
            className="fixed inset-0 bg-forest-deeper/65 backdrop-blur-xs"
            onClick={() => setPreviewArticle(null)}
          />
          <div className="relative z-10 flex max-h-[88vh] w-full max-w-2xl flex-col overflow-hidden rounded-sm border border-forest/15 bg-white shadow-2xl">
            <div className="flex items-start justify-between gap-4 border-b border-forest/12 bg-cream/70 px-6 py-4">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <StatusBadge status={previewArticle.status} />
                  <span className="font-sans text-[11px] font-medium text-[#5c4a2c]">
                    {previewArticle.category || "Sin categoría"}
                  </span>
                </div>
                <h2
                  id="preview-article-title"
                  className="mt-2 font-serif text-xl font-medium text-forest"
                >
                  {previewArticle.title}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setPreviewArticle(null)}
                aria-label="Cerrar vista previa"
                className="rounded-sm p-1.5 text-[#5c4a2c] hover:bg-forest/10 hover:text-forest"
              >
                <X className="size-5" />
              </button>
            </div>

            <div className="space-y-5 overflow-y-auto px-6 py-5">
              {previewArticle.featuredImage && (
                <div className="relative aspect-[16/9] w-full overflow-hidden rounded-sm border border-forest/10 bg-cream-dark">
                  <Image
                    src={previewArticle.featuredImage}
                    alt={previewArticle.featuredImageAlt ?? previewArticle.title}
                    fill
                    unoptimized={previewArticle.featuredImage.startsWith("http://127.0.0.1")}
                    sizes="(max-width: 768px) 100vw, 640px"
                    className="object-cover"
                  />
                </div>
              )}

              <div className="flex flex-wrap gap-x-5 gap-y-1.5 border-y border-forest/10 py-3 font-sans text-xs text-[#5c4a2c]">
                <span>
                  <strong className="text-forest">Autor:</strong>{" "}
                  {previewArticle.author || "Sin autor"}
                </span>
                <span className="break-all">
                  <strong className="text-forest">Slug:</strong> /blog/{previewArticle.slug}
                </span>
                <span>
                  <strong className="text-forest">Publicación:</strong>{" "}
                  {formatAdminDate(previewArticle.publishedAt)}
                </span>
              </div>

              <p className="font-serif text-base italic leading-relaxed text-[#5c4a2c]">
                {previewArticle.excerpt}
              </p>

              <div className="space-y-3 font-sans text-sm leading-relaxed text-forest/90">
                {previewArticle.content.split(/\n\n+/).map((paragraph, idx) => (
                  <p key={idx}>{paragraph}</p>
                ))}
              </div>
            </div>

            <div className="flex items-center justify-end gap-3 border-t border-forest/12 bg-cream/60 px-6 py-3.5">
              <button
                type="button"
                onClick={() => setPreviewArticle(null)}
                className="rounded-sm border border-forest/20 bg-white px-4 py-2 font-sans text-xs font-medium text-forest hover:bg-cream"
              >
                Cerrar
              </button>
              {(userRole === "admin" || previewArticle.status === "draft") && (
                <Link
                  href={`/admin/articulos/editar/?id=${encodeURIComponent(previewArticle.id)}`}
                  className="inline-flex items-center gap-1.5 rounded-sm bg-forest px-4 py-2 font-sans text-xs font-medium text-cream hover:bg-forest-dark"
                >
                  <Pencil aria-hidden className="size-3.5" />
                  Editar artículo
                </Link>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
