import type { Metadata } from "next";
import type { ReactNode } from "react";
import { AdminAuthProvider } from "@/components/admin/AdminAuthProvider";

export const metadata: Metadata = {
  title: {
    default: "Administración del Blog | Lomas Altas",
    template: "%s | Admin Lomas Altas",
  },
  description: "Panel administrativo interno para la gestión editorial del blog de Lomas Altas.",
  robots: {
    index: false,
    follow: false,
  },
};

export default function AdminRootLayout({ children }: { children: ReactNode }) {
  return <AdminAuthProvider>{children}</AdminAuthProvider>;
}
