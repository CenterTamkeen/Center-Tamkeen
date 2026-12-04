import { hasPlayableVideo } from "@/lib/storefront/lessons";

const messages = {
  lesson_qr_unpublished_course:
    "الكورس مش منشور. انشره الأول عشان الطالب يقدر يفتح الحصة.",
  lesson_qr_inactive_teacher: "حساب المدرس غير نشط. فعّل حسابه الأول.",
  lesson_qr_missing_video: "الحصة مفيهاش فيديو. ضيف فيديو للحصة الأول.",
  lesson_qr_free_preview:
    "الحصة معاينة مجانية. الطالب يقدر يفتحها من صفحة الكورس.",
  lesson_qr_missing_lesson: "الحصة مش موجودة. اختار حصة تانية.",
} as const;

export function lessonQrGenerationIssues(
  course: { is_published: boolean; teacher: { is_active: boolean } | null },
  lesson?: {
    is_free_preview: boolean;
    bunny_video_id: string | null;
    youtube_video_id: string | null;
  },
) {
  const issues: string[] = [];
  if (!course.is_published) issues.push(messages.lesson_qr_unpublished_course);
  if (!course.teacher?.is_active)
    issues.push(messages.lesson_qr_inactive_teacher);
  if (lesson && !hasPlayableVideo(lesson))
    issues.push(messages.lesson_qr_missing_video);
  if (lesson?.is_free_preview) issues.push(messages.lesson_qr_free_preview);
  return issues;
}

export function lessonQrGenerationError(code: string) {
  if (Object.hasOwn(messages, code)) {
    return messages[code as keyof typeof messages];
  }
  return "تعذّر توليد الأكواد. جرّب تاني.";
}
