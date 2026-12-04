"use client";

import { useEffect, useState, type ReactNode } from "react";
import Image from "next/image";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  ExternalLink,
  FilePlus2,
  FileText,
  LayoutDashboard,
  LogOut,
  Menu,
  ShieldCheck,
  UserCircle2,
  X,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { authService } from "@/lib/admin/auth";
import { ROLE_LABELS } from "@/lib/admin/permissions";
import type { AdminUser } from "@/lib/admin/types";

interface NavItem {
  label: string;
  href: string;
  icon: typeof LayoutDashboard;
  match: (pathname: string) => boolean;
}

const NAV_ITEMS: NavItem[] = [
  {
    label: "Dashboard",
    href: "/admin/dashboard",
    icon: LayoutDashboard,
    match: (pathname) => pathname === "/admin/dashboard",
  },
  {
    label: "Artículos",
    href: "/admin/articulos",
    icon: FileText,
    match: (pathname) =>
      pathname === "/admin/articulos" ||
      (pathname.startsWith("/admin/articulos/") && pathname !== "/admin/articulos/nuevo"),
  },
  {
    label: "Nuevo artículo",
    href: "/admin/articulos/nuevo",
    icon: FilePlus2,
    match: (pathname) => pathname === "/admin/articulos/nuevo",
  },
];

function getSectionMeta(pathname: string): { section: string; subtitle: string } {
  if (pathname === "/admin/dashboard") {
    return {
      section: "Dashboard editorial",
      subtitle: "Resumen general de artículos y actividad reciente del blog.",
    };
  }
  if (pathname === "/admin/articulos") {
    return {
      section: "Artículos del blog",
      subtitle: "Consulta, filtra y gestiona los borradores y publicaciones.",
    };
  }
  if (pathname === "/admin/articulos/nuevo") {
    return {
      section: "Nuevo artículo",
      subtitle: "Redacta un artículo nuevo como borrador o prepáralo para publicación.",
    };
  }
  if (pathname.startsWith("/admin/articulos/")) {
    return {
      section: "Editar artículo",
      subtitle: "Actualiza contenido, metadatos y estado de publicación.",
    };
  }
  return {
    section: "Panel administrativo",
    subtitle: "Gestión editorial de Lomas Altas.",
  };
}

interface AdminShellProps {
  user: AdminUser;
  children: ReactNode;
}

