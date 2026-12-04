import type { Metadata } from "next";
import ArticlesTableView from "@/components/admin/ArticlesTableView";
import { getServerSession } from "@/lib/admin/session";
import { pbAdminListArticles } from "@/lib/pocketbase/articles";

export const metadata: Metadata = {
  title: "Artículos",
};

export const dynamic = "force-dynamic";

export default async function AdminArticlesPage() {
  const session = await getServerSession();
  const result =
    session.status === "authenticated" && session.pb
      ? await pbAdminListArticles(session.pb, { page: 1, pageSize: 200 })
      : null;

  const articles = result && result.ok ? result.data.items : [];
  const userRole = session.user?.role ?? "editor";

  return (
    <div className="space-y-5">
      <ArticlesTableView initialArticles={articles} userRole={userRole} />
    </div>
  );
}
