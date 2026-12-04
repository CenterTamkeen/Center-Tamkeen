import type {
  AssistantCourseCard,
  AssistantWelcome,
} from "@/lib/assistant/contracts";
import { getLessonCompletion } from "@/lib/student/progress";
import { hasPlayableVideo } from "@/lib/storefront/lessons";
import { buildCourseHref } from "@/lib/storefront/links";
import type { createClient } from "@/lib/supabase/server";

type StudentClient = Awaited<ReturnType<typeof createClient>>;

const courseFields =
  "id, title, subject, video_playback_limit, teacher:teachers(slug)";

export async function getAssistantCourses(
  supabase: StudentClient,
  studentId: string,
  currentCourseId?: string,
  currentLessonId?: string,
) {
  const [enrollments, orders, currentCourse] = await Promise.all([
    supabase
      .from("enrollments")
      .select(`course:courses!inner(${courseFields})`)
      .eq("student_id", studentId)
      .order("enrolled_at", { ascending: false }),
    supabase
      .from("order_items")
      .select(
        `order:orders!inner(student_id), course:courses!inner(${courseFields})`,
      )
      .eq("order.student_id", studentId)
      .order("id")
      .limit(50),
    currentCourseId
      ? supabase
          .from("courses")
          .select(courseFields)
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
  const curriculum = enrolled.filter((_, index) => access[index].data === true);
  const current = currentCourse?.data;
  let qrLesson: {
    id: string;
    title: string;
    hasVideo: boolean;
    course: (typeof enrolled)[number];
  } | null = null;
  if (
    current &&
    currentLessonId &&
    !curriculum.some(({ id }) => id === current.id)
  ) {
    const { data: canAccess, error: lessonAccessError } = await supabase.rpc(
      "can_access_lesson",
      { lesson_uuid: currentLessonId },
    );
    if (lessonAccessError) throw lessonAccessError;
    if (canAccess) {
      const { data: lesson, error: lessonError } = await supabase
        .from("lessons")
        .select("id, title, bunny_video_id, youtube_video_id")
        .eq("id", currentLessonId)
        .eq("course_id", current.id)
        .maybeSingle();
      if (lessonError) throw lessonError;
      if (lesson) {
        qrLesson = {
          id: lesson.id,
          title: lesson.title,
          hasVideo: hasPlayableVideo(lesson),
          course: current,
        };
      }
    }
  }

  return {
    support: [...support.values()],
    curriculum,
    qrLesson,
  };
}

export type AssistantCourses = Awaited<ReturnType<typeof getAssistantCourses>>;
export type AssistantCourse = AssistantCourses["support"][number];
export type AssistantQrLesson = NonNullable<AssistantCourses["qrLesson"]>;

export function assistantWelcome(
  fullName: string,
  courses: AssistantCourses,
): AssistantWelcome {
  const option = ({ id, title }: AssistantCourse) => ({ id, title });
  return {
    fullName,
    support: courses.support.map(option),
    curriculum: [
      ...(courses.qrLesson
        ? [
            {
              id: courses.qrLesson.course.id,
              title: `${courses.qrLesson.course.title} · ${courses.qrLesson.title}`,
            },
          ]
        : []),
      ...courses.curriculum.map(option),
    ],
  };
}

export function assistantCourseCard(
  course: AssistantCourse,
): AssistantCourseCard {
  return {
    id: course.id,
    title: course.title,
    href: buildCourseHref(course, "study"),
  };
}

async function readPages<Row>(
  read: (
    from: number,
    to: number,
  ) => PromiseLike<{ data: Row[] | null; error: unknown }>,
) {
  const pageSize = 500;
  const rows: Row[] = [];
  for (let from = 0; ; from += pageSize) {
    const { data, error } = await read(from, from + pageSize - 1);
    if (error) throw error;
    rows.push(...(data ?? []));
    if (data?.length !== pageSize) return rows;
  }
}

export async function getAssistantStudyPlan(
  supabase: StudentClient,
  studentId: string,
  courses: AssistantCourse[],
) {
  if (!courses.length) return [];

  const courseIds = courses.map(({ id }) => id);
  const [lessons, progress] = await Promise.all([
    readPages((from, to) =>
      supabase
        .from("lessons")
        .select("id, title, course_id, bunny_video_id, youtube_video_id")
        .in("course_id", courseIds)
        .order("order_index")
        .order("id")
        .range(from, to),
    ),
    readPages((from, to) =>
      supabase
        .from("lesson_progress")
        .select(
          "lesson_id, status, playback_count, last_watched_at, last_playback_started_at",
        )
        .eq("student_id", studentId)
        .in("course_id", courseIds)
        .order("lesson_id")
        .range(from, to),
    ),
  ]);

  const progressByLesson = new Map(progress.map((row) => [row.lesson_id, row]));
  const lessonsByCourse = new Map<string, typeof lessons>();
  for (const lesson of lessons) {
    const group = lessonsByCourse.get(lesson.course_id);
    if (group) group.push(lesson);
    else lessonsByCourse.set(lesson.course_id, [lesson]);
  }

  return courses.map((course) => {
    const courseLessons = lessonsByCourse.get(course.id) ?? [];
    let completed = 0;
    let lastActivity = "";
    let resumeAt = "";
    let nextLesson: AssistantCourseCard["nextLesson"];

    for (const lesson of courseLessons) {
      const row = progressByLesson.get(lesson.id);
      const activity =
        row?.last_playback_started_at &&
        row.last_playback_started_at > row.last_watched_at
          ? row.last_playback_started_at
          : (row?.last_watched_at ?? "");
      if (activity > lastActivity) lastActivity = activity;
      if (row?.status === "completed") {
        completed++;
        continue;
      }
      if (
        !hasPlayableVideo(lesson) ||
        (course.video_playback_limit !== null &&
          (row?.playback_count ?? 0) >= course.video_playback_limit)
      )
        continue;
      if (!nextLesson || activity > resumeAt) {
        nextLesson = {
          title: lesson.title,
          href: `${buildCourseHref(course)}?lesson=${lesson.id}#study`,
        };
        resumeAt = activity;
      }
    }

    return {
      ...assistantCourseCard(course),
      subject: course.subject,
      progress: getLessonCompletion(courseLessons.length, completed),
      nextLesson,
      lastActivity,
    };
  });
}

export type AssistantStudyPlan = Awaited<
  ReturnType<typeof getAssistantStudyPlan>
>;

export function summarizeStudyPlan(plan: AssistantStudyPlan) {
  const progress = getLessonCompletion(
    plan.reduce((total, course) => total + course.progress.lessonCount, 0),
    plan.reduce((total, course) => total + course.progress.completedLessons, 0),
  );
  const resumeCourse = plan.reduce<AssistantStudyPlan[number] | undefined>(
    (next, course) =>
      course.nextLesson && (!next || course.lastActivity > next.lastActivity)
        ? course
        : next,
    undefined,
  );
  return { progress, resumeCourse };
}
