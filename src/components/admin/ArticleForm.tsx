"use client";

import { useEffect, useRef, useState, type ChangeEvent, type FormEvent } from "react";
import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  ArrowLeft,
  CheckCircle2,
  ChevronDown,
  Eye,
  FileEdit,
  Globe,
  Image as ImageIcon,
  Info,
  Loader2,
  RefreshCw,
  Send,
  Trash2,
  UploadCloud,
} from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import StatusBadge from "@/components/admin/StatusBadge";
import {
  formatAdminDate,
  generateSlug,
  validateArticleInput,
} from "@/lib/admin/articles-service";
import {
  buildRevalidationPayloadAfterSave,
  requestBlogRevalidation,
  type BlogRevalidationPayload,
} from "@/lib/admin/revalidate-blog";
import {
  createArticle,
  publishArticle,
  unpublishArticle,
  updateArticle,
  type ClientArticleUpdateInput,
} from "@/lib/pocketbase/articles-client";
import {
  ARTICLE_CATEGORIES,
  ARTICLE_STATUS_LABELS,
  type AdminRole,
  type Article,
  type ArticleFormInput,
  type ArticleStatus,
} from "@/lib/admin/types";

interface ArticleFormProps {
  mode: "create" | "edit";
  initialArticle?: Article;
  userRole: AdminRole;
}

const ALLOWED_IMAGE_TYPES = ["image/jpeg", "image/png", "image/webp", "image/avif"];
const MAX_IMAGE_SIZE = 5 * 1024 * 1024;

const LABEL_CLASS =
  "font-sans text-[11px] font-semibold uppercase tracking-[0.16em] text-[#5c4a2c]";

const INPUT_CLASS =
  "mt-1.5 w-full rounded-sm border border-forest/30 bg-cream/60 px-3.5 py-2.5 font-sans text-sm text-forest placeholder:text-[#5c4a2c]/60 transition-colors focus:border-forest focus:bg-white focus:outline-none focus:ring-2 focus:ring-gold-dark/35 aria-[invalid=true]:border-clay disabled:cursor-not-allowed disabled:opacity-60";

const SELECT_CLASS =
  "w-full appearance-none rounded-sm border border-forest/30 bg-cream/60 py-2.5 pl-3.5 pr-9 font-sans text-sm text-forest transition-colors focus:border-forest focus:bg-white focus:outline-none focus:ring-2 focus:ring-gold-dark/35 aria-[invalid=true]:border-clay disabled:cursor-not-allowed disabled:opacity-60";

