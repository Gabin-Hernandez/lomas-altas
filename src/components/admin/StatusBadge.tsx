import { cn } from "@/lib/utils";
import { ARTICLE_STATUS_LABELS, type ArticleStatus } from "@/lib/admin/types";

interface StatusBadgeProps {
  status: ArticleStatus;
  className?: string;
}

export default function StatusBadge({ status, className }: StatusBadgeProps) {
  const isPublished = status === "published";

  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 font-sans text-[11px] font-medium tracking-wide",
        isPublished
          ? "border-forest/20 bg-forest/10 text-forest"
          : "border-gold-dark/35 bg-gold-light/30 text-[#5c4a2c]",
        className
      )}
    >
      <span
        aria-hidden
        className={cn(
          "size-1.5 rounded-full",
          isPublished ? "bg-forest" : "bg-gold-dark"
        )}
      />
      {ARTICLE_STATUS_LABELS[status]}
    </span>
  );
}
