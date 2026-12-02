import type { AssistantCourseOptions } from "@/lib/assistant/contracts";
import type { createClient } from "@/lib/supabase/server";

type StudentClient = Awaited<ReturnType<typeof createClient>>;

export async function getAssistantCourseOptions(
  supabase: StudentClient,
  studentId: string,
  currentCourseId?: string,
): Promise<AssistantCourseOptions> {
  const [enrollments, orders, currentCourse] = await Promise.all([
    supabase
      .from("enrollments")
      .select("course:courses!inner(id, title)")
      .eq("student_id", studentId)
      .order("enrolled_at", { ascending: false }),
    supabase
      .from("order_items")
      .select("order:orders!inner(student_id), course:courses!inner(id, title)")
      .eq("order.student_id", studentId)
      .limit(50),
    currentCourseId
      ? supabase
          .from("courses")
          .select("id, title")
          .eq("id", currentCourseId)
          .maybeSingle()
      : null,
  ]);

  const error = enrollments.error ?? orders.error ?? currentCourse?.error;
  if (error) throw error;
  const enrolled = (enrollments.data ?? []).map(({ course }) => course);
  const support = new Map(enrolled.map((course) => [course.id, course]));
  for (const { course } of orders.data ?? []) support.set(course.id, course);
  if (currentCourse?.data)
    support.set(currentCourse.data.id, currentCourse.data);

  const access = await Promise.all(
    enrolled.map((course) =>
      supabase.rpc("can_access_course", { course_uuid: course.id }),
    ),
  );
  const accessError = access.find((result) => result.error)?.error;
  if (accessError) throw accessError;

  return {
    support: [...support.values()],
    curriculum: enrolled.filter((_, index) => access[index].data === true),
  };
}
