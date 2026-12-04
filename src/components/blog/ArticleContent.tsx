import { Fragment } from "react";
import type { ArticleContentFormat } from "@/lib/admin/types";

interface ArticleContentProps {
  content: string;
  contentFormat?: ArticleContentFormat;
}

/**
 * Safe editorial content renderer for public articles.
 *
 * Currently renders plain-text paragraphs while preserving intentional single
 * line breaks and never interpreting arbitrary unsanitized HTML.
 *
 * The `contentFormat` switch provides a single extension point to add a
 * Markdown/MDX parser or sanitized rich-text renderer later without modifying
 * the `/blog/[slug]` page template.
 */
export default function ArticleContent({
  content,
  contentFormat = "plain",
}: ArticleContentProps) {
  const normalized = content.replace(/\r\n/g, "\n").trim();

  if (!normalized) {
    return null;
  }

  // Future formats (`markdown` / sanitized `html`) will branch cleanly here.
  void contentFormat;

  const paragraphs = normalized.split(/\n{2,}/);

  return (
    <div className="space-y-6 font-sans text-[15px] font-light leading-[1.85] text-[#3d3426] sm:text-base sm:leading-[1.9]">
      {paragraphs.map((paragraph, pIndex) => {
        const lines = paragraph.split("\n");
        return (
          <p
            key={pIndex}
            className={
              pIndex === 0
                ? "first-letter:float-left first-letter:mr-3 first-letter:font-serif first-letter:text-5xl first-letter:leading-[0.88] first-letter:text-forest"
                : undefined
            }
          >
            {lines.map((line, lIndex) => (
              <Fragment key={lIndex}>
                {lIndex > 0 && <br />}
                {line}
              </Fragment>
            ))}
          </p>
        );
      })}
    </div>
  );
}