export default function AdminShell({ user, children }: AdminShellProps) {
  const pathname = usePathname() ?? "/admin/dashboard";
  const router = useRouter();
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [signingOut, setSigningOut] = useState(false);
  const [sessionNotice, setSessionNotice] = useState<string | null>(null);

  const meta = getSectionMeta(pathname);
  const isNewArticlePage = pathname === "/admin/articulos/nuevo";
  const roleLabel = ROLE_LABELS[user.role];

  useEffect(() => {
    if (!sidebarOpen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setSidebarOpen(false);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [sidebarOpen]);

  const handleSignOutClick = async () => {
    if (signingOut) return;
    setSigningOut(true);
    setSessionNotice(null);
    const result = await authService.signOut();
    if (!result.ok) {
      setSigningOut(false);
      setSessionNotice(result.message);
      return;
    }
    router.replace("/admin/login");
    router.refresh();
  };

  const sidebarContent = (
    <div className="flex h-full flex-col bg-forest-deeper text-cream">
      {/* Brand header */}
      <div className="flex items-center justify-between border-b border-white/10 px-5 py-5">
        <Link
          href="/admin/dashboard"
          onClick={() => setSidebarOpen(false)}
          className="flex flex-col gap-1.5 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-gold"
        >
          <Image
            src="/images/loma-logo-clean.png"
            alt="Lomas Altas"
            width={160}
            height={42}
            className="h-8 w-auto object-contain"
            priority
          />
          <span className="font-sans text-[10px] font-semibold uppercase tracking-[0.22em] text-gold-light">
            Admin · Blog
          </span>
        </Link>

        <button
          type="button"
          onClick={() => setSidebarOpen(false)}
          className="rounded-sm p-1.5 text-white/70 hover:bg-white/10 hover:text-white lg:hidden"
          aria-label="Cerrar menú lateral"
        >
          <X className="size-5" />
        </button>
      </div>

      {/* Primary navigation */}
      <nav aria-label="Navegación administrativa" className="flex-1 space-y-1 px-3 py-5">
        <p className="px-3 pb-2 font-sans text-[10px] font-semibold uppercase tracking-[0.22em] text-white/45">
          Editorial
        </p>
        {NAV_ITEMS.map((item) => {
          const active = item.match(pathname);
          const Icon = item.icon;
          return (
            <Link
              key={item.href}
              href={item.href}
              onClick={() => setSidebarOpen(false)}
              aria-current={active ? "page" : undefined}
              className={cn(
                "flex items-center gap-3 rounded-sm px-3 py-2.5 font-sans text-sm transition-colors",
                active
                  ? "bg-forest text-gold-light font-medium shadow-xs ring-1 ring-gold/25"
                  : "text-white/75 hover:bg-white/5 hover:text-white"
              )}
            >
              <Icon
                aria-hidden
                className={cn("size-4 shrink-0", active ? "text-gold" : "text-white/55")}
              />
              <span>{item.label}</span>
            </Link>
          );
        })}

        <div className="my-5 h-px bg-white/10" />

        <p className="px-3 pb-2 font-sans text-[10px] font-semibold uppercase tracking-[0.22em] text-white/45">
          Sitio
        </p>
        <Link
          href="/blog"
          target="_blank"
          rel="noopener noreferrer"
          className="flex items-center gap-3 rounded-sm px-3 py-2.5 font-sans text-sm text-white/75 transition-colors hover:bg-white/5 hover:text-white"
        >
          <ExternalLink aria-hidden className="size-4 shrink-0 text-white/55" />
          <span>Ver blog público</span>
        </Link>
        <Link
          href="/"
          target="_blank"
          rel="noopener noreferrer"
          className="flex items-center gap-3 rounded-sm px-3 py-2.5 font-sans text-sm text-white/75 transition-colors hover:bg-white/5 hover:text-white"
        >
          <ExternalLink aria-hidden className="size-4 shrink-0 text-white/55" />
          <span>Ver sitio público</span>
        </Link>
      </nav>

      {/* Authenticated user card */}
      <div className="border-t border-white/10 p-4">
        <div className="rounded-sm border border-white/10 bg-white/[0.04] p-3">
          <div className="flex items-center gap-2.5">
            <UserCircle2 aria-hidden className="size-8 shrink-0 text-gold-light/85" />
            <div className="min-w-0 flex-1">
              <p className="truncate font-sans text-xs font-medium text-white">{user.name}</p>
              <p className="truncate font-sans text-[11px] text-white/60">{user.email}</p>
              <span className="mt-1 inline-flex items-center rounded-full border border-gold/30 bg-gold/10 px-2 py-0.5 font-sans text-[10px] font-semibold uppercase tracking-[0.14em] text-gold-light">
                {roleLabel}
              </span>
            </div>
          </div>

          <button
            type="button"
            onClick={handleSignOutClick}
            disabled={signingOut}
            aria-busy={signingOut}
            className="mt-3 flex w-full items-center justify-center gap-2 rounded-sm border border-white/15 px-3 py-2 font-sans text-xs font-medium text-white/85 transition-colors hover:border-gold/50 hover:bg-white/5 hover:text-gold-light disabled:cursor-not-allowed disabled:opacity-60"
          >
            <LogOut aria-hidden className="size-3.5" />
            <span>{signingOut ? "Cerrando sesión…" : "Cerrar sesión"}</span>
          </button>
        </div>
      </div>
    </div>
  );

  return (
    <div className="flex min-h-screen bg-cream text-forest">
      {/* Desktop Sidebar */}
      <aside className="hidden w-64 shrink-0 border-r border-forest/15 lg:block">
        <div className="sticky top-0 h-screen">{sidebarContent}</div>
      </aside>

      {/* Mobile Drawer */}
      {sidebarOpen && (
        <div
          className="fixed inset-0 z-50 flex lg:hidden"
          role="dialog"
          aria-modal="true"
          aria-label="Menú administrativo"
        >
          <div
            className="fixed inset-0 bg-forest-deeper/60 backdrop-blur-xs"
            onClick={() => setSidebarOpen(false)}
          />
          <aside className="relative z-10 w-72 max-w-[85vw] shadow-2xl">{sidebarContent}</aside>
        </div>
      )}

      {/* Main Column */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Top Admin Header */}
        <header className="sticky top-0 z-30 border-b border-forest/12 bg-white/95 backdrop-blur-xs">
          <div className="flex items-center justify-between gap-4 px-4 py-3.5 sm:px-6 lg:px-8">
            <div className="flex min-w-0 items-center gap-3">
              <button
                type="button"
                onClick={() => setSidebarOpen(true)}
                className="inline-flex items-center justify-center rounded-sm border border-forest/20 p-2 text-forest hover:bg-cream lg:hidden"
                aria-label="Abrir menú lateral"
              >
                <Menu className="size-5" />
              </button>
              <div className="min-w-0">
                <h1 className="truncate font-serif text-xl font-medium text-forest sm:text-2xl">
                  {meta.section}
                </h1>
                <p className="hidden truncate font-sans text-xs text-[#5c4a2c] sm:block">
                  {meta.subtitle}
                </p>
              </div>
            </div>

            <div className="flex shrink-0 items-center gap-3">
              <span className="hidden items-center gap-1.5 rounded-full border border-forest/20 bg-forest/5 px-3 py-1 font-sans text-[11px] font-medium text-forest md:inline-flex">
                <ShieldCheck aria-hidden className="size-3.5 text-forest" />
                {roleLabel}
              </span>

              {!isNewArticlePage && (
                <Link
                  href="/admin/articulos/nuevo"
                  className="inline-flex items-center gap-2 rounded-sm bg-forest px-3.5 py-2 font-sans text-xs font-medium text-cream transition-colors hover:bg-forest-dark focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-gold-dark"
                >
                  <FilePlus2 aria-hidden className="size-3.5" />
                  <span className="hidden sm:inline">Nuevo artículo</span>
                  <span className="sm:hidden">Nuevo</span>
                </Link>
              )}
            </div>
          </div>

          {sessionNotice && (
            <div
              role="status"
              className="flex items-center justify-between gap-4 border-t border-gold-dark/25 bg-gold-light/20 px-4 py-2 text-xs text-forest sm:px-6 lg:px-8"
            >
              <span>{sessionNotice}</span>
              <button
                type="button"
                onClick={() => setSessionNotice(null)}
                className="shrink-0 font-medium text-forest underline underline-offset-4 hover:text-forest-dark"
              >
                Cerrar
              </button>
            </div>
          )}
        </header>

        {/* Main Workspace */}
        <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-6 sm:px-6 lg:px-8 lg:py-8">
          {children}
        </main>
      </div>
    </div>
  );
}
