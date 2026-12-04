import { Suspense } from "react";
import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { ArrowLeft, Loader2 } from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import LoginForm from "@/components/admin/LoginForm";

export const metadata: Metadata = {
  title: "Iniciar sesión",
};

export default function AdminLoginPage() {
  return (
    <div className="flex min-h-screen flex-col bg-cream lg:flex-row">
      {/* Left brand panel */}
      <div className="relative flex flex-col justify-between overflow-hidden bg-forest-deeper px-6 py-10 text-cream sm:px-10 lg:w-5/12 lg:px-14 lg:py-14">
        <div
          aria-hidden
          className="pointer-events-none absolute -bottom-24 -right-24 size-80 rounded-full bg-gold/10 blur-3xl"
        />

        <div className="relative z-10 flex items-center justify-between">
          <Image
            src="/images/loma-logo-clean.png"
            alt="Lomas Altas"
            width={190}
            height={50}
            className="h-9 w-auto object-contain"
            priority
          />
          <Link
            href="/"
            className="inline-flex items-center gap-1.5 font-sans text-xs text-white/75 transition-colors hover:text-gold-light"
          >
            <ArrowLeft aria-hidden className="size-3.5" />
            <span>Sitio público</span>
          </Link>
        </div>

        <div className="relative z-10 my-10 lg:my-0">
          <p className="font-sans text-[10px] font-semibold uppercase tracking-[0.26em] text-gold-light">
            Panel Editorial
          </p>
          <h1 className="mt-4 font-serif text-3xl font-normal leading-tight text-white sm:text-4xl">
            Gestión de contenidos{" "}
            <span className="italic text-gold-light">Lomas Altas</span>
          </h1>
          <p className="mt-4 max-w-md font-sans text-sm font-light leading-relaxed text-white/75">
            Espacio privado diseñado para redactar, revisar y publicar los artículos del blog
            oficial del desarrollo residencial.
          </p>
        </div>

        <p className="relative z-10 font-sans text-[11px] text-white/50">
          Acceso restringido a administradores y editores autorizados.
        </p>
      </div>

      {/* Right login form container */}
      <main className="flex flex-1 items-center justify-center px-4 py-10 sm:px-6 lg:px-12">
        <Card className="w-full max-w-md border-forest/15 bg-white shadow-md">
          <CardHeader className="space-y-1.5 pb-4">
            <p className="font-sans text-[10px] font-semibold uppercase tracking-[0.22em] text-gold-dark">
              Acceso al módulo
            </p>
            <CardTitle className="font-serif text-2xl font-medium text-forest">
              Iniciar sesión
            </CardTitle>
            <CardDescription className="font-sans text-xs text-[#5c4a2c]">
              Ingresa con tu cuenta editorial para administrar los artículos del blog.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <Suspense
              fallback={
                <div className="flex items-center justify-center py-8 text-xs text-[#5c4a2c]">
                  <Loader2 aria-hidden className="mr-2 size-4 animate-spin text-forest" />
                  Cargando formulario…
                </div>
              }
            >
              <LoginForm />
            </Suspense>
          </CardContent>
        </Card>
      </main>
    </div>
  );
}
