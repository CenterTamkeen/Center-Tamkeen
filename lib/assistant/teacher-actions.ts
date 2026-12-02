"use server";

import { z } from "zod";

import { assistantsEnabled } from "@/lib/assistant/config";
import { curriculumTextLimit } from "@/lib/assistant/contracts";
import { chunkCurriculumText } from "@/lib/assistant/curriculum";
import { embedAssistantText } from "@/lib/assistant/workers-ai";
import { getCurrentUserProfile } from "@/lib/auth/roles";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";

const sourceInput = z.object({ courseId: z.uuid(), lessonId: z.uuid() });

async function getOwnedLesson(courseId: string, lessonId: string) {
  if (
    !assistantsEnabled() ||
    !sourceInput.safeParse({ courseId, lessonId }).success
  )
    return null;
  const session = await getCurrentUserProfile();
  if (session?.profile.role !== "teacher") return null;

  const supabase = await createClient();
  const [lesson, teacher] = await Promise.all([
    supabase
      .from("lessons")
      .select("course:courses!inner(teacher_id)")
      .eq("id", lessonId)
      .eq("course_id", courseId)
      .maybeSingle(),
    supabase
      .from("teachers")
      .select("id")
      .eq("profile_id", session.profile.id)
      .maybeSingle(),
  ]);
  if (teacher.error || lesson.error) throw teacher.error ?? lesson.error;
  if (!teacher.data || lesson.data?.course.teacher_id !== teacher.data.id)
    return null;
  return { profileId: session.profile.id, supabase };
}

export async function loadCurriculumSource(courseId: string, lessonId: string) {
  try {
    const owner = await getOwnedLesson(courseId, lessonId);
    if (!owner) return { error: "الحصة غير متاحة للتعديل." };

    const { data, error } = await owner.supabase.rpc(
      "assistant_get_lesson_source",
      {
        target_course_id: courseId,
        target_lesson_id: lessonId,
      },
    );
    if (error) throw error;
    return { content: data ?? "" };
  } catch {
    return { error: "تعذّر تحميل نص الحصة. حاول مرة أخرى." };
  }
}

export async function saveCurriculumSource(
  courseId: string,
  lessonId: string,
  content: string | null,
) {
  if (content !== null && typeof content !== "string")
    return { error: "نص الحصة غير صالح." };
  const text = content?.trim() ?? null;
  if (
    text !== null &&
    (text.length < 60 || text.length > curriculumTextLimit)
  ) {
    return { error: "اكتب نصًا بين ٦٠ و٢٤٬٠٠٠ حرف." };
  }

  try {
    const owner = await getOwnedLesson(courseId, lessonId);
    if (!owner) return { error: "الحصة غير متاحة للتعديل." };

    const quota = await createAdminClient().rpc("assistant_consume_request", {
      request_profile_id: owner.profileId,
    });
    if (quota.error) throw quota.error;
    if (!quota.data) return { error: "انتظر دقيقة قبل حفظ نص آخر." };

    const chunks = text === null ? [] : chunkCurriculumText(text);
    const embeddings = chunks.length ? await embedAssistantText(chunks) : [];
    const { error } = await owner.supabase.rpc(
      "assistant_replace_lesson_source",
      {
        target_course_id: courseId,
        target_lesson_id: lessonId,
        source_content: text,
        source_chunks: chunks.map((chunk, index) => ({
          content: chunk,
          embedding: embeddings[index],
        })),
      },
    );
    if (error) throw error;
    return { content: text ?? "" };
  } catch {
    return { error: "تعذّر تحديث محتوى مساعد المنهج. حاول مرة أخرى." };
  }
}
