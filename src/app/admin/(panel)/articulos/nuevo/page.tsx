import type { Metadata } from "next";
import ArticleForm from "@/components/admin/ArticleForm";
import { getServerSession } from "@/lib/admin/session";

export const metadata: Metadata = {
  title: "Nuevo artículo",
};

export const dynamic = "force-dynamic";

export default async function AdminNewArticlePage() {
  const session = await getServerSession();
  const userRole = session.user?.role ?? "editor";
  return <ArticleForm mode="create" userRole={userRole} />;
}
