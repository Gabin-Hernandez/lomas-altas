import Image from "next/image";
import Link from "next/link";
import { ArrowRight, Calendar, Clock } from "lucide-react";
import type { Article } from "@/lib/admin/types";
import { estimateReadingTimeMinutes, formatBlogDate } from "@/lib/blog";

interface BlogCardProps {
  article: Article;
  variant?: "featured" | "default";
}

export default function BlogCard({ article, variant = "default" }: BlogCardProps) {
  const href = `/blog/${article.slug}`;
  const formattedDate = formatBlogDate(article.publishedAt);
  const readingMinutes = estimateReadingTimeMinutes(article.content);

  if (variant === "featured") {
    return (
      <article className="group relative grid grid-cols-1 overflow-hidden border border-forest/12 bg-white shadow-sm transition-shadow duration-500 hover:shadow-xl lg:grid-cols-12">
        {/* Image side */}
        <Link
          href={href}
          className="relative block aspect-[16/10] w-full overflow-hidden bg-cream-dark focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-gold-dark lg:col-span-7 lg:aspect-auto lg:min-h-[420px]"
        >
          {article.featuredImage ? (
            <Image
              src={article.featuredImage}
              alt={article.featuredImageAlt || article.title}
              fill
              priority
              unoptimized={article.featuredImage.startsWith("http://127.0.0.1")}
              sizes="(max-width: 1024px) 100vw, 58vw"
              className="object-cover transition-transform duration-700 ease-out group-hover:scale-[1.03]"
            />
          ) : (
            <div className="flex h-full min-h-[260px] items-center justify-center bg-forest-deeper/90 font-serif text-lg italic text-gold-light/70">
              Lomas Altas
            </div>
          )}
          <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-forest-deeper/30 via-transparent to-transparent" />
          <span className="absolute left-5 top-5 bg-forest-deeper/90 px-3 py-1 font-sans text-[10px] font-semibold uppercase tracking-[0.22em] text-gold-light backdrop-blur-xs">
            Artículo destacado
          </span>
        </Link>

        {/* Editorial copy side */}
        <div className="flex flex-col justify-between p-7 sm:p-10 lg:col-span-5 lg:p-12">
          <div>
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 font-sans text-[10px] font-semibold uppercase tracking-[0.22em] text-[#7a6636]">
              <span>{article.category}</span>
              {formattedDate && (
                <>
                  <span aria-hidden className="text-forest/25">
                    •
                  </span>
                  <time dateTime={article.publishedAt ?? undefined}>{formattedDate}</time>
                </>
              )}
            </div>

            <h2 className="mt-4 font-serif text-2xl font-normal leading-[1.2] text-forest transition-colors group-hover:text-forest-dark sm:text-3xl">
              <Link
                href={href}
                className="focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-gold-dark"
              >
                {article.title}
              </Link>
            </h2>

            <span aria-hidden className="mt-5 block h-px w-12 bg-gold" />

            <p className="mt-5 font-sans text-sm font-light leading-relaxed text-[#5c4a2c]">
              {article.excerpt}
            </p>
          </div>

          <div className="mt-8 flex items-center justify-between gap-4 border-t border-forest/10 pt-5">
            <span className="inline-flex items-center gap-1.5 font-sans text-xs font-light text-[#5c4a2c]/85">
              <Clock aria-hidden className="size-3.5 text-gold-dark" />
              {readingMinutes} min de lectura
            </span>

            <Link
              href={href}
              className="inline-flex items-center gap-2 font-sans text-xs font-semibold uppercase tracking-[0.18em] text-forest transition-colors hover:text-gold-dark focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-gold-dark"
            >
              <span>Leer artículo</span>
              <ArrowRight
                aria-hidden
                className="size-3.5 transition-transform duration-300 group-hover:translate-x-1"
              />
            </Link>
          </div>
        </div>
      </article>
    );
  }

  return (
    <article className="group flex h-full flex-col overflow-hidden border border-forest/12 bg-white shadow-xs transition-all duration-500 hover:-translate-y-0.5 hover:shadow-lg">
      <Link
        href={href}
        className="relative block aspect-[16/10] w-full overflow-hidden bg-cream-dark focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-gold-dark"
      >
        {article.featuredImage ? (
          <Image
            src={article.featuredImage}
            alt={article.featuredImageAlt || article.title}
            fill
            unoptimized={article.featuredImage.startsWith("http://127.0.0.1")}
            sizes="(max-width: 768px) 100vw, (max-width: 1280px) 50vw, 33vw"
            className="object-cover transition-transform duration-700 ease-out group-hover:scale-[1.04]"
          />
        ) : (
          <div className="flex h-full items-center justify-center bg-forest-deeper/90 font-serif text-base italic text-gold-light/70">
            Lomas Altas
          </div>
        )}
      </Link>

      <div className="flex flex-1 flex-col justify-between p-6 sm:p-7">
        <div>
          <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 font-sans text-[10px] font-semibold uppercase tracking-[0.2em] text-[#7a6636]">
            <span>{article.category}</span>
            {formattedDate && (
              <>
                <span aria-hidden className="text-forest/25">
                  •
                </span>
                <span className="inline-flex items-center gap-1">
                  <Calendar aria-hidden className="size-3 text-gold-dark" />
                  <time dateTime={article.publishedAt ?? undefined}>{formattedDate}</time>
                </span>
              </>
            )}
          </div>

          <h3 className="mt-3.5 font-serif text-xl font-normal leading-[1.25] text-forest transition-colors group-hover:text-forest-dark">
            <Link
              href={href}
              className="focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-gold-dark"
            >
              {article.title}
            </Link>
          </h3>

          <p className="mt-3 line-clamp-3 font-sans text-sm font-light leading-relaxed text-[#5c4a2c]">
            {article.excerpt}
          </p>
        </div>

        <div className="mt-6 flex items-center justify-between gap-3 border-t border-forest/10 pt-4">
          <span className="font-sans text-[11px] font-light text-[#5c4a2c]/80">
            {readingMinutes} min de lectura
          </span>

          <Link
            href={href}
            className="inline-flex items-center gap-1.5 font-sans text-[11px] font-semibold uppercase tracking-[0.18em] text-forest transition-colors hover:text-gold-dark focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-gold-dark"
          >
            <span>Leer más</span>
            <ArrowRight
              aria-hidden
              className="size-3.5 transition-transform duration-300 group-hover:translate-x-1"
            />
          </Link>
        </div>
      </div>
    </article>
  );
}
