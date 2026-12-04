import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight } from "lucide-react";
import SectionHeading from "@/components/ui/SectionHeading";
import BlogCard from "@/components/blog/BlogCard";
import { publicBlogService } from "@/lib/blog";

export const metadata: Metadata = {
  title: "Blog Editorial — Lomas Altas",
  description:
    "Artículos sobre arquitectura, terrazas, amenidades y estilo de vida en Lomas Altas, torre residencial boutique dentro de Terralago en Lomas Verdes.",
  alternates: {
    canonical: "/blog",
  },
  openGraph: {
    title: "Blog Editorial — Lomas Altas",
    description:
      "Arquitectura, espacios y vida cotidiana en Lomas Altas, torre residencial dentro de Terralago en Lomas Verdes.",
    type: "website",
    url: "/blog",
  },
};

// On-demand revalidation via POST /internal/revalidate-blog/ (no periodic ISR polling).

export default async function BlogPage() {
  const { items: articles } = await publicBlogService.getPublishedArticles({
    page: 1,
    pageSize: 12,
  });

  const [featuredArticle, ...secondaryArticles] = articles;

  return (
    <main className="flex-1 bg-cream pt-[calc(var(--nav-h)+3.5rem)] pb-20 md:pt-[calc(var(--nav-h)+4.5rem)] md:pb-28">
      {/* Editorial Hero Header */}
      <section className="mx-auto max-w-6xl px-6">
        <SectionHeading
          as="h1"
          eyebrow="Cuaderno editorial"
          accent="Arquitectura, espacios y vida en Lomas Verdes"
        >
          Blog de Lomas Altas
        </SectionHeading>

        <p className="mx-auto mt-6 max-w-2xl text-center font-sans text-sm font-light leading-relaxed text-[#5c4a2c] sm:text-base">
          Crónicas sobre el diseño arquitectónico, los acabados, las amenidades y el entorno
          residencial de nuestra torre boutique de 18 unidades dentro de Terralago.
        </p>
      </section>

      {/* Articles Feed */}
      <section aria-label="Artículos publicados" className="mx-auto mt-14 max-w-6xl px-6 md:mt-16">
        {articles.length === 0 ? (
          <div className="border border-forest/12 bg-white px-8 py-16 text-center">
            <p className="font-serif text-2xl text-forest">
              Próximamente nuevos artículos editoriales
            </p>
            <p className="mx-auto mt-3 max-w-md font-sans text-sm font-light text-[#5c4a2c]">
              Mientras tanto, explora las tipologías disponibles o agenda una visita a la sala de
              ventas.
            </p>
            <div className="mt-8 flex flex-wrap items-center justify-center gap-4">
              <Link
                href="/espacios"
                className="bg-forest px-6 py-3 font-sans text-xs font-medium uppercase tracking-[0.18em] text-cream transition-colors hover:bg-forest-dark"
              >
                Ver espacios
              </Link>
              <Link
                href="/contacto"
                className="border border-forest/30 px-6 py-3 font-sans text-xs font-medium uppercase tracking-[0.18em] text-forest transition-colors hover:border-forest hover:bg-forest hover:text-cream"
              >
                Contactar
              </Link>
            </div>
          </div>
        ) : (
          <div className="space-y-12 md:space-y-16">
            {/* Featured Lead Article */}
            {featuredArticle && <BlogCard article={featuredArticle} variant="featured" />}

            {/* Secondary Articles Grid */}
            {secondaryArticles.length > 0 && (
              <div>
                <div className="mb-8 flex items-center gap-4">
                  <span className="font-sans text-[10px] font-semibold uppercase tracking-[0.24em] text-[#7a6636]">
                    Publicaciones recientes
                  </span>
                  <span aria-hidden className="h-px flex-1 bg-forest/15" />
                  <span className="font-sans text-xs font-light text-[#5c4a2c]">
                    {articles.length} {articles.length === 1 ? "artículo" : "artículos"}
                  </span>
                </div>

                <div className="grid grid-cols-1 gap-8 md:grid-cols-2">
                  {secondaryArticles.map((article) => (
                    <BlogCard key={article.id} article={article} />
                  ))}
                </div>
              </div>
            )}
          </div>
        )}
      </section>

      {/* Quiet Editorial Closing Band */}
      <section className="mx-auto mt-20 max-w-6xl px-6 md:mt-24">
        <div className="flex flex-col items-start justify-between gap-6 border border-forest/12 bg-forest-deeper px-8 py-10 text-cream sm:px-12 md:flex-row md:items-center">
          <div className="max-w-xl">
            <p className="font-sans text-[10px] font-semibold uppercase tracking-[0.24em] text-gold-light">
              Conoce el desarrollo
            </p>
            <h2 className="mt-2 font-serif text-2xl font-normal text-white sm:text-3xl">
              Explora nuestras cuatro tipologías{" "}
              <span className="italic text-gold-light">en Terralago</span>
            </h2>
            <p className="mt-2.5 font-sans text-xs font-light leading-relaxed text-white/75 sm:text-sm">
              Residencias desde 188.94 m² hasta 384.84 m² con terrazas techadas, acabados de
              primera calidad y vistas arboladas en Lomas Verdes.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <Link
              href="/espacios"
              className="inline-flex items-center gap-2 border border-gold px-6 py-3 font-sans text-xs font-medium uppercase tracking-[0.18em] text-gold-light transition-colors hover:bg-forest-dark focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-gold"
            >
              <span>Ver espacios</span>
              <ArrowRight aria-hidden className="size-3.5" />
            </Link>
            <Link
              href="/contacto"
              className="inline-flex items-center gap-2 bg-cream px-6 py-3 font-sans text-xs font-medium uppercase tracking-[0.18em] text-forest transition-colors hover:bg-gold-light focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-gold"
            >
              <span>Agendar visita</span>
            </Link>
          </div>
        </div>
      </section>
    </main>
  );
}
