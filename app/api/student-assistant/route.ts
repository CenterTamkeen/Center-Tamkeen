import { NextResponse } from "next/server";
import { z } from "zod";

import { assistantsEnabled } from "@/lib/assistant/config";
import {
  assistantPages,
  assistantPlaybackStates,
  assistantQuestionLimit,
} from "@/lib/assistant/contracts";
import { answerCurriculum } from "@/lib/assistant/curriculum";
import { getAssistantCourseOptions } from "@/lib/assistant/student-courses";
import { answerSupport } from "@/lib/assistant/support";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";

export const maxDuration = 60;

const requestSchema = z.object({
  mode: z.enum(["support", "curriculum"]),
  courseId: z.uuid().optional(),
  lessonId: z.uuid().optional(),
  context: z
    .object({
      page: z.enum(assistantPages),
      playback: z.enum(assistantPlaybackStates).optional(),
    })
    .optional(),
  questions: z
    .array(z.string().trim().min(1).max(assistantQuestionLimit))
    .min(1)
    .max(3),
});

function fail(error: string, status: number) {
  return NextResponse.json({ error }, { status });
}

async function getAssistantStudent() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user)
    return { error: fail("سجّل الدخول بحساب طالب عشان تستخدم المساعد.", 401) };

  const [profile, student] = await Promise.all([
    supabase.from("profiles").select("role").eq("id", user.id).maybeSingle(),
    supabase
      .from("students")
      .select("id")
      .eq("profile_id", user.id)
      .maybeSingle(),
  ]);
  if (profile.error || student.error) throw profile.error ?? student.error;
  if (profile.data?.role !== "student" || !student.data) {
    return { error: fail("مساعد تمكين متاح لحسابات الطلاب.", 403) };
  }

  return { supabase, profileId: user.id, studentId: student.data.id };
}

export async function GET(request: Request) {
  if (!assistantsEnabled()) return fail("مساعد تمكين غير متاح حاليًا.", 503);

  const courseId = new URL(request.url).searchParams.get("courseId");
  const currentCourse = z.uuid().safeParse(courseId).data;
  try {
    const student = await getAssistantStudent();
    if (student.error) return student.error;
    return NextResponse.json(
      await getAssistantCourseOptions(
        student.supabase,
        student.studentId,
        currentCourse,
      ),
      { headers: { "Cache-Control": "private, no-store" } },
    );
  } catch {
    return fail("تعذّر تحميل كورساتك. جرّب مرة تانية.", 503);
  }
}

export async function POST(request: Request) {
  if (!assistantsEnabled()) return fail("مساعد تمكين غير متاح حاليًا.", 503);

  const payload = requestSchema.safeParse(
    await request.json().catch(() => null),
  );
  if (!payload.success)
    return fail("راجع السؤال أو اختار الكورس من القائمة.", 400);

  const { mode, courseId, lessonId, questions, context } = payload.data;
  try {
    const student = await getAssistantStudent();
    if (student.error) return student.error;
    const { supabase, studentId, profileId } = student;

    const assistantDb = createAdminClient();
    const quota = await assistantDb.rpc("assistant_consume_request", {
      request_profile_id: profileId,
    });
    if (quota.error) throw quota.error;
    if (!quota.data)
      return fail("بعت أسئلة كتير في وقت قصير. استنى دقيقة وجرّب تاني.", 429);

    if (mode === "support") {
      return NextResponse.json(
        await answerSupport(
          supabase,
          studentId,
          questions,
          courseId,
          lessonId,
          context,
        ),
      );
    }

    if (!courseId) return fail("اختار الكورس الأول.", 400);
    const [access, course] = await Promise.all([
      supabase.rpc("can_access_course", { course_uuid: courseId }),
      supabase
        .from("courses")
        .select("id, teacher:teachers(slug)")
        .eq("id", courseId)
        .maybeSingle(),
    ]);
    if (access.error || course.error) throw access.error ?? course.error;
    if (!access.data || !course.data)
      return fail("الكورس غير متاح لحسابك.", 403);

    const lesson = lessonId
      ? await supabase
          .from("lessons")
          .select("title")
          .eq("id", lessonId)
          .eq("course_id", courseId)
          .maybeSingle()
      : null;
    if (lesson?.error) throw lesson.error;

    return NextResponse.json(
      await answerCurriculum(
        assistantDb,
        studentId,
        course.data,
        questions,
        lesson?.data?.title,
      ),
    );
  } catch (error) {
    const code =
      error instanceof Error
        ? error.name
        : z.object({ code: z.string() }).safeParse(error).data?.code;
    console.error("[student-assistant]", code);
    return fail("مساعد تمكين غير متاح مؤقتًا. جرّب مرة تانية بعد شوية.", 503);
  }
}
