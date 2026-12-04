import type { Metadata } from "next";
import AdminNewArticleClient from "@/components/admin/AdminNewArticleClient";

export const metadata: Metadata = {
  title: "Nuevo artículo",
};

export default function AdminNewArticlePage() {
  return <AdminNewArticleClient />;
}
