"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { requireRole } from "@/lib/auth/roles";
import { isQrUuid } from "@/lib/storefront/lesson-qr";
import { createClient } from "@/lib/supabase/server";

import {
  lessonQrGenerationError,
  lessonQrGenerationIssues,
} from "./eligibility";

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
    .select(
      "course_id, is_free_preview, bunny_video_id, youtube_video_id, course:courses(is_published, teacher:teachers(is_active))",
    )
    .eq("id", lessonId)
    .maybeSingle();
  if (lessonError) return "تعذّر تحميل بيانات الحصة. جرّب تاني.";
  if (!lesson?.course)
    return lessonQrGenerationError("lesson_qr_missing_lesson");

  const issues = lessonQrGenerationIssues(lesson.course, lesson);
  if (issues.length) return issues.join(" ");

  const { data: batchId, error } = await supabase.rpc(
    "generate_lesson_qr_batch",
    {
      lesson_uuid: lessonId,
      code_count: count,
    },
  );
  if (error || !batchId) return lessonQrGenerationError(error?.message ?? "");

  redirect(
    `/dashboard/admin/lesson-qr?course=${lesson.course_id}&lesson=${lessonId}&batch=${batchId}`,
  );
}

export async function deleteLessonQrAction(_previous: string, form: FormData) {
  await requireRole("admin", "/dashboard/admin/lesson-qr");
  const batchId = form.get("batch");
  const position = Number(form.get("position"));
  if (
    !isQrUuid(batchId) ||
    !Number.isInteger(position) ||
    position < 1 ||
    position > 200
  ) {
    return "الكود غير صالح للحذف.";
  }

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("delete_unused_lesson_qr_code", {
    batch_uuid: batchId,
    code_position: position,
  });
  if (error) return "تعذّر حذف الكود. جرّب تاني.";
  if (data === "used") return "طالب فعّل الكود بالفعل، فالكود ما ينفعش يتحذف.";
  if (data !== "deleted") return "الكود مش موجود. حدّث الصفحة وشوف الدفعة.";

  revalidatePath("/dashboard/admin/lesson-qr");
  return "";
}
