import type { Metadata } from "next";

import { getAdminStats } from "@/lib/admin/data";
import { formatPrice } from "@/lib/storefront/data";

export const metadata: Metadata = {
  title: "لوحة الإدارة",
};

function StatCard({
  label,
  value,
  hint,
}: {
  label: string;
  value: string;
  hint: string;
}) {
  return (
    <article className="card-modern min-w-0 p-4 sm:p-5">
      <p className="text-foreground/55 text-sm font-semibold">{label}</p>
      <p className="heading-gradient mt-2 text-2xl font-black break-words sm:text-3xl">
        {value}
      </p>
      <p className="text-foreground/55 mt-2 text-sm leading-6">{hint}</p>
    </article>
  );
}

export default async function AdminDashboardPage() {
  const stats = await getAdminStats();

  return (
    <div className="space-y-6">
      <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        <StatCard
          label="المدرسين"
          value={stats.totalTeachers.toLocaleString("ar-EG")}
          hint={`${stats.activeTeachers.toLocaleString("ar-EG")} مدرس مفعل`}
        />
        <StatCard
          label="الكورسات"
          value={stats.totalCourses.toLocaleString("ar-EG")}
          hint={`${stats.publishedCourses.toLocaleString("ar-EG")} كورس منشور`}
        />
        <StatCard
          label="أكواد متاحة"
          value={stats.availableActivationCodes.toLocaleString("ar-EG")}
          hint={`${stats.totalActivationCodes.toLocaleString("ar-EG")} كود متولد إجمالًا`}
        />
        <StatCard
          label="أكواد مستخدمة"
          value={stats.usedActivationCodes.toLocaleString("ar-EG")}
          hint={`${stats.expiredActivationCodes.toLocaleString("ar-EG")} كود منتهي وغير مستخدم`}
        />
        <StatCard
          label="إجمالي المبيعات"
          value={formatPrice(stats.totalSales)}
          hint="من الأكواد المستخدمة والاشتراكات المفعلة"
        />
        <StatCard
          label="أرباح السنتر"
          value={formatPrice(stats.centerEarnings)}
          hint="المبيعات ناقص أرباح المدرسين المسجلة"
        />
      </section>
    </div>
  );
}
