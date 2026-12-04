"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import {
  AlertTriangle,
  ArrowLeft,
  FileSearch,
  Loader2,
  RefreshCw,
} from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { useAdminAuth } from "@/components/admin/AdminAuthProvider";
import ArticleForm from "@/components/admin/ArticleForm";
import type { Article } from "@/lib/admin/types";
import { getArticleById } from "@/lib/pocketbase/articles-client";

const VALID_RECORD_ID_RE = /^[a-zA-Z0-9_-]{1,64}$/;

export default function AdminEditArticleClient() {
  const searchParams = useSearchParams();
  const { user, refreshSession } = useAdminAuth();
  const rawId = searchParams.get("id")?.trim() ?? "";
  const isValidId = VALID_RECORD_ID_RE.test(rawId);

  const [article, setArticle] = useState<Article | null>(null);
  const [loading, setLoading] = useState<boolean>(isValidId);
  const [error, setError] = useState<{
    message: string;
    isNetwork: boolean;
  } | null>(null);

  const loadArticle = useCallback(async () => {
    if (!isValidId) {
      setArticle(null);
      setLoading(false);
      setError(null);
      return;
    }

    setLoading(true);
    setError(null);
    const result = await getArticleById(rawId);
    setLoading(false);

    if (!result.ok) {
      if (result.code === "UNAUTHORIZED") {
        void refreshSession();
      }
      setArticle(null);
      setError({
        message: result.message,
        isNetwork: Boolean(result.isNetworkError),
      });
      return;
    }

    setArticle(result.data);
  }, [isValidId, rawId, refreshSession]);

  useEffect(() => {
    queueMicrotask(() => {
      void loadArticle();
    });
  }, [loadArticle]);

  if (!isValidId) {
    return (
      <Card className="border-forest/12 bg-white">
        <CardContent className="flex flex-col items-center justify-center px-6 py-16 text-center">
          <span className="inline-flex rounded-sm bg-cream-dark p-3 text-forest">
            <FileSearch aria-hidden className="size-6" />
          </span>
          <h2 className="mt-4 font-serif text-2xl font-medium text-forest">
            Identificador de artículo no válido
          </h2>
          <p className="mt-2 max-w-md font-sans text-xs leading-relaxed text-[#5c4a2c]">
            Selecciona un artículo desde el listado para editarlo. Falta el parámetro{" "}
            <code className="rounded bg-cream-dark px-1.5 py-0.5 text-forest">?id=</code> o tiene
            un formato inválido.
          </p>
          <Link
            href="/admin/articulos"
            className="mt-6 inline-flex items-center gap-2 rounded-sm bg-forest px-4 py-2.5 font-sans text-xs font-medium text-cream hover:bg-forest-dark"
          >
            <ArrowLeft aria-hidden className="size-3.5" />
            Volver al listado de artículos
          </Link>
        </CardContent>
      </Card>
    );
  }

  if (loading) {
    return (
      <Card className="border-forest/12 bg-white">
        <CardContent className="flex items-center justify-center gap-2 px-6 py-16 text-xs text-[#5c4a2c]">
          <Loader2 aria-hidden className="size-4 animate-spin text-forest" />
          <span>Cargando artículo desde PocketBase…</span>
        </CardContent>
      </Card>
    );
  }

  if (error?.isNetwork) {
    return (
      <Card className="border-forest/12 bg-white">
        <CardContent className="flex flex-col items-center justify-center px-6 py-16 text-center">
          <span className="inline-flex rounded-sm bg-gold-light/35 p-3 text-forest">
            <AlertTriangle aria-hidden className="size-6 text-gold-dark" />
          </span>
          <h2 className="mt-4 font-serif text-2xl font-medium text-forest">
            Error temporal de conexión
          </h2>
          <p className="mt-2 max-w-md font-sans text-xs leading-relaxed text-[#5c4a2c]">
            {error.message}
          </p>
          <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
            <button
              type="button"
              onClick={() => void loadArticle()}
              className="inline-flex items-center gap-2 rounded-sm bg-forest px-4 py-2.5 font-sans text-xs font-medium text-cream hover:bg-forest-dark"
            >
              <RefreshCw aria-hidden className="size-3.5" />
              Reintentar
            </button>
            <Link
              href="/admin/articulos"
              className="inline-flex items-center gap-2 rounded-sm border border-forest/25 px-4 py-2.5 font-sans text-xs font-medium text-forest hover:bg-cream"
            >
              <ArrowLeft aria-hidden className="size-3.5" />
              Volver al listado
            </Link>
          </div>
        </CardContent>
      </Card>
    );
  }

  if (!article) {
    return (
      <Card className="border-forest/12 bg-white">
        <CardContent className="flex flex-col items-center justify-center px-6 py-16 text-center">
          <span className="inline-flex rounded-sm bg-cream-dark p-3 text-forest">
            <FileSearch aria-hidden className="size-6" />
          </span>
          <h2 className="mt-4 font-serif text-2xl font-medium text-forest">
            Artículo no encontrado
          </h2>
          <p className="mt-2 max-w-md font-sans text-xs leading-relaxed text-[#5c4a2c]">
            {error?.message ?? (
              <>
                No existe un artículo con el identificador{" "}
                <code className="rounded bg-cream-dark px-1.5 py-0.5 text-forest">{rawId}</code>.
              </>
            )}
          </p>
          <Link
            href="/admin/articulos"
            className="mt-6 inline-flex items-center gap-2 rounded-sm bg-forest px-4 py-2.5 font-sans text-xs font-medium text-cream hover:bg-forest-dark"
          >
            <ArrowLeft aria-hidden className="size-3.5" />
            Volver al listado de artículos
          </Link>
        </CardContent>
      </Card>
    );
  }

  return (
    <ArticleForm
      key={article.id}
      mode="edit"
      initialArticle={article}
      userRole={user?.role ?? "editor"}
    />
  );
}
