"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

import { cn } from "@/lib/utils";

import { DashboardLinkPending } from "./dashboard-link-pending";

const links = [
  {
    href: "/dashboard/admin",
    label: "النظرة العامة",
    icon: <path d="M12 20V10M18 20V4M6 20v-4" />,
  },
  {
    href: "/dashboard/admin/teachers",
    label: "المدرسين",
    icon: (
      <>
        <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" />
        <circle cx="9" cy="7" r="4" />
        <path d="M22 21v-2a4 4 0 0 0-3-3.87" />
        <path d="M16 3.13a4 4 0 0 1 0 7.75" />
      </>
    ),
  },
  {
    href: "/dashboard/admin/courses",
    label: "الكورسات",
    icon: (
      <>
        <rect x="3" y="4" width="18" height="14" rx="2" />
        <path d="M8 21h8M12 18v3" />
      </>
    ),
  },
  {
    href: "/dashboard/admin/activation-codes",
    label: "أكواد التفعيل",
    icon: (
      <>
        <rect x="3" y="11" width="18" height="10" rx="2" />
        <path d="M7 11V7a5 5 0 0 1 10 0v4" />
        <path d="M12 15v2" />
      </>
    ),
  },
  {
    href: "/dashboard/admin/lesson-qr",
    label: "QR الحصص",
    icon: (
      <path d="M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h3v3h-3zM21 14v3M14 21h3m4-1v1" />
    ),
  },
  {
    href: "/dashboard/admin/announcements",
    label: "الإعلانات",
    icon: (
      <>
        <rect x="3" y="5" width="18" height="14" rx="2" />
        <path d="M7 15l3-3 2 2 3-4 2 3" />
      </>
    ),
  },
  {
    href: "/dashboard/admin/notifications",
    label: "الإشعارات",
    icon: (
      <>
        <path d="M10.27 21a2 2 0 0 0 3.46 0" />
        <path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9" />
      </>
    ),
  },
  {
    href: "/dashboard/admin/students",
    label: "الطلاب",
    icon: (
      <>
        <path d="M18 21a6 6 0 0 0-12 0" />
        <circle cx="12" cy="8" r="4" />
      </>
    ),
  },
  {
    href: "/dashboard/admin/reports",
    label: "التقارير",
    icon: (
      <>
        <path d="M3 3v18h18" />
        <path d="m19 9-5 5-4-4-3 3" />
      </>
    ),
  },
  {
    href: "/dashboard/admin/exports",
    label: "تصدير البيانات",
    icon: (
      <>
        <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
        <path d="M7 10l5 5 5-5" />
        <path d="M12 15V3" />
      </>
    ),
  },
  {
    href: "/dashboard/admin/reviews",
    label: "التقييمات",
    icon: (
      <>
        <path d="M12 17.27 18.18 21l-1.64-7.03L22 9.24l-7.19-.61L12 2 9.19 8.63 2 9.24l5.46 4.73L5.82 21z" />
      </>
    ),
  },
];

export function AdminSidebar() {
  const pathname = usePathname();

  return (
    <aside className="glass-panel-strong rounded-xl p-2 sm:p-3 lg:sticky lg:top-24">
      <nav className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-1">
        {links.map((link) => {
          const active =
            pathname === link.href ||
            (link.href !== "/dashboard/admin" &&
              pathname.startsWith(`${link.href}/`));

          return (
            <Link
              key={link.href}
              href={link.href}
              aria-current={active ? "page" : undefined}
              className={cn(
                "flex min-w-0 items-center gap-2 rounded-xl px-2.5 py-3 text-xs leading-5 font-black transition-all duration-300 sm:px-3 sm:text-sm",
                active
                  ? "bg-primary-500/12 text-primary-700 dark:bg-primary-400/12 dark:text-primary-700 shadow-[inset_0_0_0_1px_rgb(75_200_173/0.24)]"
                  : "text-foreground/70 hover:bg-primary-500/10 hover:text-primary-700 dark:hover:bg-primary-400/10",
              )}
            >
              <svg
                width="17"
                height="17"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                {link.icon}
              </svg>
              {link.label}
              <DashboardLinkPending />
            </Link>
          );
        })}
      </nav>
    </aside>
  );
}
