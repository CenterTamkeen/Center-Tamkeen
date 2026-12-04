"use server";

import { redirect } from "next/navigation";

import { requireRole } from "@/lib/auth/roles";
import { isQrUuid } from "@/lib/storefront/lesson-qr";
import { createClient } from "@/lib/supabase/server";

export async function generateLessonQrAction(
  _previous: string,
  form: FormData,
) {
  await requireRole("admin", "/dashboard/admin/lesson-qr");
  const lessonId = form.get("lesson");
  const count = Number(form.get("count"));

  if (
    !isQrUuid(lessonId) ||
    !Number.isInteger(count) ||
    count < 1 ||
    count > 200
  ) {
    return "اختار الحصة واكتب عدد صحيح من ١ إلى ٢٠٠.";
  }

  const supabase = await createClient();
  const { data: lesson, error: lessonError } = await supabase
    .from("lessons")
    .select("course_id")
    .eq("id", lessonId)
    .maybeSingle();
  if (lessonError || !lesson) return "الحصة مش متاحة للتوليد.";

  const { data: batchId, error } = await supabase.rpc(
    "generate_lesson_qr_batch",
    {
      lesson_uuid: lessonId,
      code_count: count,
    },
  );
  if (error || !batchId) return "تعذّر توليد الأكواد. جرّب تاني.";

  redirect(
    `/dashboard/admin/lesson-qr?course=${lesson.course_id}&lesson=${lessonId}&batch=${batchId}`,
  );
}
