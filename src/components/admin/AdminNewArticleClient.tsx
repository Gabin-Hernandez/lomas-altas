"use client";

import { useAdminAuth } from "@/components/admin/AdminAuthProvider";
import ArticleForm from "@/components/admin/ArticleForm";

export default function AdminNewArticleClient() {
  const { user } = useAdminAuth();
  return <ArticleForm mode="create" userRole={user?.role ?? "editor"} />;
}
