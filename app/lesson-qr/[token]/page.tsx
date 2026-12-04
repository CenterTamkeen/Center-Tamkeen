import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { getCurrentUserProfile } from "@/lib/auth/roles";
import { isQrUuid } from "@/lib/storefront/lesson-qr";

import { RedeemLessonQrForm } from "./redeem-form";

export const metadata: Metadata = {
  title: "تفعيل حصة",
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};

export default async function LessonQrPage({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  const { token } = await params;
  if (!isQrUuid(token)) notFound();

  const session = await getCurrentUserProfile();
  const loginHref = `/login?next=${encodeURIComponent(`/lesson-qr/${token}`)}`;

  return (
    <main className="container-page grid min-h-[65vh] place-items-center py-12">
      <section className="glass-panel-strong w-full max-w-md space-y-4 rounded-2xl p-6 text-center sm:p-8">
        <h1 className="heading-gradient text-2xl font-black">تفعيل الحصة</h1>
        {!session ? (
          <>
            <p className="text-foreground/70">
              سجّل دخول بحساب الطالب عشان تفعّل الحصة.
            </p>
            <Link href={loginHref} className="btn-primary">
              تسجيل الدخول
            </Link>
          </>
        ) : session.profile.role === "student" ? (
          <>
            <p className="text-foreground/70">
              هتتفعّل الحصة لحساب {session.profile.full_name}.
            </p>
            <RedeemLessonQrForm token={token} />
          </>
        ) : (
          <p className="text-foreground/70">
            افتح رابط الـ QR من حساب طالب عشان تفعّل الحصة.
          </p>
        )}
      </section>
    </main>
  );
}
