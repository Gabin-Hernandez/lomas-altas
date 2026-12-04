import type { ReactNode } from "react";
import AdminShell from "@/components/admin/AdminShell";
import { requireEditorialRole } from "@/lib/admin/session";

export const dynamic = "force-dynamic";

export default async function AdminPanelLayout({ children }: { children: ReactNode }) {
  const user = await requireEditorialRole();
  return <AdminShell user={user}>{children}</AdminShell>;
}
