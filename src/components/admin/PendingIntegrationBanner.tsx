import { Info } from "lucide-react";
import { cn } from "@/lib/utils";

interface PendingIntegrationBannerProps {
  title: string;
  description: string;
  className?: string;
}

export default function PendingIntegrationBanner({
  title,
  description,
  className,
}: PendingIntegrationBannerProps) {
  return (
    <div
      role="status"
      className={cn(
        "flex items-start gap-3 rounded-sm border border-gold-dark/30 bg-gold-light/20 px-4 py-3 text-forest",
        className
      )}
    >
      <Info aria-hidden className="mt-0.5 size-4 shrink-0 text-gold-dark" />
      <div className="text-xs leading-relaxed">
        <p className="font-semibold text-forest">{title}</p>
        <p className="mt-0.5 text-[#5c4a2c]">{description}</p>
      </div>
    </div>
  );
}
