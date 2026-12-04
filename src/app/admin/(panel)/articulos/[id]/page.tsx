import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft, FileSearch } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import ArticleForm from "@/components/admin/ArticleForm";
import { getServerSession } from "@/lib/admin/session";
import { pbAdminGetArticleById } from "@/lib/pocketbase/articles";

export const metadata: Metadata = {
  title: "Editar artículo",
};

export const dynamic = "force-dynamic";

interface EditArticlePageProps {
  params: Promise<{ id: string }>;
}

export default async function AdminEditArticlePage({ params }: EditArticlePageProps) {
  const { id } = await params;
  const session = await getServerSession();
  const result =
    session.status === "authenticated" && session.pb
      ? await pbAdminGetArticleById(session.pb, id)
      : null;

  const article = result && result.ok ? result.data : null;

  if (!article) {
    return (
      <Card className="border-forest/12 bg-white">
        <CardContent className="flex flex-col items-center justify-center px-6 py-16 text-center">
          <span className="inline-flex rounded-sm bg-cream-dark p-3 text-forest">
            <FileSearch aria-hidden className="size-6" />
          </span>
          <h2 className="mt-4 font-serif text-2xl font-medium text-forest">
            Artículo no encontrado
          </h2>
          <p className="mt-2 max-w-md font-sans text-xs leading-relaxed text-[#5c4a2c]">
            No existe un artículo con el identificador{" "}
            <code className="rounded bg-cream-dark px-1.5 py-0.5 text-forest">{id}</code>.
          </p>
          <Link
            href="/admin/articulos"
            className="mt-6 inline-flex items-center gap-2 rounded-sm bg-forest px-4 py-2.5 font-sans text-xs font-medium text-cream hover:bg-forest-dark"
          >
            <ArrowLeft aria-hidden className="size-3.5" />
            Volver al listado de artículos
          </Link>
        </CardContent>
      </Card>
    );
  }

  return (
    <ArticleForm
      mode="edit"
      initialArticle={article}
      userRole={session.user?.role ?? "editor"}
    />
  );
}
