import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, Calendar, Clock, User } from "lucide-react";
import ArticleContent from "@/components/blog/ArticleContent";
import BlogCard from "@/components/blog/BlogCard";
import {
  estimateReadingTimeMinutes,
  formatBlogDate,
  publicBlogService,
} from "@/lib/blog";

// On-demand revalidation via POST /internal/revalidate-blog/ (no periodic ISR polling).
// Next.js defaults `dynamicParams` to `true` in standalone mode so newly published
// slugs render on demand without requiring a rebuild, while staying compatible with static export.

interface BlogArticlePageProps {
  params: Promise<{ slug: string }>;
}

export async function generateStaticParams() {
  const slugs = await publicBlogService.getPublishedSlugs();
  return slugs.map((slug) => ({ slug }));
}

export async function generateMetadata({
  params,
}: BlogArticlePageProps): Promise<Metadata> {
  const { slug } = await params;
  const article = await publicBlogService.getPublishedArticleBySlug(slug);

  if (!article) {
    return {
      title: "Artículo no encontrado — Lomas Altas",
      robots: { index: false, follow: false },
    };
  }

  const title = article.seo?.title?.trim() || `${article.title} — Lomas Altas`;
  const description = article.seo?.description?.trim() || article.excerpt;
  const canonicalUrl = `/blog/${article.slug}`;

  return {
    title,
    description,
    alternates: {
      canonical: canonicalUrl,
    },
    openGraph: {
      title,
      description,
      type: "article",
      url: canonicalUrl,
      publishedTime: article.publishedAt ?? undefined,
      modifiedTime: article.updatedAt,
      authors: article.author ? [article.author] : undefined,
      ...(article.featuredImage
        ? {
            images: [
              {
                url: article.featuredImage,
                alt: article.featuredImageAlt || article.title,
              },
            ],
          }
        : {}),
    },
    twitter: {
      card: "summary_large_image",
      title,
      description,
      ...(article.featuredImage ? { images: [article.featuredImage] } : {}),
    },
  };
}

