import Link from "next/link";
import { ArrowLeft } from "lucide-react";

export default function BlogArticleNotFound() {
  return (
    <main className="flex flex-1 items-center justify-center bg-cream px-6 pt-[calc(var(--nav-h)+4rem)] pb-24">
      <div className="max-w-lg border border-forest/12 bg-white p-10 text-center shadow-sm sm:p-12">
        <p className="font-sans text-[10px] font-semibold uppercase tracking-[0.26em] text-[#7a6636]">
          404 · Blog Lomas Altas
        </p>
        <h1 className="mt-4 font-serif text-3xl font-normal text-forest">
          Artículo no encontrado
        </h1>
        <p className="mt-4 font-sans text-sm font-light leading-relaxed text-[#5c4a2c]">
          El artículo que buscas no existe o no se encuentra publicado actualmente. Puedes explorar
          todas las publicaciones disponibles en nuestro cuaderno editorial.
        </p>
        <div className="mt-8 flex flex-wrap items-center justify-center gap-4">
          <Link
            href="/blog"
            className="inline-flex items-center gap-2 bg-forest px-6 py-3 font-sans text-xs font-medium uppercase tracking-[0.18em] text-cream transition-colors hover:bg-forest-dark focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-gold-dark"
          >
            <ArrowLeft aria-hidden className="size-3.5" />
            <span>Ir al blog</span>
          </Link>
          <Link
            href="/"
            className="border border-forest/25 px-6 py-3 font-sans text-xs font-medium uppercase tracking-[0.18em] text-forest transition-colors hover:border-forest hover:bg-cream focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-gold-dark"
          >
            Volver al inicio
          </Link>
        </div>
      </div>
    </main>
  );
}
