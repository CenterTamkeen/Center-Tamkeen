import type { ReactNode } from "react";

import { AdminSidebar } from "@/components/dashboard/admin-sidebar";
import { DashboardShell } from "@/components/dashboard/dashboard-shell";
import { requireRole } from "@/lib/auth/roles";

export const dynamic = "force-dynamic";

type AdminLayoutProps = {
  children: ReactNode;
};

export default async function AdminLayout({ children }: AdminLayoutProps) {
  const { profile } = await requireRole("admin", "/dashboard/admin");

  return (
    <DashboardShell title={`أهلًا ${profile.full_name}`} eyebrow="لوحة الإدارة">
      <div className="grid min-w-0 gap-4 sm:gap-6 lg:grid-cols-[220px_minmax(0,1fr)]">
        <AdminSidebar />
        <div className="min-w-0">{children}</div>
      </div>
    </DashboardShell>
  );
}
