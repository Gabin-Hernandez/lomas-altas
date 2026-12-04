"use client";

import { useCallback, useEffect, useState } from "react";
import { AlertCircle, Loader2, RefreshCw } from "lucide-react";
import { useAdminAuth } from "@/components/admin/AdminAuthProvider";
import ArticlesTableView from "@/components/admin/ArticlesTableView";
import type { Article } from "@/lib/admin/types";
import { clientArticlesService } from "@/lib/pocketbase/articles-client";

export default function AdminArticlesClient() {
  const { user, refreshSession } = useAdminAuth();
  const [articles, setArticles] = useState<Article[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadArticles = useCallback(async () => {
    setLoading(true);
    setError(null);
    const result = await clientArticlesService.list({ page: 1, pageSize: 200 });
    setLoading(false);

    if (!result.ok) {
      if (result.code === "UNAUTHORIZED") {
        void refreshSession();
      }
      setError(result.message);
      return;
    }

    setArticles(result.data.items);
  }, [refreshSession]);

  useEffect(() => {
    queueMicrotask(() => {
      void loadArticles();
    });
  }, [loadArticles]);

  const userRole = user?.role ?? "editor";

  if (loading) {
    return (
      <div className="flex items-center justify-center gap-2 rounded-sm border border-forest/12 bg-white px-6 py-16 text-xs text-[#5c4a2c]">
        <Loader2 aria-hidden className="size-4 animate-spin text-forest" />
        <span>Cargando artículos desde PocketBase…</span>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {error && (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-3 rounded-sm border border-clay/30 bg-clay/[0.06] px-4 py-3 text-xs text-clay"
        >
          <span className="inline-flex items-center gap-2">
            <AlertCircle aria-hidden className="size-4 shrink-0" />
            {error}
          </span>
          <button
            type="button"
            onClick={() => void loadArticles()}
            className="inline-flex items-center gap-1.5 rounded-sm border border-clay/35 bg-white px-3 py-1 font-medium text-clay hover:bg-clay hover:text-white"
          >
            <RefreshCw aria-hidden className="size-3" />
            Reintentar
          </button>
        </div>
      )}
      <ArticlesTableView
        initialArticles={articles}
        userRole={userRole}
        onArticleDeleted={(id) =>
          setArticles((prev) => prev.filter((item) => item.id !== id))
        }
      />
    </div>
  );
}
