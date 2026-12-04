import type { Metadata } from "next";
import AdminArticlesClient from "@/components/admin/AdminArticlesClient";

export const metadata: Metadata = {
  title: "Artículos",
};

export default function AdminArticlesPage() {
  return <AdminArticlesClient />;
}
