import { NextResponse } from "next/server";
import { z } from "zod";

import {
  curriculumChoiceReply,
  replyWithAccountActions,
  replyWithCourseChoices,
  replyWithStudyPlan,
} from "@/lib/assistant/account";
import { assistantsEnabled } from "@/lib/assistant/config";
import {
  assistantModes,
  assistantPages,
  assistantPlaybackStates,
  assistantQuestionLimit,
  assistantTasks,
  type AssistantReply,
  type AssistantTask,
} from "@/lib/assistant/contracts";
import {
  answerCurriculum,
  planCurriculumSearch,
} from "@/lib/assistant/curriculum";
import {
  planAssistantQuestion,
  redactAssistantQuestion,
} from "@/lib/assistant/planner";
import {
  assistantWelcome,
  getAssistantCourses,
  getAssistantStudyPlan,
  type AssistantStudyPlan,
} from "@/lib/assistant/student-courses";
import {
  answerStudentQuestion,
  replyWithCourseSupport,
  replyWithQrLessonSupport,
} from "@/lib/assistant/support";
import { AssistantWebSearchError } from "@/lib/assistant/web-search";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";

export const maxDuration = 60;

const requestSchema = z.object({
  mode: z.enum(assistantModes).default("auto"),
  task: z.enum(assistantTasks).optional(),
  courseId: z.uuid().optional(),
  previousCourseId: z.uuid().optional(),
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

function json<T>(data: T, status = 200) {
  return NextResponse.json(data, {
    status,
    headers: { "Cache-Control": "private, no-store" },
  });
}

function fail(error: string, status: number) {
  return json({ error }, status);
}

function mergeReplies(replies: AssistantReply[]): AssistantReply {
  if (replies.length === 1) return replies[0];
  return {
    answer: replies.map((reply) => reply.answer).join("\n\n"),
    accountStatus: replies.find((reply) => reply.accountStatus)?.accountStatus,
    courseId: replies.find((reply) => reply.courseId)?.courseId,
    links: [
      ...new Map(
        replies.flatMap((reply) =>
          (reply.links ?? []).map((link) => [link.href, link] as const),
        ),
      ).values(),
    ],
    prompts: [
      ...new Map(
        replies.flatMap((reply) =>
          (reply.prompts ?? []).map(
            (prompt) => [`${prompt.task}:${prompt.courseId}`, prompt] as const,
          ),
        ),
      ).values(),
    ],
    courses: [
      ...new Map(
        replies
          .flatMap((reply) => reply.courses ?? [])
          .sort(
            (a, b) => Number(Boolean(a.progress)) - Number(Boolean(b.progress)),
          )
          .map((card) => [card.id, card] as const),
      ).values(),
    ],
  };
}

async function getAssistantStudent() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user)
    return { error: fail("سجّل الدخول بحساب طالب عشان تستخدم المساعد.", 401) };

  const [profile, student] = await Promise.all([
    supabase
      .from("profiles")
      .select("role, full_name")
      .eq("id", user.id)
      .maybeSingle(),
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

  return {
    supabase,
    profileId: user.id,
    studentId: student.data.id,
    fullName: profile.data.full_name,
  };
}

export async function GET(request: Request) {
  if (!assistantsEnabled()) return fail("مساعد تمكين غير متاح حاليًا.", 503);

  const params = new URL(request.url).searchParams;
  const currentCourse = z.uuid().safeParse(params.get("courseId")).data;
  const currentLesson = z.uuid().safeParse(params.get("lessonId")).data;
  try {
    const student = await getAssistantStudent();
    if (student.error) return student.error;
    const courses = await getAssistantCourses(
      student.supabase,
      student.studentId,
      currentCourse,
      currentLesson,
    );
    return json(assistantWelcome(student.fullName, courses));
  } catch {
    return fail("تعذّر تحميل كورساتك. جرّب مرة تانية.", 503);
  }
}

async function handleAssistantPost(
  request: Request,
  onSearchStart?: () => void,
  onSourcesReady?: () => void,
) {
  if (!assistantsEnabled()) return fail("مساعد تمكين غير متاح حاليًا.", 503);
  const deadline = Date.now() + (maxDuration - 4) * 1000;

  const payload = requestSchema.safeParse(
    await request.json().catch(() => null),
  );
  if (!payload.success)
    return fail("راجع السؤال أو اختار الكورس من القائمة.", 400);

  const {
    mode,
    task,
    courseId,
    previousCourseId,
    lessonId,
    questions,
    context,
  } = payload.data;
  try {
    const student = await getAssistantStudent();
    if (student.error) return student.error;
    const { supabase, studentId, profileId, fullName } = student;

    const assistantDb = createAdminClient();
    const quota = await assistantDb.rpc("assistant_consume_request", {
      request_profile_id: profileId,
    });
    if (quota.error) throw quota.error;
    if (!quota.data)
      return fail("بعت أسئلة كتير في وقت قصير. استنى دقيقة وجرّب تاني.", 429);

    const courses = await getAssistantCourses(
      supabase,
      studentId,
      courseId,
      lessonId,
    );
    const qrLesson = courses.qrLesson;
    const findCourse = (id?: string) =>
      courses.support.find((course) => course.id === id);
    const currentCourse = findCourse(courseId);
    const previousCourse = findCourse(previousCourseId);
    if (task && courseId && !currentCourse)
      return fail("الكورس غير متاح لحسابك.", 403);
    if (
      (task === "curriculum" || mode === "curriculum") &&
      courseId &&
      !qrLesson &&
      !courses.curriculum.some(({ id }) => id === courseId)
    ) {
      return fail("الكورس غير متاح لحسابك.", 403);
    }

    const dailyQuota = await assistantDb.rpc(
      "assistant_consume_student_daily_message",
      { request_profile_id: profileId },
    );
    if (dailyQuota.error) throw dailyQuota.error;
    if (!dailyQuota.data)
      return fail(
        "استخدمت الـ٥ رسائل المتاحة لحسابك النهارده. جرّب بعد ما الحد اليومي يتجدد.",
        429,
      );

    const plan = await planAssistantQuestion({
      questions,
      courses:
        mode === "curriculum"
          ? qrLesson
            ? [qrLesson.course, ...courses.curriculum]
            : courses.curriculum
          : courses.support,
      mode,
      currentCourseId: currentCourse?.id,
      previousCourseId: previousCourse?.id,
      task,
    });
    const tasks: AssistantTask[] =
      mode === "curriculum"
        ? ["curriculum"]
        : mode === "support"
          ? plan.tasks.filter((intent) => intent !== "curriculum")
          : plan.tasks;
    if (!tasks.length) {
      return json({
        answer: "اختار قسم «أسئلة عن المنهج» عشان تسأل سؤال تعليمي.",
      });
    }
    const course = findCourse(plan.courseId);
    let studyPromise: Promise<AssistantStudyPlan | null> | undefined;
    const readStudy = () =>
      (studyPromise ??= getAssistantStudyPlan(
        supabase,
        studentId,
        courses.curriculum,
      ).catch(() => null));

    async function handleTask(intent: AssistantTask): Promise<AssistantReply> {
      const accountReply = replyWithAccountActions(
        intent,
        fullName,
        courses.curriculum,
      );
      if (accountReply) return accountReply;

      if (intent === "progress" || intent === "resume") {
        const study = await readStudy();
        return study
          ? replyWithStudyPlan(study, course, intent === "resume")
          : {
              answer: "تعذّر تحميل تقدّمك دلوقتي. جرّب مرة تانية.",
            };
      }

      if (intent === "curriculum") {
        const candidate =
          course ??
          currentCourse ??
          (courses.curriculum.length === 1 ? courses.curriculum[0] : undefined);
        const target =
          qrLesson?.course ??
          (candidate && courses.curriculum.some(({ id }) => id === candidate.id)
            ? candidate
            : undefined);
        const lesson =
          !qrLesson && lessonId && target && target.id === courseId
            ? await supabase
                .from("lessons")
                .select("title")
                .eq("id", lessonId)
                .eq("course_id", target.id)
                .maybeSingle()
            : null;
        if (lesson?.error) throw lesson.error;
        const lessonTitle = qrLesson?.title ?? lesson?.data?.title;

        const searchPlan = await planCurriculumSearch(
          questions,
          target,
          lessonTitle,
        );
        if (searchPlan.decision === "out_of_scope") {
          return {
            answer:
              "القسم ده للأسئلة التعليمية. اسألني عن مفهوم أو درس محتاج تفهمه.",
          };
        }
        if (searchPlan.decision === "unclear") {
          return {
            answer:
              "محتاج أفهم سؤالك أكتر. قولّي اسم الموضوع أو الجزء اللي عايز تفهمه.",
          };
        }

        if (!target) {
          return curriculumChoiceReply(courses.curriculum, questions.at(-1)!);
        }
        const study = qrLesson ? null : await readStudy();
        const reply = await answerCurriculum(
          assistantDb,
          studentId,
          target,
          questions.map(redactAssistantQuestion),
          lessonTitle,
          {
            fullName,
            progress: study?.find(({ id }) => id === target.id)?.progress,
          },
          {
            queries: searchPlan.queries,
            qrLessonId: qrLesson?.id,
            crossCheck: searchPlan.crossCheck,
            deadline,
            onSearchStart,
            onSourcesReady,
          },
        );
        return { ...reply, courseId: target.id };
      }

      if (
        qrLesson &&
        (intent === "playback" || intent === "support" || intent === "status")
      ) {
        return replyWithQrLessonSupport(supabase, studentId, qrLesson, intent);
      }

      const selected =
        course ??
        currentCourse ??
        (intent === "playback" && courses.curriculum.length === 1
          ? courses.curriculum[0]
          : undefined);
      if (
        !selected &&
        (intent === "status" || intent === "playback") &&
        courses.support.length
      ) {
        return replyWithCourseChoices(
          "اختار الكورس عشان أراجع حالته في حسابك.",
          intent,
          courses.support,
          questions.at(-1),
        );
      }
      return replyWithCourseSupport(
        supabase,
        studentId,
        selected?.id,
        selected && selected.id === courseId ? lessonId : undefined,
        intent === "status" || intent === "playback" ? intent : "support",
      );
    }

    const curriculumIncluded = tasks.includes("curriculum");
    const accountTasks = tasks.filter((intent) => intent !== "curriculum");
    async function answerAccount() {
      const fallbacks = Promise.all(accountTasks.map(handleTask));
      const verifiedQrPlayback =
        qrLesson &&
        accountTasks.every(
          (intent) => intent === "playback" || intent === "status",
        );
      const useModel =
        !verifiedQrPlayback &&
        (!task || task === "support" || task === "playback");
      const [replies, study] = await Promise.all([
        fallbacks,
        useModel ? readStudy() : null,
      ]);
      const fallback = mergeReplies(replies);
      if (!useModel) return fallback;

      return answerStudentQuestion({
        questions,
        tasks: accountTasks,
        fullName,
        courses: courses.curriculum,
        study,
        fallback,
        selectedCourse: course ?? currentCourse,
        previousCourse,
        context:
          course && currentCourse?.id !== course.id && context
            ? { page: context.page }
            : context,
        curriculumIncluded,
        supportOnly: mode === "support",
      });
    }

    const replies = await Promise.all([
      accountTasks.length ? answerAccount() : null,
      curriculumIncluded ? handleTask("curriculum") : null,
    ]);
    return json(mergeReplies(replies.filter((reply) => reply !== null)));
  } catch (error) {
    if (error instanceof AssistantWebSearchError) {
      console.error("[student-assistant-search]", error.reason);
      return fail(
        error.reason === "not_configured"
          ? "البحث على الإنترنت غير مفعّل حاليًا. تواصل مع إدارة المنصة."
          : "تعذّر البحث على الإنترنت مؤقتًا. جرّب مرة تانية.",
        503,
      );
    }
    const code =
      error instanceof Error
        ? error.name
        : z.object({ code: z.string() }).safeParse(error).data?.code;
    console.error("[student-assistant]", code);
    return fail("مساعد تمكين غير متاح مؤقتًا. جرّب مرة تانية بعد شوية.", 503);
  }
}

export async function POST(request: Request) {
  if (!request.headers.get("accept")?.includes("text/event-stream")) {
    return handleAssistantPost(request);
  }

  const encoder = new TextEncoder();
  let cancelled = false;
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      const send = (event: object) => {
        if (!cancelled) {
          controller.enqueue(
            encoder.encode(`data: ${JSON.stringify(event)}\n\n`),
          );
        }
      };

      send({ type: "status", status: "checking" });
      void handleAssistantPost(
        request,
        () => send({ type: "status", status: "searching" }),
        () => send({ type: "status", status: "answering" }),
      )
        .then(async (response) => {
          const data: unknown = await response.json();
          if (response.ok) {
            send({ type: "complete", reply: data });
            return;
          }

          const message = z.object({ error: z.string() }).safeParse(data)
            .data?.error;
          send({
            type: "error",
            message: message ?? "مساعد تمكين غير متاح مؤقتًا. جرّب مرة تانية.",
          });
        })
        .catch((error: unknown) => {
          const code = error instanceof Error ? error.name : "UnknownError";
          console.error("[student-assistant-stream]", code);
          send({
            type: "error",
            message: "مساعد تمكين غير متاح مؤقتًا. جرّب مرة تانية بعد شوية.",
          });
        })
        .finally(() => {
          if (!cancelled) controller.close();
        });
    },
    cancel() {
      cancelled = true;
    },
  });

  return new Response(stream, {
    headers: {
      "Cache-Control": "no-cache, no-transform",
      "Content-Type": "text/event-stream; charset=utf-8",
      "X-Accel-Buffering": "no",
    },
  });
}
