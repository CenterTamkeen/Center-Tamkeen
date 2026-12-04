"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { requireRole } from "@/lib/auth/roles";
import { isQrUuid } from "@/lib/storefront/lesson-qr";
import { buildCourseHref } from "@/lib/storefront/links";
import { createClient } from "@/lib/supabase/server";

export async function redeemLessonQrAction(_previous: string, form: FormData) {
  const token = form.get("token");
  if (!isQrUuid(token)) return "رابط التفعيل غير صالح.";

  await requireRole("student", `/lesson-qr/${token}`);
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("redeem_lesson_qr_code", {
    qr_token: token,
  });
  if (error) return "تعذّر تفعيل الحصة. جرّب تاني.";

  const lesson = data?.[0];
  if (!lesson) return "الكود اتستخدم قبل كده أو الحصة مش متاحة للتفعيل.";

  const courseHref = buildCourseHref({
    id: lesson.course_id,
    teacher: { slug: lesson.teacher_slug },
  });
  revalidatePath(courseHref);
  revalidatePath("/dashboard/student");
  redirect(`${courseHref}?lesson=${lesson.lesson_id}#study`);
}
