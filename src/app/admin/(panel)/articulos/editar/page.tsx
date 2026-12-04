import { Suspense } from "react";
import type { Metadata } from "next";
import { Loader2 } from "lucide-react";
import AdminEditArticleClient from "@/components/admin/AdminEditArticleClient";

export const metadata: Metadata = {
  title: "Editar artículo",
};

export default function AdminEditArticleStaticPage() {
  return (
    <Suspense
      fallback={
        <div className="flex items-center justify-center gap-2 rounded-sm border border-forest/12 bg-white px-6 py-16 text-xs text-[#5c4a2c]">
          <Loader2 aria-hidden className="size-4 animate-spin text-forest" />
          <span>Cargando editor…</span>
        </div>
      }
    >
      <AdminEditArticleClient />
    </Suspense>
  );
}