function todayIsoDate(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  const d = String(now.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function buildInitialValues(article?: Article): ArticleFormInput {
  if (!article) {
    return {
      title: "",
      slug: "",
      excerpt: "",
      content: "",
      contentFormat: "plain",
      featuredImage: "",
      featuredImageAlt: "",
      category: ARTICLE_CATEGORIES[0],
      tags: [],
      author: "Equipo Editorial Lomas Altas",
      publishedAt: "",
      status: "draft",
      seoTitle: "",
      seoDescription: "",
    };
  }

  return {
    title: article.title,
    slug: article.slug,
    excerpt: article.excerpt,
    content: article.content,
    contentFormat: article.contentFormat ?? "plain",
    featuredImage: article.featuredImage,
    featuredImageAlt: article.featuredImageAlt ?? "",
    category: article.category || ARTICLE_CATEGORIES[0],
    tags: article.tags ?? [],
    author: article.author,
    publishedAt: article.publishedAt ?? "",
    status: article.status,
    seoTitle: article.seo?.title ?? "",
    seoDescription: article.seo?.description ?? "",
  };
}

export default function ArticleForm({ mode, initialArticle, userRole }: ArticleFormProps) {
  const router = useRouter();
  const isAdmin = userRole === "admin";
  const isLockedForEditor = !isAdmin && mode === "edit" && initialArticle?.status === "published";

  const [values, setValues] = useState<ArticleFormInput>(() =>
    buildInitialValues(initialArticle)
  );
  const [persistedValues, setPersistedValues] = useState<ArticleFormInput>(() =>
    buildInitialValues(initialArticle)
  );
  const [persistedStatus, setPersistedStatus] = useState<ArticleStatus>(
    initialArticle?.status ?? "draft"
  );
  const [slugEditedManually, setSlugEditedManually] = useState(mode === "edit");
  const [touched, setTouched] = useState<Partial<Record<keyof ArticleFormInput, boolean>>>({});
  const [submitted, setSubmitted] = useState(false);
  const [contentTab, setContentTab] = useState<"write" | "preview">("write");
  const [submittingAction, setSubmittingAction] = useState<ArticleStatus | null>(null);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [removeFeaturedImage, setRemoveFeaturedImage] = useState(false);
  const [localPreviewUrl, setLocalPreviewUrl] = useState<string | null>(null);
  const [fileError, setFileError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{
    kind: "pending" | "error" | "success";
    title: string;
    message: string;
  } | null>(null);
  const [pendingRevalidation, setPendingRevalidation] =
    useState<BlogRevalidationPayload | null>(null);
  const [retryingRevalidation, setRetryingRevalidation] = useState(false);
  const [createdArticleId, setCreatedArticleId] = useState<string | null>(null);

  const topAnchorRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    return () => {
      if (localPreviewUrl) URL.revokeObjectURL(localPreviewUrl);
    };
  }, [localPreviewUrl]);

  const errors = validateArticleInput(values);
  const fieldError = (field: keyof ArticleFormInput): string | undefined =>
    touched[field] || submitted ? errors[field] : undefined;

  const markTouched = (field: keyof ArticleFormInput) => {
    setTouched((prev) => ({ ...prev, [field]: true }));
  };

  const updateField = <K extends keyof ArticleFormInput>(
    field: K,
    value: ArticleFormInput[K]
  ) => {
    setValues((prev) => ({ ...prev, [field]: value }));
  };

  const handleTitleChange = (title: string) => {
    setValues((prev) => ({
      ...prev,
      title,
      slug: !slugEditedManually && mode === "create" ? generateSlug(title) : prev.slug,
    }));
  };

  const handleFileChange = (event: ChangeEvent<HTMLInputElement>) => {
    setFileError(null);
    const file = event.target.files?.[0] ?? null;
    if (!file) {
      setSelectedFile(null);
      setLocalPreviewUrl(null);
      return;
    }

    if (!ALLOWED_IMAGE_TYPES.includes(file.type)) {
      setFileError("Formato no permitido. Usa JPEG, PNG, WebP o AVIF (SVG no permitido).");
      event.target.value = "";
      return;
    }

    if (file.size > MAX_IMAGE_SIZE) {
      setFileError("La imagen supera el límite máximo de 5 MB.");
      event.target.value = "";
      return;
    }

    if (localPreviewUrl) URL.revokeObjectURL(localPreviewUrl);
    setSelectedFile(file);
    setRemoveFeaturedImage(false);
    setLocalPreviewUrl(URL.createObjectURL(file));
  };

  const handleRemoveImage = () => {
    if (isLockedForEditor) return;
    setFileError(null);
    if (localPreviewUrl) {
      URL.revokeObjectURL(localPreviewUrl);
      setLocalPreviewUrl(null);
    }
    setSelectedFile(null);
    if (values.featuredImage) {
      setRemoveFeaturedImage(true);
    }
  };

  const buildPartialPatch = (candidate: ArticleFormInput): ClientArticleUpdateInput => {
    const patch: ClientArticleUpdateInput = {};
    if (candidate.title !== persistedValues.title) patch.title = candidate.title;
    if (candidate.slug !== persistedValues.slug) patch.slug = candidate.slug;
    if (candidate.excerpt !== persistedValues.excerpt) patch.excerpt = candidate.excerpt;
    if (candidate.content !== persistedValues.content) patch.content = candidate.content;
    if (candidate.contentFormat !== persistedValues.contentFormat) {
      patch.contentFormat = candidate.contentFormat;
    }
    if (candidate.featuredImageAlt !== persistedValues.featuredImageAlt) {
      patch.featuredImageAlt = candidate.featuredImageAlt;
    }
    if (candidate.category !== persistedValues.category) patch.category = candidate.category;
    if (candidate.author !== persistedValues.author) patch.author = candidate.author;
    if (candidate.seoTitle !== persistedValues.seoTitle) patch.seoTitle = candidate.seoTitle;
    if (candidate.seoDescription !== persistedValues.seoDescription) {
      patch.seoDescription = candidate.seoDescription;
    }
    if (JSON.stringify(candidate.tags ?? []) !== JSON.stringify(persistedValues.tags ?? [])) {
      patch.tags = candidate.tags;
    }
    if (isAdmin && candidate.publishedAt !== persistedValues.publishedAt) {
      patch.publishedAt = candidate.publishedAt;
    }
    return patch;
  };

  const scrollToFeedback = () => {
    topAnchorRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" });
  };

  const handleAction = async (targetStatus: ArticleStatus) => {
    if (submittingAction || isLockedForEditor) return;

    const effectiveStatus: ArticleStatus = isAdmin ? targetStatus : "draft";
    const resolvedPublishedAt =
      effectiveStatus === "published"
        ? values.publishedAt || todayIsoDate()
        : isAdmin
        ? values.publishedAt
        : "";

    const candidateValues: ArticleFormInput = {
      ...values,
      status: effectiveStatus,
      publishedAt: resolvedPublishedAt,
    };

    setSubmitted(true);
    setFeedback(null);

    const validationErrors = validateArticleInput(candidateValues);
    if (Object.keys(validationErrors).length > 0) {
      setFeedback({
        kind: "error",
        title: "Revisa los campos obligatorios",
        message: "Corrige los campos señalados antes de continuar.",
      });
      scrollToFeedback();
      return;
    }

    setSubmittingAction(effectiveStatus);

    let result;
    if (mode === "create") {
      result = await createArticle(candidateValues, { imageFile: selectedFile });
    } else {
      const articleId = initialArticle?.id ?? "";
      const patch = buildPartialPatch(candidateValues);
      const hasContentOrImageChanges =
        Object.keys(patch).length > 0 || Boolean(selectedFile) || removeFeaturedImage;
      const isPublishing = isAdmin && effectiveStatus === "published" && persistedStatus !== "published";
      const isUnpublishing = isAdmin && effectiveStatus === "draft" && persistedStatus === "published";

      if (isPublishing) {
        // Save modified fields/image first if any, then invoke explicit publishArticle
        if (hasContentOrImageChanges) {
          const { publishedAt: _omitPub, ...contentOnlyPatch } = patch;
          void _omitPub;
          if (Object.keys(contentOnlyPatch).length > 0 || selectedFile || removeFeaturedImage) {
            const preSave = await updateArticle(articleId, contentOnlyPatch, {
              imageFile: selectedFile,
              removeFeaturedImage,
            });
            if (!preSave.ok) {
              setSubmittingAction(null);
              setFeedback({
                kind: "error",
                title: "No se pudo completar la operación",
                message: preSave.message,
              });
              scrollToFeedback();
              return;
            }
          }
        }
        result = await publishArticle(articleId, resolvedPublishedAt);
      } else if (isUnpublishing) {
        if (hasContentOrImageChanges) {
          const { publishedAt: _omitPub, ...contentOnlyPatch } = patch;
          void _omitPub;
          if (Object.keys(contentOnlyPatch).length > 0 || selectedFile || removeFeaturedImage) {
            const preSave = await updateArticle(articleId, contentOnlyPatch, {
              imageFile: selectedFile,
              removeFeaturedImage,
            });
            if (!preSave.ok) {
              setSubmittingAction(null);
              setFeedback({
                kind: "error",
                title: "No se pudo completar la operación",
                message: preSave.message,
              });
              scrollToFeedback();
              return;
            }
          }
        }
        result = await unpublishArticle(articleId);
      } else {
        result = await updateArticle(articleId, patch, {
          imageFile: selectedFile,
          removeFeaturedImage,
        });
      }
    }

    setSubmittingAction(null);

    if (result.ok) {
      const previousStatus = mode === "create" ? null : persistedStatus;
      const previousSlug = mode === "create" ? undefined : persistedValues.slug;
      const refreshedValues = buildInitialValues(result.data);
      setValues(refreshedValues);
      setPersistedValues(refreshedValues);
      setPersistedStatus(result.data.status);
      setSelectedFile(null);
      setRemoveFeaturedImage(false);
      setPendingRevalidation(null);
      if (localPreviewUrl) {
        URL.revokeObjectURL(localPreviewUrl);
        setLocalPreviewUrl(null);
      }

      const revalidationPayload = isAdmin
        ? buildRevalidationPayloadAfterSave({
            mode,
            articleId: result.data.id,
            previousStatus,
            nextStatus: result.data.status,
            previousSlug,
            nextSlug: result.data.slug,
          })
        : null;

      if (!revalidationPayload) {
        setFeedback({
          kind: "success",
          title:
            result.data.status === "published" ? "Artículo publicado" : "Borrador guardado",
          message: "Los cambios se guardaron correctamente en PocketBase.",
        });
        if (mode === "create") {
          router.replace(`/admin/articulos/editar/?id=${encodeURIComponent(result.data.id)}`);
        }
      } else {
        const revalResult = await requestBlogRevalidation(revalidationPayload);
        if (revalResult.ok) {
          setFeedback({
            kind: "success",
            title:
              result.data.status === "published"
                ? "Artículo publicado y blog actualizado"
                : "Artículo despublicado y blog actualizado",
            message:
              "Los cambios se guardaron en PocketBase y la actualización inmediata del blog público se solicitó correctamente.",
          });
          if (mode === "create") {
            router.replace(`/admin/articulos/editar/?id=${encodeURIComponent(result.data.id)}`);
          }
        } else {
          console.error("[admin:revalidate] Revalidation failed after save", {
            action: revalidationPayload.action,
            status: revalResult.status,
          });
          setPendingRevalidation(revalidationPayload);
          if (mode === "create") {
            setCreatedArticleId(result.data.id);
          }
          setFeedback({
            kind: "pending",
            title: "Guardado en PocketBase — actualización pública pendiente",
            message: `El artículo se guardó correctamente en PocketBase, pero no se pudo actualizar el blog público (${revalResult.message ?? "error de conexión"}). Puedes reintentar sin volver a guardar.`,
          });
        }
      }
    } else {
      setFeedback({
        kind: "error",
        title: "No se pudo completar la operación",
        message: result.message,
      });
    }

    scrollToFeedback();
  };

  const handleRetryRevalidation = async () => {
    if (!pendingRevalidation || retryingRevalidation) return;
    setRetryingRevalidation(true);
    const revalResult = await requestBlogRevalidation(pendingRevalidation);
    setRetryingRevalidation(false);

    if (revalResult.ok) {
      setPendingRevalidation(null);
      setFeedback({
        kind: "success",
        title: "Blog público actualizado",
        message: "La actualización inmediata del blog público se completó correctamente.",
      });
      if (mode === "create" && createdArticleId) {
        router.replace(`/admin/articulos/editar/?id=${encodeURIComponent(createdArticleId)}`);
      }
    } else {
      console.error("[admin:revalidate] Retry failed", {
        action: pendingRevalidation.action,
        status: revalResult.status,
      });
      setFeedback({
        kind: "pending",
        title: "Guardado en PocketBase — actualización pública aún pendiente",
        message: `El artículo sigue guardado en PocketBase, pero el reintento falló (${revalResult.message ?? "error de conexión"}).`,
      });
    }
  };

  const handleFormSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    void handleAction(isAdmin ? values.status : "draft");
  };

  const wordCount = values.content.trim()
    ? values.content.trim().split(/\s+/).length
    : 0;

  const previewSrc = localPreviewUrl || (removeFeaturedImage ? "" : values.featuredImage);

  return (
    <form noValidate onSubmit={handleFormSubmit} className="form-lomas space-y-6">
      <div ref={topAnchorRef} className="scroll-mt-24" />

      {/* Top action bar */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <Link
          href="/admin/articulos"
          className="inline-flex items-center gap-1.5 font-sans text-xs font-medium text-[#5c4a2c] hover:text-forest"
        >
          <ArrowLeft aria-hidden className="size-3.5" />
          <span>Volver al listado de artículos</span>
        </Link>

        <div className="flex flex-wrap items-center gap-2.5">
          {mode === "edit" && initialArticle && (
            <span className="hidden font-sans text-xs text-[#5c4a2c] sm:inline">
              ID:{" "}
              <code className="rounded bg-cream-dark px-1.5 py-0.5 text-forest">
                {initialArticle.id}
              </code>
            </span>
          )}
          <StatusBadge status={persistedStatus} />
        </div>
      </div>

      {isLockedForEditor && (
        <div
          role="status"
          className="flex items-start gap-3 rounded-sm border border-gold-dark/35 bg-gold-light/25 px-4 py-3.5 text-xs leading-relaxed text-forest"
        >
          <Info aria-hidden className="mt-0.5 size-4 shrink-0 text-gold-dark" />
          <div>
            <p className="font-semibold">Artículo publicado — solo lectura para editores</p>
            <p className="mt-0.5 text-[#5c4a2c]">
              Solo un administrador puede modificar o despublicar un artículo ya publicado.
            </p>
          </div>
        </div>
      )}

      {/* Feedback banner */}
      {feedback && (
        <div
          role={feedback.kind === "error" ? "alert" : "status"}
          className={`flex items-start gap-3 rounded-sm border px-4 py-3.5 text-xs leading-relaxed ${
            feedback.kind === "error"
              ? "border-clay/35 bg-clay/[0.06] text-clay"
              : feedback.kind === "success"
              ? "border-forest/30 bg-forest/10 text-forest"
              : "border-gold-dark/35 bg-gold-light/25 text-forest"
          }`}
        >
          {feedback.kind === "error" ? (
            <AlertCircle aria-hidden className="mt-0.5 size-4 shrink-0" />
          ) : feedback.kind === "success" ? (
            <CheckCircle2 aria-hidden className="mt-0.5 size-4 shrink-0" />
          ) : (
            <Info aria-hidden className="mt-0.5 size-4 shrink-0 text-gold-dark" />
          )}
          <div className="flex-1">
            <p className="font-semibold">{feedback.title}</p>
            <p className="mt-0.5 opacity-90">{feedback.message}</p>
            {pendingRevalidation && (
              <button
                type="button"
                onClick={handleRetryRevalidation}
                disabled={retryingRevalidation}
                className="mt-2.5 inline-flex items-center gap-1.5 rounded-sm border border-forest/30 bg-white px-3 py-1.5 font-sans text-[11px] font-medium text-forest transition-colors hover:bg-cream disabled:opacity-60"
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
        </div>
      )}

      {/* Two-column editorial layout */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Main content column */}
        <div className="space-y-6 lg:col-span-8">
          <Card className="border-forest/12 bg-white">
            <CardHeader className="pb-4">
              <CardTitle className="font-serif text-xl font-medium text-forest">
                Contenido principal
              </CardTitle>
              <CardDescription className="font-sans text-xs text-[#5c4a2c]">
                Define el título, la dirección amigable, el extracto y el cuerpo del artículo.
              </CardDescription>
            </CardHeader>

            <CardContent className="space-y-5">
              {/* Title */}
              <div>
                <label htmlFor="art-title" className={LABEL_CLASS}>
                  Título <span className="text-clay">*</span>
                </label>
                <input
                  id="art-title"
                  name="title"
                  type="text"
                  disabled={isLockedForEditor}
                  value={values.title}
                  placeholder="Ej. Arquitectura de jardineras corridas en Lomas Altas"
                  aria-invalid={Boolean(fieldError("title"))}
                  aria-describedby={fieldError("title") ? "art-title-error" : undefined}
                  onChange={(e) => handleTitleChange(e.target.value)}
                  onBlur={() => markTouched("title")}
                  className={INPUT_CLASS}
                />
                {fieldError("title") && (
                  <p id="art-title-error" className="mt-1.5 flex items-center gap-1.5 text-xs text-clay">
                    <AlertCircle aria-hidden className="size-3.5 shrink-0" />
                    {fieldError("title")}
                  </p>
                )}
              </div>

              {/* Slug */}
              <div>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label htmlFor="art-slug" className={LABEL_CLASS}>
                    Slug / URL amigable <span className="text-clay">*</span>
                  </label>
                  <button
                    type="button"
                    disabled={isLockedForEditor}
                    onClick={() => {
                      updateField("slug", generateSlug(values.title));
                      setSlugEditedManually(false);
                    }}
                    className="inline-flex items-center gap-1 font-sans text-[11px] font-medium text-[#5c4a2c] hover:text-forest disabled:opacity-50"
                  >
                    <RefreshCw aria-hidden className="size-3" />
                    Generar desde título
                  </button>
                </div>
                <div className="mt-1.5 flex items-stretch overflow-hidden rounded-sm border border-forest/30 bg-cream/60 focus-within:border-forest focus-within:bg-white focus-within:ring-2 focus-within:ring-gold-dark/35">
                  <span className="flex shrink-0 items-center border-r border-forest/15 bg-cream-dark/70 px-3 font-sans text-xs text-[#5c4a2c]">
                    /blog/
                  </span>
                  <input
                    id="art-slug"
                    name="slug"
                    type="text"
                    disabled={isLockedForEditor}
                    value={values.slug}
                    placeholder="arquitectura-jardineras-corridas"
                    aria-invalid={Boolean(fieldError("slug"))}
                    aria-describedby={fieldError("slug") ? "art-slug-error" : undefined}
                    onChange={(e) => {
                      setSlugEditedManually(true);
                      updateField("slug", e.target.value);
                    }}
                    onBlur={() => markTouched("slug")}
                    className="min-w-0 flex-1 bg-transparent px-3 py-2.5 font-sans text-sm text-forest placeholder:text-[#5c4a2c]/60 focus:outline-none disabled:opacity-60"
                  />
                </div>
                {fieldError("slug") && (
                  <p id="art-slug-error" className="mt-1.5 flex items-center gap-1.5 text-xs text-clay">
                    <AlertCircle aria-hidden className="size-3.5 shrink-0" />
                    {fieldError("slug")}
                  </p>
                )}
              </div>

              {/* Excerpt */}
              <div>
                <div className="flex items-center justify-between">
                  <label htmlFor="art-excerpt" className={LABEL_CLASS}>
                    Extracto <span className="text-clay">*</span>
                  </label>
                  <span className="font-sans text-[11px] tabular-nums text-[#5c4a2c]/80">
                    {values.excerpt.length}/320
                  </span>
                </div>
                <textarea
                  id="art-excerpt"
                  name="excerpt"
                  rows={3}
                  disabled={isLockedForEditor}
                  value={values.excerpt}
                  placeholder="Resumen breve que aparecerá en el listado del blog y en metadatos de vista previa."
                  aria-invalid={Boolean(fieldError("excerpt"))}
                  aria-describedby={fieldError("excerpt") ? "art-excerpt-error" : undefined}
                  onChange={(e) => updateField("excerpt", e.target.value)}
                  onBlur={() => markTouched("excerpt")}
                  className={`${INPUT_CLASS} resize-y`}
                />
                {fieldError("excerpt") && (
                  <p id="art-excerpt-error" className="mt-1.5 flex items-center gap-1.5 text-xs text-clay">
                    <AlertCircle aria-hidden className="size-3.5 shrink-0" />
                    {fieldError("excerpt")}
                  </p>
                )}
              </div>

              {/* Content with Write/Preview tabs */}
              <div>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label htmlFor="art-content" className={LABEL_CLASS}>
                    Contenido del artículo <span className="text-clay">*</span>
                  </label>
                  <div className="inline-flex rounded-sm border border-forest/20 bg-cream/60 p-0.5 text-[11px]">
                    <button
                      type="button"
                      onClick={() => setContentTab("write")}
                      className={`inline-flex items-center gap-1 rounded-xs px-2.5 py-1 font-medium transition-colors hover:transform-none ${
                        contentTab === "write"
                          ? "bg-forest text-cream"
                          : "text-[#5c4a2c] hover:text-forest"
                      }`}
                    >
                      <FileEdit aria-hidden className="size-3" />
                      Escribir
                    </button>
                    <button
                      type="button"
                      onClick={() => setContentTab("preview")}
                      className={`inline-flex items-center gap-1 rounded-xs px-2.5 py-1 font-medium transition-colors hover:transform-none ${
                        contentTab === "preview"
                          ? "bg-forest text-cream"
                          : "text-[#5c4a2c] hover:text-forest"
                      }`}
                    >
                      <Eye aria-hidden className="size-3" />
                      Vista previa
                    </button>
                  </div>
                </div>

                {contentTab === "write" ? (
                  <textarea
                    id="art-content"
                    name="content"
                    rows={12}
                    disabled={isLockedForEditor}
                    value={values.content}
                    placeholder="Redacta aquí el contenido completo del artículo. Separa los párrafos con una línea en blanco…"
                    aria-invalid={Boolean(fieldError("content"))}
                    aria-describedby={fieldError("content") ? "art-content-error" : undefined}
                    onChange={(e) => updateField("content", e.target.value)}
                    onBlur={() => markTouched("content")}
                    className={`${INPUT_CLASS} resize-y leading-relaxed`}
                  />
                ) : (
                  <div className="mt-1.5 min-h-[18rem] rounded-sm border border-forest/20 bg-cream/40 p-5">
                    {values.content.trim() ? (
                      <div className="space-y-3 font-sans text-sm leading-relaxed text-forest/90">
                        {values.content.split(/\n\n+/).map((paragraph, idx) => (
                          <p key={idx}>{paragraph}</p>
                        ))}
                      </div>
                    ) : (
                      <p className="font-sans text-xs italic text-[#5c4a2c]/70">
                        Aún no hay contenido para previsualizar.
                      </p>
                    )}
                  </div>
                )}

                <div className="mt-1.5 flex items-center justify-between text-[11px] text-[#5c4a2c]/80">
                  <span>Separa párrafos con doble salto de línea.</span>
                  <span className="shrink-0 tabular-nums">{wordCount} palabras</span>
                </div>

                {fieldError("content") && (
                  <p id="art-content-error" className="mt-1.5 flex items-center gap-1.5 text-xs text-clay">
                    <AlertCircle aria-hidden className="size-3.5 shrink-0" />
                    {fieldError("content")}
                  </p>
                )}
              </div>
            </CardContent>
          </Card>

          {/* Optional SEO Metadata Card */}
          <Card className="border-forest/12 bg-white">
            <CardHeader className="pb-4">
              <div className="flex items-center gap-2">
                <Globe aria-hidden className="size-4 text-gold-dark" />
                <CardTitle className="font-serif text-lg font-medium text-forest">
                  Metadatos SEO (opcional)
                </CardTitle>
              </div>
              <CardDescription className="font-sans text-xs text-[#5c4a2c]">
                Personaliza cómo aparecerá este artículo en buscadores. Si se dejan vacíos, se
                usarán el título y el extracto principales.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div>
                <div className="flex items-center justify-between">
                  <label htmlFor="art-seoTitle" className={LABEL_CLASS}>
                    Título SEO
                  </label>
                  <span className="font-sans text-[11px] tabular-nums text-[#5c4a2c]/80">
                    {values.seoTitle.length}/70
                  </span>
                </div>
                <input
                  id="art-seoTitle"
                  name="seoTitle"
                  type="text"
                  disabled={isLockedForEditor}
                  value={values.seoTitle}
                  placeholder={values.title || "Título optimizado para buscadores"}
                  aria-invalid={Boolean(fieldError("seoTitle"))}
                  aria-describedby={fieldError("seoTitle") ? "art-seoTitle-error" : undefined}
                  onChange={(e) => updateField("seoTitle", e.target.value)}
                  onBlur={() => markTouched("seoTitle")}
                  className={INPUT_CLASS}
                />
                {fieldError("seoTitle") && (
                  <p id="art-seoTitle-error" className="mt-1.5 flex items-center gap-1.5 text-xs text-clay">
                    <AlertCircle aria-hidden className="size-3.5 shrink-0" />
                    {fieldError("seoTitle")}
                  </p>
                )}
              </div>

              <div>
                <div className="flex items-center justify-between">
                  <label htmlFor="art-seoDescription" className={LABEL_CLASS}>
                    Descripción SEO
                  </label>
                  <span className="font-sans text-[11px] tabular-nums text-[#5c4a2c]/80">
                    {values.seoDescription.length}/170
                  </span>
                </div>
                <textarea
                  id="art-seoDescription"
                  name="seoDescription"
                  rows={2}
                  disabled={isLockedForEditor}
                  value={values.seoDescription}
                  placeholder={values.excerpt || "Descripción breve para resultados de búsqueda"}
                  aria-invalid={Boolean(fieldError("seoDescription"))}
                  aria-describedby={
                    fieldError("seoDescription") ? "art-seoDescription-error" : undefined
                  }
                  onChange={(e) => updateField("seoDescription", e.target.value)}
                  onBlur={() => markTouched("seoDescription")}
                  className={`${INPUT_CLASS} resize-y`}
                />
                {fieldError("seoDescription") && (
                  <p
                    id="art-seoDescription-error"
                    className="mt-1.5 flex items-center gap-1.5 text-xs text-clay"
                  >
                    <AlertCircle aria-hidden className="size-3.5 shrink-0" />
                    {fieldError("seoDescription")}
                  </p>
                )}
              </div>
            </CardContent>
          </Card>
        </div>

        {/* Right rail: Publication settings & Featured Image */}
        <div className="space-y-6 lg:col-span-4">
          {/* Publication card */}
          <Card className="border-forest/12 bg-white">
            <CardHeader className="pb-4">
              <CardTitle className="font-serif text-lg font-medium text-forest">
                Publicación y metadatos
              </CardTitle>
              <CardDescription className="font-sans text-xs text-[#5c4a2c]">
                Controla clasificación, autoría y estado editorial.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              {/* Status */}
              <div>
                <label htmlFor="art-status" className={LABEL_CLASS}>
                  Estado de publicación
                </label>
                <div className="relative mt-1.5">
                  <select
                    id="art-status"
                    name="status"
                    disabled={!isAdmin}
                    value={values.status}
                    onChange={(e) => updateField("status", e.target.value as ArticleStatus)}
                    className={SELECT_CLASS}
                  >
                    <option value="draft">{ARTICLE_STATUS_LABELS.draft}</option>
                    <option value="published">{ARTICLE_STATUS_LABELS.published}</option>
                  </select>
                  <ChevronDown
                    aria-hidden
                    className="pointer-events-none absolute right-3 top-1/2 size-4 -translate-y-1/2 text-[#5c4a2c]/70"
                  />
                </div>
                {!isAdmin && (
                  <p className="mt-1 font-sans text-[11px] text-[#5c4a2c]/75">
                    Solo un administrador puede publicar o despublicar artículos.
                  </p>
                )}
              </div>

              {/* Category */}
              <div>
                <label htmlFor="art-category" className={LABEL_CLASS}>
                  Categoría <span className="text-clay">*</span>
                </label>
                <div className="relative mt-1.5">
                  <select
                    id="art-category"
                    name="category"
                    disabled={isLockedForEditor}
                    value={values.category}
                    aria-invalid={Boolean(fieldError("category"))}
                    onChange={(e) => updateField("category", e.target.value)}
                    onBlur={() => markTouched("category")}
                    className={SELECT_CLASS}
                  >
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
                {fieldError("category") && (
                  <p className="mt-1.5 flex items-center gap-1.5 text-xs text-clay">
                    <AlertCircle aria-hidden className="size-3.5 shrink-0" />
                    {fieldError("category")}
                  </p>
                )}
              </div>

              {/* Author */}
              <div>
                <label htmlFor="art-author" className={LABEL_CLASS}>
                  Autor visible <span className="text-clay">*</span>
                </label>
                <input
                  id="art-author"
                  name="author"
                  type="text"
                  disabled={isLockedForEditor}
                  value={values.author}
                  placeholder="Ej. Equipo Editorial Lomas Altas"
                  aria-invalid={Boolean(fieldError("author"))}
                  onChange={(e) => updateField("author", e.target.value)}
                  onBlur={() => markTouched("author")}
                  className={INPUT_CLASS}
                />
                {fieldError("author") && (
                  <p className="mt-1.5 flex items-center gap-1.5 text-xs text-clay">
                    <AlertCircle aria-hidden className="size-3.5 shrink-0" />
                    {fieldError("author")}
                  </p>
                )}
              </div>

              {/* Publication date */}
              <div>
                <label htmlFor="art-publishedAt" className={LABEL_CLASS}>
                  Fecha de publicación
                </label>
                <input
                  id="art-publishedAt"
                  name="publishedAt"
                  type="date"
                  disabled={!isAdmin}
                  value={values.publishedAt}
                  aria-invalid={Boolean(fieldError("publishedAt"))}
                  onChange={(e) => updateField("publishedAt", e.target.value)}
                  onBlur={() => markTouched("publishedAt")}
                  className={INPUT_CLASS}
                />
                <p className="mt-1 font-sans text-[11px] text-[#5c4a2c]/75">
                  {isAdmin
                    ? "Opcional para borradores. Se completa automáticamente al publicar si está vacía."
                    : "La fecha de publicación la asigna un administrador al publicar."}
                </p>
                {fieldError("publishedAt") && (
                  <p className="mt-1.5 flex items-center gap-1.5 text-xs text-clay">
                    <AlertCircle aria-hidden className="size-3.5 shrink-0" />
                    {fieldError("publishedAt")}
                  </p>
                )}
              </div>

              {mode === "edit" && initialArticle && (
                <div className="rounded-sm border border-forest/10 bg-cream/55 px-3 py-2.5 text-[11px] text-[#5c4a2c]">
                  <p>
                    <strong className="text-forest">Creado:</strong>{" "}
                    {formatAdminDate(initialArticle.createdAt)}
                  </p>
                  <p className="mt-0.5">
                    <strong className="text-forest">Última edición:</strong>{" "}
                    {formatAdminDate(initialArticle.updatedAt)}
                  </p>
                </div>
              )}

              {/* Primary form actions */}
              <div className="space-y-2.5 border-t border-forest/12 pt-4">
                {isAdmin && (
                  <button
                    type="button"
                    disabled={Boolean(submittingAction)}
                    onClick={() => void handleAction("published")}
                    className="flex w-full items-center justify-center gap-2 rounded-sm bg-forest px-4 py-2.5 font-sans text-xs font-semibold uppercase tracking-[0.16em] text-cream transition-colors hover:bg-forest-dark disabled:cursor-not-allowed disabled:opacity-60"
                  >
                    {submittingAction === "published" ? (
                      <>
                        <Loader2 aria-hidden className="size-3.5 animate-spin" />
                        <span>Publicando…</span>
                      </>
                    ) : (
                      <>
                        <Send aria-hidden className="size-3.5" />
                        <span>Publicar artículo</span>
                      </>
                    )}
                  </button>
                )}

                <button
                  type="button"
                  disabled={Boolean(submittingAction) || isLockedForEditor}
                  onClick={() => void handleAction("draft")}
                  className="flex w-full items-center justify-center gap-2 rounded-sm border border-forest/30 bg-cream/60 px-4 py-2.5 font-sans text-xs font-semibold uppercase tracking-[0.16em] text-forest transition-colors hover:border-forest hover:bg-cream disabled:cursor-not-allowed disabled:opacity-60"
                >
                  {submittingAction === "draft" ? (
                    <>
                      <Loader2 aria-hidden className="size-3.5 animate-spin" />
                      <span>Guardando…</span>
                    </>
                  ) : (
                    <>
                      <FileEdit aria-hidden className="size-3.5" />
                      <span>
                        {isAdmin && persistedStatus === "published"
                          ? "Despublicar (pasar a borrador)"
                          : "Guardar borrador"}
                      </span>
                    </>
                  )}
                </button>

                {isAdmin && (
                  <div className="flex items-start gap-2 rounded-sm border border-gold-dark/25 bg-gold-light/15 px-3 py-2.5 text-[11px] leading-relaxed text-[#5c4a2c]">
                    <Info aria-hidden className="mt-0.5 size-3.5 shrink-0 text-gold-dark" />
                    <p>
                      Publicar o despublicar actualiza PocketBase al instante. El blog público
                      estático no se actualiza automáticamente: requiere reconstruir y desplegar
                      el sitio para reflejar el cambio.
                    </p>
                  </div>
                )}
              </div>
            </CardContent>
          </Card>

          {/* Featured Image card */}
          <Card className="border-forest/12 bg-white">
            <CardHeader className="pb-4">
              <div className="flex items-center gap-2">
                <ImageIcon aria-hidden className="size-4 text-gold-dark" />
                <CardTitle className="font-serif text-lg font-medium text-forest">
                  Imagen destacada
                </CardTitle>
              </div>
              <CardDescription className="font-sans text-xs text-[#5c4a2c]">
                JPEG, PNG, WebP o AVIF de hasta 5 MB. SVG no permitido.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="relative aspect-[16/10] w-full overflow-hidden rounded-sm border border-forest/12 bg-cream-dark">
                {previewSrc ? (
                  <Image
                    src={previewSrc}
                    alt={
                      values.featuredImageAlt ||
                      values.title ||
                      "Vista previa de imagen destacada"
                    }
                    fill
                    unoptimized={
                      previewSrc.startsWith("blob:") || previewSrc.startsWith("http://127.0.0.1")
                    }
                    sizes="(max-width: 1024px) 100vw, 360px"
                    className="object-cover"
                  />
                ) : (
                  <div className="flex h-full items-center justify-center p-4 text-center font-sans text-xs text-[#5c4a2c]">
                    Aún no hay imagen destacada seleccionada.
                  </div>
                )}
              </div>

              <div>
                <label htmlFor="art-image-upload" className={LABEL_CLASS}>
                  Subir imagen
                </label>
                <label
                  htmlFor="art-image-upload"
                  className={`mt-1.5 flex cursor-pointer items-center justify-center gap-2 rounded-sm border border-dashed border-forest/35 bg-cream/60 px-4 py-3 font-sans text-xs font-medium text-forest transition-colors hover:border-forest hover:bg-cream ${
                    isLockedForEditor ? "pointer-events-none opacity-55" : ""
                  }`}
                >
                  <UploadCloud aria-hidden className="size-4 text-gold-dark" />
                  <span>{selectedFile ? selectedFile.name : "Seleccionar imagen (máx. 5 MB)"}</span>
                </label>
                <input
                  id="art-image-upload"
                  type="file"
                  disabled={isLockedForEditor}
                  accept="image/jpeg,image/png,image/webp,image/avif"
                  onChange={handleFileChange}
                  className="sr-only"
                />
                {fileError && (
                  <p className="mt-1.5 flex items-center gap-1.5 text-xs text-clay">
                    <AlertCircle aria-hidden className="size-3.5 shrink-0" />
                    {fileError}
                  </p>
                )}

                {!isLockedForEditor && previewSrc && (
                  <button
                    type="button"
                    onClick={handleRemoveImage}
                    className="mt-2.5 inline-flex w-full items-center justify-center gap-1.5 rounded-sm border border-clay/30 px-3 py-2 font-sans text-xs font-medium text-clay transition-colors hover:bg-clay hover:text-white"
                  >
                    <Trash2 aria-hidden className="size-3.5" />
                    <span>Retirar imagen destacada</span>
                  </button>
                )}

                {!isLockedForEditor && removeFeaturedImage && values.featuredImage && (
                  <div className="mt-2 flex items-center justify-between gap-2 rounded-sm border border-gold-dark/30 bg-gold-light/20 px-3 py-2 text-[11px] text-forest">
                    <span>La imagen se retirará al guardar.</span>
                    <button
                      type="button"
                      onClick={() => setRemoveFeaturedImage(false)}
                      className="font-semibold underline underline-offset-2"
                    >
                      Deshacer
                    </button>
                  </div>
                )}
              </div>

              <div>
                <label htmlFor="art-featuredImageAlt" className={LABEL_CLASS}>
                  Texto alternativo (accesibilidad)
                </label>
                <input
                  id="art-featuredImageAlt"
                  name="featuredImageAlt"
                  type="text"
                  disabled={isLockedForEditor}
                  value={values.featuredImageAlt}
                  placeholder="Describe brevemente la imagen"
                  onChange={(e) => updateField("featuredImageAlt", e.target.value)}
                  className={INPUT_CLASS}
                />
              </div>
            </CardContent>
          </Card>
        </div>
      </div>
    </form>
  );
}