export default async function BlogArticlePage({ params }: BlogArticlePageProps) {
  const { slug } = await params;
  const article = await publicBlogService.getPublishedArticleBySlug(slug);

  if (!article) {
    notFound();
  }

  const relatedArticles = await publicBlogService.getRelatedArticles(article, 3);
  const formattedDate = formatBlogDate(article.publishedAt);
  const readingMinutes = estimateReadingTimeMinutes(article.content);

  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "BlogPosting",
    headline: article.seo?.title?.trim() || article.title,
    description: article.seo?.description?.trim() || article.excerpt,
    image: article.featuredImage,
    datePublished: article.publishedAt ?? undefined,
    dateModified: article.updatedAt,
    author: {
      "@type": "Organization",
      name: article.author,
    },
    publisher: {
      "@type": "Organization",
      name: "Lomas Altas",
    },
    articleSection: article.category,
    keywords: article.tags?.join(", "),
  };

  return (
    <main className="flex-1 bg-cream pt-[calc(var(--nav-h)+2.75rem)] pb-20 md:pt-[calc(var(--nav-h)+3.75rem)] md:pb-28">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }}
      />

      <article className="mx-auto max-w-4xl px-6">
        {/* Back navigation */}
        <div className="mb-8">
          <Link
            href="/blog"
            className="inline-flex items-center gap-2 font-sans text-xs font-medium uppercase tracking-[0.18em] text-[#5c4a2c] transition-colors hover:text-forest focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-gold-dark"
          >
            <ArrowLeft aria-hidden className="size-3.5" />
            <span>Volver al blog</span>
          </Link>
        </div>

        {/* Article Header */}
        <header className="max-w-3xl">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 font-sans text-[11px] font-semibold uppercase tracking-[0.22em] text-[#7a6636]">
            <span>{article.category}</span>
            {formattedDate && (
              <>
                <span aria-hidden className="text-forest/25">
                  •
                </span>
                <span className="inline-flex items-center gap-1.5 font-medium normal-case tracking-normal text-[#5c4a2c]">
                  <Calendar aria-hidden className="size-3.5 text-gold-dark" />
                  <time dateTime={article.publishedAt ?? undefined}>{formattedDate}</time>
                </span>
              </>
            )}
            <span aria-hidden className="text-forest/25">
              •
            </span>
            <span className="inline-flex items-center gap-1.5 font-medium normal-case tracking-normal text-[#5c4a2c]">
              <Clock aria-hidden className="size-3.5 text-gold-dark" />
              {readingMinutes} min de lectura
            </span>
          </div>

          <h1 className="mt-5 font-serif text-3xl font-normal leading-[1.16] text-balance text-forest sm:text-4xl lg:text-[2.75rem]">
            {article.title}
          </h1>

          <p className="mt-6 font-serif text-lg italic leading-relaxed text-[#5c4a2c] sm:text-xl">
            {article.excerpt}
          </p>

          <div className="mt-6 flex items-center gap-2 border-y border-forest/12 py-3.5 font-sans text-xs text-[#5c4a2c]">
            <User aria-hidden className="size-3.5 text-gold-dark" />
            <span>
              Por <strong className="font-medium text-forest">{article.author}</strong>
            </span>
          </div>
        </header>

        {/* Featured Image */}
        {article.featuredImage && (
          <figure className="mt-8 sm:mt-10">
            <div className="relative aspect-[16/9] w-full overflow-hidden border border-forest/12 bg-cream-dark shadow-md">
              <Image
                src={article.featuredImage}
                alt={article.featuredImageAlt || article.title}
                fill
                priority
                unoptimized={article.featuredImage.startsWith("http://127.0.0.1")}
                sizes="(max-width: 896px) 100vw, 896px"
                className="object-cover"
              />
            </div>
            {article.featuredImageAlt && (
              <figcaption className="mt-3 font-sans text-xs font-light leading-relaxed text-[#5c4a2c]/85">
                {article.featuredImageAlt}
              </figcaption>
            )}
          </figure>
        )}

        {/* Article Body */}
        <div className="mx-auto mt-10 max-w-[68ch] sm:mt-12">
          <ArticleContent content={article.content} contentFormat={article.contentFormat} />

          {/* Optional Tags */}
          {article.tags && article.tags.length > 0 && (
            <div className="mt-10 flex flex-wrap items-center gap-2 border-t border-forest/12 pt-6">
              <span className="mr-1 font-sans text-[10px] font-semibold uppercase tracking-[0.2em] text-[#7a6636]">
                Temas:
              </span>
              {article.tags.map((tag) => (
                <span
                  key={tag}
                  className="border border-forest/15 bg-white px-3 py-1 font-sans text-[11px] text-[#5c4a2c]"
                >
                  {tag}
                </span>
              ))}
            </div>
          )}

          {/* Bottom Navigation & Inquiry Strip */}
          <div className="mt-12 flex flex-col items-start justify-between gap-5 border-t border-forest/15 pt-8 sm:flex-row sm:items-center">
            <Link
              href="/blog"
              className="inline-flex items-center gap-2 font-sans text-xs font-semibold uppercase tracking-[0.18em] text-forest transition-colors hover:text-gold-dark focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-gold-dark"
            >
              <ArrowLeft aria-hidden className="size-3.5" />
              <span>Todos los artículos</span>
            </Link>

            <Link
              href="/contacto"
              className="inline-flex items-center justify-center bg-forest px-6 py-3 font-sans text-xs font-medium uppercase tracking-[0.18em] text-cream transition-colors hover:bg-forest-dark focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-gold-dark"
            >
              Solicitar información
            </Link>
          </div>
        </div>
      </article>

      {/* Related Articles */}
      {relatedArticles.length > 0 && (
        <section
          aria-labelledby="articulos-relacionados-heading"
          className="mx-auto mt-20 max-w-6xl border-t border-forest/12 px-6 pt-16"
        >
          <div className="mb-10 flex items-center gap-4">
            <h2
              id="articulos-relacionados-heading"
              className="font-serif text-2xl font-normal text-forest sm:text-3xl"
            >
              Artículos relacionados
            </h2>
            <span aria-hidden className="h-px flex-1 bg-forest/15" />
          </div>

          <div className="grid grid-cols-1 gap-8 md:grid-cols-2 lg:grid-cols-3">
            {relatedArticles.map((related) => (
              <BlogCard key={related.id} article={related} />
            ))}
          </div>
        </section>
      )}
    </main>
  );
}
