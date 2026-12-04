"use client";

import { useCallback, useEffect, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import {
  AlertCircle,
  ArrowRight,
  CheckCircle2,
  Clock,
  FileEdit,
  FilePlus2,
  FileText,
  List,
  Loader2,
  RefreshCw,
  Shield,
} from "lucide-react";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { useAdminAuth } from "@/components/admin/AdminAuthProvider";
import StatusBadge from "@/components/admin/StatusBadge";
import { formatAdminDate } from "@/lib/admin/articles-service";
import {
  ROLE_DESCRIPTIONS,
  ROLE_LABELS,
  ROLE_PERMISSIONS,
} from "@/lib/admin/permissions";
import {
  ADMIN_ROLES,
  type ArticleDashboardMetrics,
} from "@/lib/admin/types";
import { getDashboardMetrics } from "@/lib/pocketbase/articles-client";

const EMPTY_METRICS: ArticleDashboardMetrics = {
  total: 0,
  published: 0,
  drafts: 0,
  recentlyUpdated: [],
};

export default function AdminDashboardClient() {
  const { user, refreshSession } = useAdminAuth();
  const [metrics, setMetrics] = useState<ArticleDashboardMetrics>(EMPTY_METRICS);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadMetrics = useCallback(async () => {
    setLoading(true);
    setError(null);
    const result = await getDashboardMetrics();
    setLoading(false);

    if (!result.ok) {
      if (result.code === "UNAUTHORIZED") {
        void refreshSession();
      }
      setError(result.message);
      return;
    }

    setMetrics(result.data);
  }, [refreshSession]);

  useEffect(() => {
    queueMicrotask(() => {
      void loadMetrics();
    });
  }, [loadMetrics]);

  const isAdmin = user?.role === "admin";

  const kpis = [
    {
      label: "Total de artículos",
      value: metrics.total,
      detail: "Registros en PocketBase",
      icon: FileText,
      accent: "bg-forest/10 text-forest",
    },
    {
      label: "Artículos publicados",
      value: metrics.published,
      detail: "Visibles en el blog público",
      icon: CheckCircle2,
      accent: "bg-forest/10 text-forest",
    },
    {
      label: "Artículos en borrador",
      value: metrics.drafts,
      detail: "Pendientes de revisión o publicación",
      icon: FileEdit,
      accent: "bg-gold-light/40 text-[#5c4a2c]",
    },
  ];

  return (
    <div className="space-y-6">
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
            onClick={() => void loadMetrics()}
            className="inline-flex items-center gap-1.5 rounded-sm border border-clay/35 bg-white px-3 py-1 font-medium text-clay hover:bg-clay hover:text-white"
          >
            <RefreshCw aria-hidden className="size-3" />
            Reintentar
          </button>
        </div>
      )}

      {/* KPI cards */}
      <section aria-label="Indicadores principales" className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        {kpis.map((kpi) => {
          const Icon = kpi.icon;
          return (
            <Card key={kpi.label} className="border-forest/12 bg-white">
              <CardContent className="flex items-start justify-between p-6">
                <div>
                  <p className="font-sans text-[11px] font-semibold uppercase tracking-[0.16em] text-[#5c4a2c]">
                    {kpi.label}
                  </p>
                  <p className="mt-2 font-serif text-4xl font-medium tabular-nums text-forest">
                    {loading ? "—" : kpi.value}
                  </p>
                  <p className="mt-1.5 font-sans text-xs text-[#5c4a2c]/80">{kpi.detail}</p>
                </div>
                <span className={`inline-flex rounded-sm p-2.5 ${kpi.accent}`}>
                  <Icon aria-hidden className="size-5" />
                </span>
              </CardContent>
            </Card>
          );
        })}
      </section>

      {/* Main grid: Recent articles + Quick actions & Roles */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Recently modified articles */}
        <Card className="border-forest/12 bg-white lg:col-span-8">
          <CardHeader className="flex flex-row items-center justify-between gap-4 border-b border-forest/10 pb-4">
            <div>
              <CardTitle className="font-serif text-xl font-medium text-forest">
                Últimos artículos modificados
              </CardTitle>
              <CardDescription className="mt-1 font-sans text-xs text-[#5c4a2c]">
                Ordenados por fecha de última actualización.
              </CardDescription>
            </div>
            <Link
              href="/admin/articulos"
              className="inline-flex shrink-0 items-center gap-1.5 font-sans text-xs font-medium text-forest underline decoration-gold-dark/60 underline-offset-4 hover:text-forest-dark"
            >
              <span>Ver todos</span>
              <ArrowRight aria-hidden className="size-3.5" />
            </Link>
          </CardHeader>

          <CardContent className="p-0">
            {loading ? (
              <div className="flex items-center justify-center gap-2 px-6 py-12 text-xs text-[#5c4a2c]">
                <Loader2 aria-hidden className="size-4 animate-spin text-forest" />
                <span>Cargando métricas desde PocketBase…</span>
              </div>
            ) : metrics.recentlyUpdated.length === 0 ? (
              <div className="px-6 py-12 text-center">
                <p className="font-serif text-lg text-forest">Aún no hay artículos registrados</p>
                <p className="mt-1.5 font-sans text-xs text-[#5c4a2c]">
                  Crea tu primer borrador para comenzar a gestionar el blog de Lomas Altas.
                </p>
                <Link
                  href="/admin/articulos/nuevo"
                  className="mt-5 inline-flex items-center gap-2 rounded-sm bg-forest px-4 py-2 font-sans text-xs font-medium text-cream hover:bg-forest-dark"
                >
                  <FilePlus2 aria-hidden className="size-3.5" />
                  Crear nuevo artículo
                </Link>
              </div>
            ) : (
              <ul className="divide-y divide-forest/10">
                {metrics.recentlyUpdated.map((article) => {
                  const canEdit = isAdmin || article.status === "draft";
                  const editHref = `/admin/articulos/editar/?id=${encodeURIComponent(article.id)}`;
                  return (
                    <li
                      key={article.id}
                      className="flex flex-col gap-3 px-6 py-4 transition-colors hover:bg-cream/60 sm:flex-row sm:items-center sm:justify-between"
                    >
                      <div className="flex min-w-0 items-center gap-3.5">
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
                        <div className="min-w-0">
                          {canEdit ? (
                            <Link
                              href={editHref}
                              className="block truncate font-sans text-sm font-medium text-forest hover:underline"
                            >
                              {article.title}
                            </Link>
                          ) : (
                            <span className="block truncate font-sans text-sm font-medium text-forest">
                              {article.title}
                            </span>
                          )}
                          <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[#5c4a2c]">
                            <span>{article.category || "Sin categoría"}</span>
                            <span aria-hidden className="text-forest/25">
                              •
                            </span>
                            <span className="inline-flex items-center gap-1">
                              <Clock aria-hidden className="size-3" />
                              Actualizado {formatAdminDate(article.updatedAt)}
                            </span>
                          </div>
                        </div>
                      </div>

                      <div className="flex shrink-0 items-center justify-between gap-3 sm:justify-end">
                        <StatusBadge status={article.status} />
                        {canEdit ? (
                          <Link
                            href={editHref}
                            className="rounded-sm border border-forest/20 px-3 py-1.5 font-sans text-xs font-medium text-forest transition-colors hover:border-forest hover:bg-forest hover:text-cream"
                          >
                            Editar
                          </Link>
                        ) : (
                          <Link
                            href="/admin/articulos"
                            className="rounded-sm border border-forest/15 px-3 py-1.5 font-sans text-xs font-medium text-[#5c4a2c] transition-colors hover:bg-cream"
                          >
                            Ver
                          </Link>
                        )}
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </CardContent>
        </Card>

        {/* Right rail: Quick actions + Role matrix summary */}
        <div className="space-y-6 lg:col-span-4">
          <Card className="border-forest/12 bg-white">
            <CardHeader className="pb-4">
              <CardTitle className="font-serif text-xl font-medium text-forest">
                Acciones rápidas
              </CardTitle>
              <CardDescription className="font-sans text-xs text-[#5c4a2c]">
                Accesos directos a los flujos principales del editor.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-2.5">
              <Link
                href="/admin/articulos/nuevo"
                className="flex items-center justify-between rounded-sm bg-forest px-4 py-3 font-sans text-xs font-semibold uppercase tracking-[0.14em] text-cream transition-colors hover:bg-forest-dark"
              >
                <span className="inline-flex items-center gap-2.5">
                  <FilePlus2 aria-hidden className="size-4 text-gold-light" />
                  Crear nuevo artículo
                </span>
                <ArrowRight aria-hidden className="size-4" />
              </Link>

              <Link
                href="/admin/articulos"
                className="flex items-center justify-between rounded-sm border border-forest/25 bg-cream/60 px-4 py-3 font-sans text-xs font-semibold uppercase tracking-[0.14em] text-forest transition-colors hover:border-forest hover:bg-cream"
              >
                <span className="inline-flex items-center gap-2.5">
                  <List aria-hidden className="size-4 text-gold-dark" />
                  Consultar listado
                </span>
                <ArrowRight aria-hidden className="size-4" />
              </Link>
            </CardContent>
          </Card>

          <Card className="border-forest/12 bg-white">
            <CardHeader className="pb-3">
              <div className="flex items-center gap-2">
                <Shield aria-hidden className="size-4 text-gold-dark" />
                <CardTitle className="font-serif text-lg font-medium text-forest">
                  Roles activos
                </CardTitle>
              </div>
              <CardDescription className="font-sans text-xs text-[#5c4a2c]">
                Permisos aplicados directamente por las reglas API de PocketBase.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
              {ADMIN_ROLES.map((role) => (
                <div
                  key={role}
                  className="rounded-sm border border-forest/10 bg-cream/50 p-3"
                >
                  <div className="flex items-center justify-between">
                    <span className="font-sans text-xs font-semibold text-forest">
                      {ROLE_LABELS[role]}
                    </span>
                    <span className="font-sans text-[10px] font-medium text-[#5c4a2c]">
                      {ROLE_PERMISSIONS[role].length} permisos
                    </span>
                  </div>
                  <p className="mt-1 font-sans text-[11px] leading-relaxed text-[#5c4a2c]">
                    {ROLE_DESCRIPTIONS[role]}
                  </p>
                </div>
              ))}
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}
