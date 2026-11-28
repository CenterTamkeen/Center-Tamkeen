"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import type { ActionState } from "@/lib/auth/action-state";
import { deleteBunnyStreamVideo } from "@/lib/bunny-stream";
import { deleteCourseAndRelatedData } from "@/lib/course-cleanup";
import {
  deleteRawFileByUrl,
  getVerifiedRawAttachment,
  uploadImage,
} from "@/lib/cloudinary";
import { requireRole } from "@/lib/auth/roles";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { getCurrentTeacher } from "@/lib/teacher/data";
import { extractYouTubeVideoId } from "@/lib/youtube";
import {
  couponSchema,
  couponUpdateSchema,
  courseSchema,
  lessonFolderSchema,
  lessonFolderUpdateSchema,
  lessonSchema,
  lessonUpdateSchema,
} from "@/lib/validations/teacher";
import type { Database } from "@/types/database";

type DiscountType = Database["public"]["Enums"]["discount_type"];
type StudentGrade = Database["public"]["Enums"]["student_grade"];
type StudentSection = Database["public"]["Enums"]["student_section"];
type CouponInsert = Database["public"]["Tables"]["coupons"]["Insert"];
type CouponUpdate = Database["public"]["Tables"]["coupons"]["Update"];
type LessonQuizInsert =
  Database["public"]["Tables"]["lesson_quiz_questions"]["Insert"];
type LessonVideoSource =
  | {
      ok: true;
      provider: "bunny" | "youtube";
      bunnyVideoId: string | null;
      youtubeVideoId: string | null;
      youtubeUrl: string | null;
    }
  | {
      ok: false;
      fieldErrors: Record<string, string[]>;
    };

function failure(
  message: string,
  fieldErrors?: Record<string, string[]>,
  values?: Record<string, string>,
): ActionState {
  return {
    status: "error",
    message,
    fieldErrors,
    values,
  };
}

function success(message: string): ActionState {
  return {
    status: "success",
    message,
  };
}

function revalidateLessonPaths(courseId: string) {
  revalidatePath(`/dashboard/teacher/courses/${courseId}/lessons`);
  revalidatePath(`/courses/${courseId}`);
}

function revalidateReviewPaths(courseId?: string) {
  revalidatePath("/");
  revalidatePath("/courses");
  revalidatePath("/dashboard/teacher/reviews");

  if (courseId) {
    revalidatePath(`/courses/${courseId}`);
  }
}

function getString(formData: FormData, key: string) {
  const value = formData.get(key);
  return typeof value === "string" ? value : "";
}

function getOptionalString(formData: FormData, key: string) {
  const value = getString(formData, key).trim();
  return value.length > 0 ? value : undefined;
}

function getLessonVideoSource({
  bunnyVideoId,
  youtubeUrl,
}: {
  bunnyVideoId?: string;
  youtubeUrl?: string;
}): LessonVideoSource {
  const normalizedBunnyVideoId = bunnyVideoId?.trim() || null;
  const normalizedYoutubeUrl = youtubeUrl?.trim() || null;
  const youtubeVideoId = extractYouTubeVideoId(normalizedYoutubeUrl);

  if (normalizedBunnyVideoId && normalizedYoutubeUrl) {
    return {
      ok: false,
      fieldErrors: {
        videoFile: ["اختار رفع فيديو أو رابط YouTube فقط."],
        youtubeUrl: ["اختار مصدر واحد للحصة."],
      },
    };
  }

  if (normalizedYoutubeUrl && !youtubeVideoId) {
    return {
      ok: false,
      fieldErrors: {
        youtubeUrl: ["ادخل رابط YouTube صحيح."],
      },
    };
  }

  if (normalizedBunnyVideoId) {
    return {
      ok: true,
      provider: "bunny",
      bunnyVideoId: normalizedBunnyVideoId,
      youtubeVideoId: null,
      youtubeUrl: null,
    };
  }

  if (youtubeVideoId && normalizedYoutubeUrl) {
    return {
      ok: true,
      provider: "youtube",
      bunnyVideoId: null,
      youtubeVideoId,
      youtubeUrl: normalizedYoutubeUrl,
    };
  }

  return {
    ok: false,
    fieldErrors: {
      videoFile: ["ارفع فيديو الحصة أو ادخل رابط YouTube."],
      youtubeUrl: ["ارفع فيديو الحصة أو ادخل رابط YouTube."],
    },
  };
}

function getCheckbox(formData: FormData, key: string) {
  return formData.get(key) === "on" || formData.get(key) === "true";
}

function getOptionalUpload(formData: FormData, key: string) {
  const value = formData.get(key);
  return value instanceof File && value.size > 0 ? value : undefined;
}

function getFormValues(formData: FormData, keys: string[]) {
  return Object.fromEntries(keys.map((key) => [key, getString(formData, key)]));
}

function getInteger(formData: FormData, key: string) {
  const value = Number.parseInt(getString(formData, key), 10);
  return Number.isFinite(value) ? value : 0;
}

function getListFromCsv(formData: FormData, key: string) {
  return getString(formData, key)
    .split(",")
    .map((value) => value.trim())
    .filter(Boolean);
}

function fieldErrors(error: { flatten: () => { fieldErrors: unknown } }) {
  return error.flatten().fieldErrors as Record<string, string[]>;
}

function isMissingCouponTargetColumn(error: {
  message: string;
  code?: string;
}) {
  return (
    error.code === "PGRST204" ||
    error.message.includes("target_student_id") ||
    error.message.includes("course_id") ||
    error.message.includes("coupon_student_targets") ||
    error.message.includes("schema cache")
  );
}

function couponFailureMessage(error: { message: string; code?: string }) {
  if (error.code === "23505" || error.message.includes("duplicate key")) {
    return {
      message: "الكود ده مستخدم قبل كده.",
      fieldErrors: { code: ["اختار كود مختلف، الكود الحالي موجود بالفعل."] },
    };
  }

  if (isMissingCouponTargetColumn(error)) {
    return {
      message:
        "تحديث قاعدة البيانات الخاص بالكوبونات المخصصة لسه متطبقش. طبق آخر migration وجرب تاني.",
      fieldErrors: undefined,
    };
  }

  return {
    message: "تعذر إنشاء الكوبون. راجع البيانات وحاول مرة تانية.",
    fieldErrors: undefined,
  };
}

async function requireTeacher() {
  const { profile } = await requireRole("teacher", "/dashboard/teacher");
  const teacher = await getCurrentTeacher(profile.id);

  if (!teacher) {
    throw new Error("لا يوجد ملف مدرس مرتبط بهذا الحساب.");
  }

  return {
    profile,
    teacher,
  };
}

async function uploadThumbnail(teacherId: string, file?: File) {
  if (!file) {
    return null;
  }

  const result = await uploadImage(file, {
    folder: `tamkeen/teachers/${teacherId}/courses`,
    publicId: `course-${Date.now()}`,
  });
  return result.secureUrl;
}

async function getLessonAttachmentUpload(
  teacherId: string,
  courseId: string,
  formData: FormData,
) {
  const publicId = getOptionalString(formData, "attachmentPublicId");
  const version = getOptionalString(formData, "attachmentVersion");
  const signature = getOptionalString(formData, "attachmentSignature");
  const fields = [publicId, version, signature];

  if (fields.every((field) => !field)) {
    return null;
  }

  if (!publicId || !version || !signature) {
    throw new Error("Incomplete Cloudinary attachment upload receipt.");
  }

  const result = await getVerifiedRawAttachment({
    teacherId,
    courseId,
    publicId,
    version,
    signature,
  });

  return {
    ...result,
    fileName:
      getOptionalString(formData, "attachmentFileName")?.slice(0, 255) ??
      "مرفق الحصة",
  };
}

function getQuizQuestions(formData: FormData) {
  const questionCount = getInteger(formData, "quizQuestionCount");

  return Array.from({ length: questionCount }, (_, index) => {
    const question = getString(formData, `quizQuestion-${index}`);
    const options = [0, 1, 2, 3].map((optionIndex) =>
      getString(formData, `quizOption-${index}-${optionIndex}`),
    );
    const correctOptionIndex = getString(
      formData,
      `quizCorrectOption-${index}`,
    );
    const hasAnyValue =
      question.trim() ||
      options.some((option) => option.trim()) ||
      correctOptionIndex.trim();

    if (!hasAnyValue) {
      return null;
    }

    return {
      question,
      options,
      correctOptionIndex,
    };
  }).filter(Boolean);
}

async function replaceLessonQuiz(
  lessonId: string,
  questions: LessonQuizInsert[],
) {
  const supabase = await createClient();

  await supabase
    .from("lesson_quiz_questions")
    .delete()
    .eq("lesson_id", lessonId);

  if (questions.length === 0) {
    return;
  }

  await supabase.from("lesson_quiz_questions").insert(questions);
}

async function getNextLessonFolderOrderIndex(courseId: string) {
  const supabase = await createClient();
  const { data } = await supabase
    .from("lesson_folders")
    .select("order_index")
    .eq("course_id", courseId)
    .order("order_index", { ascending: false })
    .limit(1)
    .maybeSingle();

  return (data?.order_index ?? -1) + 1;
}

export async function createLessonFolderAction(
  _previousState: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const courseId = getString(formData, "courseId");
  const values = getFormValues(formData, ["courseId", "name"]);
  const { teacher } = await requireTeacher();

  if (!(await assertOwnsCourse(teacher.id, courseId))) {
    return failure("الكورس غير موجود أو ليس من كورساتك.", undefined, values);
  }

  const parsed = lessonFolderSchema.safeParse({
    courseId,
    name: getString(formData, "name"),
  });

  if (!parsed.success) {
    return failure("راجع اسم الفولدر.", fieldErrors(parsed.error), values);
  }

  const supabase = await createClient();
  const { error } = await supabase.from("lesson_folders").insert({
    course_id: courseId,
    name: parsed.data.name,
    order_index: await getNextLessonFolderOrderIndex(courseId),
  });

  if (error) {
    return failure(
      error.code === "23505"
        ? "اسم الفولدر مستخدم بالفعل داخل الكورس."
        : "تعذر إنشاء الفولدر.",
      error.code === "23505" ? { name: ["اكتب اسمًا مختلفًا."] } : undefined,
      values,
    );
  }

  revalidateLessonPaths(courseId);
  return success("تم إنشاء الفولدر.");
}

export async function updateLessonFolderAction(
  _previousState: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const courseId = getString(formData, "courseId");
  const values = getFormValues(formData, ["courseId", "folderId", "name"]);
  const { teacher } = await requireTeacher();

  if (!(await assertOwnsCourse(teacher.id, courseId))) {
    return failure("الكورس غير موجود أو ليس من كورساتك.", undefined, values);
  }

  const parsed = lessonFolderUpdateSchema.safeParse({
    courseId,
    folderId: getString(formData, "folderId"),
    name: getString(formData, "name"),
  });

  if (!parsed.success) {
    return failure("راجع اسم الفولدر.", fieldErrors(parsed.error), values);
  }

  const supabase = await createClient();
  const { error } = await supabase
    .from("lesson_folders")
    .update({ name: parsed.data.name })
    .eq("id", parsed.data.folderId)
    .eq("course_id", courseId);

  if (error) {
    return failure(
      error.code === "23505"
        ? "اسم الفولدر مستخدم بالفعل داخل الكورس."
        : "تعذر تعديل الفولدر.",
      error.code === "23505" ? { name: ["اكتب اسمًا مختلفًا."] } : undefined,
      values,
    );
  }

  revalidateLessonPaths(courseId);
  return success("تم تعديل اسم الفولدر.");
}

export async function deleteLessonFolderAction(formData: FormData) {
  const courseId = getString(formData, "courseId");
  const folderId = getString(formData, "folderId");
  const { teacher } = await requireTeacher();

  if (!(await assertOwnsCourse(teacher.id, courseId))) {
    return;
  }

  const supabase = await createClient();
  await supabase
    .from("lesson_folders")
    .delete()
    .eq("id", folderId)
    .eq("course_id", courseId);

  revalidateLessonPaths(courseId);
}

async function getAllowedSubjects(fallbackSubject?: string | null) {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("teachers")
    .select("subject")
    .order("subject", { ascending: true });

  if (error) {
    console.error("Failed to load course subject options.", error);
  }

  return new Set(
    [fallbackSubject, ...(data ?? []).map((teacher) => teacher.subject)]
      .map((subject) => subject?.trim())
      .filter((subject): subject is string => Boolean(subject)),
  );
}
async function assertOwnsCourse(teacherId: string, courseId: string) {
  const supabase = await createClient();
  const { data } = await supabase
    .from("courses")
    .select("id")
    .eq("teacher_id", teacherId)
    .eq("id", courseId)
    .maybeSingle();

  return Boolean(data);
}

async function assertCourseFolder(courseId: string, folderId?: string) {
  if (!folderId) {
    return true;
  }

  const supabase = await createClient();
  const { data } = await supabase
    .from("lesson_folders")
    .select("id")
    .eq("id", folderId)
    .eq("course_id", courseId)
    .maybeSingle();

  return Boolean(data);
}

async function deleteBunnyVideos(videoIds: (string | null | undefined)[]) {
  await Promise.all(
    Array.from(new Set(videoIds.filter(Boolean))).map(async (videoId) => {
      try {
        await deleteBunnyStreamVideo(videoId);
      } catch (error) {
        console.error("Failed to delete Bunny Stream video.", error);
      }
    }),
  );
}

async function deleteLessonsFromCourse(courseId: string, lessonIds: string[]) {
  const authenticatedClient = await createClient();
  const clients = [authenticatedClient];

  if (process.env.SUPABASE_SERVICE_ROLE_KEY?.trim()) {
    try {
      clients.push(createAdminClient());
    } catch (error) {
      console.error("Failed to initialize the lesson deletion client.", error);
    }
  }

  for (const client of clients) {
    const { data: lessons, error: lessonsError } = await client
      .from("lessons")
      .select("id, bunny_video_id")
      .eq("course_id", courseId)
      .in("id", lessonIds);

    if (lessonsError) {
      console.error("Failed to load lessons before deletion.", lessonsError);
      continue;
    }

    if (!lessons || lessons.length === 0) {
      continue;
    }

    const { data: deletedLessons, error: deleteError } = await client
      .from("lessons")
      .delete()
      .eq("course_id", courseId)
      .in("id", lessonIds)
      .select("id, bunny_video_id");

    if (deleteError) {
      console.error("Failed to delete lessons.", deleteError);
      continue;
    }

    if (!deletedLessons || deletedLessons.length === 0) {
      console.error("Lesson deletion affected no rows.");
      continue;
    }

    return deletedLessons;
  }

  return null;
}

async function getUnusedBunnyVideoIds(
  courseId: string,
  videoIds: (string | null | undefined)[],
  excludedLessonIds: string[],
) {
  const filteredVideoIds = Array.from(
    new Set(videoIds.filter(Boolean)),
  ) as string[];

  if (filteredVideoIds.length === 0) {
    return [];
  }

  const supabase = await createClient();
  const { data: reusedLessons } = await supabase
    .from("lessons")
    .select("bunny_video_id")
    .eq("course_id", courseId)
    .in("bunny_video_id", filteredVideoIds)
    .not("id", "in", `(${excludedLessonIds.join(",")})`);
  const reusedVideoIds = new Set(
    (reusedLessons ?? []).map((lesson) => lesson.bunny_video_id),
  );

  return filteredVideoIds.filter((videoId) => !reusedVideoIds.has(videoId));
}

async function assertTeacherStudents(teacherId: string, studentIds: string[]) {
  if (studentIds.length === 0) {
    return true;
  }

  const supabase = await createClient();
  const { data } = await supabase
    .from("enrollments")
    .select("student_id, course:courses!inner(teacher_id)")
    .in("student_id", studentIds)
    .eq("course.teacher_id", teacherId);
  const foundIds = new Set((data ?? []).map((item) => item.student_id));

  return studentIds.every((studentId) => foundIds.has(studentId));
}

export async function createCourseAction(
  _previousState: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const values = getFormValues(formData, [
    "subject",
    "title",
    "description",
    "price",
    "targetGrade",
    "targetSection",
    "videoPlaybackLimit",
  ]);
  let teacherId = "";
  let teacherSubject = "";

  try {
    const { teacher } = await requireTeacher();
    teacherId = teacher.id;
    teacherSubject = teacher.subject;
  } catch {
    return failure("لازم تكون داخل بحساب مدرس.");
  }

  const parsed = courseSchema.safeParse({
    subject: getString(formData, "subject"),
    title: getString(formData, "title"),
    description: getOptionalString(formData, "description"),
    price: getString(formData, "price"),
    targetGrade: getString(formData, "targetGrade"),
    targetSection: getString(formData, "targetSection"),
    videoPlaybackLimit: getString(formData, "videoPlaybackLimit"),
    thumbnail: getOptionalUpload(formData, "thumbnail"),
  });

  if (!parsed.success) {
    return failure("راجع بيانات الكورس.", fieldErrors(parsed.error), values);
  }

  const allowedSubjects = await getAllowedSubjects(teacherSubject);

  if (!allowedSubjects.has(parsed.data.subject)) {
    return failure(
      "اختار مادة من المواد المتاحة.",
      { subject: ["اختار مادة من القائمة."] },
      values,
    );
  }

  let thumbnailUrl: string | null = null;

  try {
    thumbnailUrl = await uploadThumbnail(teacherId, parsed.data.thumbnail);
  } catch {
    return failure(
      "تعذر رفع الصورة المصغّرة.",
      { thumbnail: ["تعذر رفع الصورة المصغّرة."] },
      values,
    );
  }

  const supabase = await createClient();
  const { error } = await supabase.from("courses").insert({
    teacher_id: teacherId,
    subject: parsed.data.subject,
    title: parsed.data.title,
    description: parsed.data.description || null,
    price: parsed.data.price,
    target_grade: (parsed.data.targetGrade || null) as StudentGrade | null,
    target_section: (parsed.data.targetSection ||
      null) as StudentSection | null,
    video_playback_limit:
      parsed.data.videoPlaybackLimit === "unlimited"
        ? null
        : Number(parsed.data.videoPlaybackLimit),
    thumbnail_url: thumbnailUrl,
    is_published: false,
  });

  if (error) {
    return failure(
      "تعذر إنشاء الكورس. تأكد من صلاحيات حساب المدرس.",
      undefined,
      values,
    );
  }

  revalidatePath("/dashboard/teacher");
  revalidatePath("/dashboard/teacher/courses");
  redirect("/dashboard/teacher/courses");
}

export async function deleteTeacherReviewAction(formData: FormData) {
  let teacherId = "";
  try {
    const { teacher } = await requireTeacher();
    teacherId = teacher.id;
  } catch {
    return;
  }

  const reviewId = getString(formData, "reviewId");
  const admin = createAdminClient();

  if (!reviewId) {
    return;
  }

  const { data: review } = await admin
    .from("reviews")
    .select("id, course_id, course:courses!inner(teacher_id)")
    .eq("id", reviewId)
    .eq("course.teacher_id", teacherId)
    .maybeSingle();

  if (!review) {
    return;
  }

  await admin.from("reviews").delete().eq("id", review.id);
  revalidateReviewPaths(review.course_id);
}

export async function updateCourseAction(
  _previousState: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const courseId = getString(formData, "courseId");
  const values = getFormValues(formData, [
    "subject",
    "title",
    "description",
    "price",
    "targetGrade",
    "targetSection",
    "videoPlaybackLimit",
  ]);
  const { teacher } = await requireTeacher();

  if (!(await assertOwnsCourse(teacher.id, courseId))) {
    return failure("الكورس غير موجود أو ليس من كورساتك.");
  }

  const parsed = courseSchema.safeParse({
    subject: getString(formData, "subject"),
    title: getString(formData, "title"),
    description: getOptionalString(formData, "description"),
    price: getString(formData, "price"),
    targetGrade: getString(formData, "targetGrade"),
    targetSection: getString(formData, "targetSection"),
    videoPlaybackLimit: getString(formData, "videoPlaybackLimit"),
    thumbnail: getOptionalUpload(formData, "thumbnail"),
  });

  if (!parsed.success) {
    return failure("راجع بيانات الكورس.", fieldErrors(parsed.error), values);
  }

  const allowedSubjects = await getAllowedSubjects(teacher.subject);

  if (!allowedSubjects.has(parsed.data.subject)) {
    return failure(
      "اختار مادة من المواد المتاحة.",
      { subject: ["اختار مادة من القائمة."] },
      values,
    );
  }

  let thumbnailUrl: string | null = null;

  try {
    thumbnailUrl = await uploadThumbnail(teacher.id, parsed.data.thumbnail);
  } catch {
    return failure(
      "تعذر رفع الصورة المصغّرة.",
      { thumbnail: ["تعذر رفع الصورة المصغّرة."] },
      values,
    );
  }

  const supabase = await createClient();
  const { error } = await supabase
    .from("courses")
    .update({
      title: parsed.data.title,
      subject: parsed.data.subject,
      description: parsed.data.description || null,
      price: parsed.data.price,
      target_grade: (parsed.data.targetGrade || null) as StudentGrade | null,
      target_section: (parsed.data.targetSection ||
        null) as StudentSection | null,
      video_playback_limit:
        parsed.data.videoPlaybackLimit === "unlimited"
          ? null
          : Number(parsed.data.videoPlaybackLimit),
      ...(thumbnailUrl ? { thumbnail_url: thumbnailUrl } : {}),
    })
    .eq("id", courseId)
    .eq("teacher_id", teacher.id);

  if (error) {
    return failure("تعذر حفظ تعديلات الكورس.", undefined, values);
  }

  revalidatePath("/dashboard/teacher");
  revalidatePath("/dashboard/teacher/courses");
  revalidatePath(`/dashboard/teacher/courses/${courseId}/edit`);
  return success("تم حفظ تعديلات الكورس.");
}
export async function toggleCoursePublishAction(formData: FormData) {
  const courseId = getString(formData, "courseId");
  const nextPublished = getCheckbox(formData, "nextPublished");
  const { teacher } = await requireTeacher();
  const supabase = await createClient();

  await supabase
    .from("courses")
    .update({ is_published: nextPublished })
    .eq("id", courseId)
    .eq("teacher_id", teacher.id);

  revalidatePath("/dashboard/teacher");
  revalidatePath("/dashboard/teacher/courses");
}

export async function deleteCourseAction(formData: FormData) {
  const courseId = getString(formData, "courseId");
  const { teacher } = await requireTeacher();
  const admin = createAdminClient();

  const result = await deleteCourseAndRelatedData({
    admin,
    courseId,
    teacherId: teacher.id,
  });

  if (!result.ok) {
    console.error("Failed to delete teacher course.", result.message);
    return;
  }

  revalidatePath("/", "layout");
  revalidatePath("/");
  revalidatePath("/courses");
  revalidatePath("/dashboard/teacher");
  revalidatePath("/dashboard/teacher/courses");
  revalidatePath("/dashboard/teacher/coupons");
  revalidatePath("/dashboard/teacher/notifications");
  revalidatePath("/dashboard/teacher/students");
}

export async function createLessonAction(
  _previousState: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const courseId = getString(formData, "courseId");
  const values = getFormValues(formData, [
    "courseId",
    "title",
    "folderId",
    "durationMinutes",
    "attachmentTitle",
    "youtubeUrl",
  ]);
  const { teacher } = await requireTeacher();

  if (!(await assertOwnsCourse(teacher.id, courseId))) {
    return failure("الكورس غير موجود أو ليس من كورساتك.");
  }

  let attachmentUpload: Awaited<ReturnType<typeof getLessonAttachmentUpload>>;

  try {
    attachmentUpload = await getLessonAttachmentUpload(
      teacher.id,
      courseId,
      formData,
    );
  } catch (error) {
    console.error("Failed to verify direct lesson attachment upload.", error);
    return failure("تعذر التحقق من المرفق المرفوع. حاول رفعه مرة أخرى.");
  }

  const parsed = lessonSchema.safeParse({
    courseId,
    title: getString(formData, "title"),
    folderId: getOptionalString(formData, "folderId") ?? "",
    bunnyVideoId: getOptionalString(formData, "bunnyVideoId"),
    youtubeUrl: getOptionalString(formData, "youtubeUrl"),
    videoFile: getOptionalUpload(formData, "videoFile"),
    attachmentFile: getOptionalUpload(formData, "attachmentFile"),
    attachmentTitle: getOptionalString(formData, "attachmentTitle"),
    quizQuestions: getQuizQuestions(formData),
    durationMinutes: getOptionalString(formData, "durationMinutes") ?? 0,
    isFreePreview: getCheckbox(formData, "isFreePreview"),
  });

  if (!parsed.success) {
    if (attachmentUpload) {
      await deleteRawFileByUrl(attachmentUpload.secureUrl).catch((error) =>
        console.error("Failed to clean up invalid lesson attachment.", error),
      );
    }

    return failure("راجع بيانات الحصة.", fieldErrors(parsed.error), values);
  }

  if (
    !(await assertCourseFolder(courseId, parsed.data.folderId || undefined))
  ) {
    if (attachmentUpload) {
      await deleteRawFileByUrl(attachmentUpload.secureUrl).catch((error) =>
        console.error("Failed to clean up invalid lesson attachment.", error),
      );
    }

    return failure("الفولدر غير تابع للكورس الحالي.", {
      folderId: ["اختار فولدر من نفس الكورس."],
    });
  }

  const videoSource = getLessonVideoSource({
    bunnyVideoId: parsed.data.bunnyVideoId,
    youtubeUrl: parsed.data.youtubeUrl,
  });

  if (!videoSource.ok) {
    if (attachmentUpload) {
      await deleteRawFileByUrl(attachmentUpload.secureUrl).catch((error) =>
        console.error("Failed to clean up invalid lesson attachment.", error),
      );
    }

    return failure("راجع مصدر فيديو الحصة.", videoSource.fieldErrors, values);
  }

  const supabase = await createClient();

  const { data: lesson, error } = await supabase
    .from("lessons")
    .insert({
      course_id: courseId,
      folder_id: parsed.data.folderId || null,
      title: parsed.data.title,
      order_index: await getNextLessonOrderIndex(courseId),
      bunny_video_id: videoSource.bunnyVideoId,
      youtube_video_id: videoSource.youtubeVideoId,
      youtube_url: videoSource.youtubeUrl,
      thumbnail_url: null,
      video_provider: videoSource.provider,
      duration: parsed.data.durationMinutes
        ? Math.round(parsed.data.durationMinutes * 60)
        : null,
      is_free_preview: parsed.data.isFreePreview ?? false,
    })
    .select("id")
    .single();

  if (error) {
    if (error.code === "23505") {
      if (attachmentUpload) {
        await deleteRawFileByUrl(attachmentUpload.secureUrl).catch(
          (cleanupError) =>
            console.error(
              "Failed to clean up unattached lesson file.",
              cleanupError,
            ),
        );
      }

      return failure(
        "الفيديو ده مضاف بالفعل داخل الكورس.",
        {
          videoFile: ["اختار فيديو مختلف أو احذف الحصة القديمة أولًا."],
          youtubeUrl: ["اختار رابط مختلف أو احذف الحصة القديمة أولًا."],
        },
        values,
      );
    }

    if (attachmentUpload) {
      await deleteRawFileByUrl(attachmentUpload.secureUrl).catch(
        (cleanupError) =>
          console.error(
            "Failed to clean up unattached lesson file.",
            cleanupError,
          ),
      );
    }

    return failure("تعذر إضافة الحصة.", undefined, values);
  }

  if (lesson && attachmentUpload) {
    const { error: attachmentError } = await supabase
      .from("lesson_attachments")
      .insert({
        lesson_id: lesson.id,
        title: parsed.data.attachmentTitle || attachmentUpload.fileName,
        file_url: attachmentUpload.secureUrl,
        file_type: attachmentUpload.fileType,
        file_size: attachmentUpload.fileSize,
      });

    if (attachmentError) {
      await supabase.from("lessons").delete().eq("id", lesson.id);
      await deleteRawFileByUrl(attachmentUpload.secureUrl).catch(
        (cleanupError) =>
          console.error(
            "Failed to clean up unattached lesson file.",
            cleanupError,
          ),
      );
      return failure(
        "تم رفع الملف لكن تعذر ربطه بالحصة. حاول مرة أخرى.",
        undefined,
        values,
      );
    }
  }

  if (lesson) {
    await replaceLessonQuiz(
      lesson.id,
      (parsed.data.quizQuestions ?? []).map((question, index) => ({
        lesson_id: lesson.id,
        question: question.question,
        options: question.options,
        correct_option_index: question.correctOptionIndex,
        order_index: index,
      })),
    );
  }

  revalidateLessonPaths(courseId);
  return success("تمت إضافة الحصة.");
}
export async function updateLessonAction(
  _previousState: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const courseId = getString(formData, "courseId");
  const values = getFormValues(formData, [
    "lessonId",
    "courseId",
    "title",
    "folderId",
    "durationMinutes",
    "attachmentTitle",
    "youtubeUrl",
  ]);
  const { teacher } = await requireTeacher();

  if (!(await assertOwnsCourse(teacher.id, courseId))) {
    return failure("الكورس غير موجود أو ليس من كورساتك.");
  }

  let attachmentUpload: Awaited<ReturnType<typeof getLessonAttachmentUpload>>;

  try {
    attachmentUpload = await getLessonAttachmentUpload(
      teacher.id,
      courseId,
      formData,
    );
  } catch (error) {
    console.error("Failed to verify direct lesson attachment upload.", error);
    return failure("تعذر التحقق من المرفق المرفوع. حاول رفعه مرة أخرى.");
  }

  const parsed = lessonUpdateSchema.safeParse({
    lessonId: getString(formData, "lessonId"),
    courseId,
    title: getString(formData, "title"),
    folderId: getOptionalString(formData, "folderId") ?? "",
    bunnyVideoId: getOptionalString(formData, "bunnyVideoId"),
    youtubeUrl: getOptionalString(formData, "youtubeUrl"),
    videoFile: getOptionalUpload(formData, "videoFile"),
    attachmentFile: getOptionalUpload(formData, "attachmentFile"),
    attachmentTitle: getOptionalString(formData, "attachmentTitle"),
    quizQuestions: getQuizQuestions(formData),
    durationMinutes: getOptionalString(formData, "durationMinutes") ?? 0,
    isFreePreview: getCheckbox(formData, "isFreePreview"),
  });

  if (!parsed.success) {
    if (attachmentUpload) {
      await deleteRawFileByUrl(attachmentUpload.secureUrl).catch((error) =>
        console.error("Failed to clean up invalid lesson attachment.", error),
      );
    }

    return failure("راجع بيانات الحصة.", fieldErrors(parsed.error), values);
  }

  if (
    !(await assertCourseFolder(courseId, parsed.data.folderId || undefined))
  ) {
    if (attachmentUpload) {
      await deleteRawFileByUrl(attachmentUpload.secureUrl).catch((error) =>
        console.error("Failed to clean up invalid lesson attachment.", error),
      );
    }

    return failure("الفولدر غير تابع للكورس الحالي.", {
      folderId: ["اختار فولدر من نفس الكورس."],
    });
  }

  const videoSource = getLessonVideoSource({
    bunnyVideoId: parsed.data.bunnyVideoId,
    youtubeUrl: parsed.data.youtubeUrl,
  });

  if (!videoSource.ok) {
    if (attachmentUpload) {
      await deleteRawFileByUrl(attachmentUpload.secureUrl).catch((error) =>
        console.error("Failed to clean up invalid lesson attachment.", error),
      );
    }

    return failure("راجع مصدر فيديو الحصة.", videoSource.fieldErrors, values);
  }

  const supabase = await createClient();
  const { data: previousLesson } = await supabase
    .from("lessons")
    .select("id, bunny_video_id")
    .eq("id", parsed.data.lessonId)
    .eq("course_id", courseId)
    .maybeSingle();
  const { error } = await supabase
    .from("lessons")
    .update({
      title: parsed.data.title,
      folder_id: parsed.data.folderId || null,
      bunny_video_id: videoSource.bunnyVideoId,
      youtube_video_id: videoSource.youtubeVideoId,
      youtube_url: videoSource.youtubeUrl,
      thumbnail_url: null,
      video_provider: videoSource.provider,
      duration: parsed.data.durationMinutes
        ? Math.round(parsed.data.durationMinutes * 60)
        : null,
      is_free_preview: parsed.data.isFreePreview ?? false,
    })
    .eq("id", parsed.data.lessonId)
    .eq("course_id", courseId);

  if (error) {
    if (attachmentUpload) {
      await deleteRawFileByUrl(attachmentUpload.secureUrl).catch(
        (cleanupError) =>
          console.error(
            "Failed to clean up unattached lesson file.",
            cleanupError,
          ),
      );
    }

    if (error.code === "23505") {
      return failure(
        "الفيديو ده مضاف بالفعل داخل الكورس.",
        {
          videoFile: ["اختار فيديو مختلف أو احذف الحصة القديمة أولًا."],
          youtubeUrl: ["اختار رابط مختلف أو احذف الحصة القديمة أولًا."],
        },
        values,
      );
    }

    return failure("تعذر حفظ الحصة.", undefined, values);
  }

  if (
    previousLesson?.bunny_video_id &&
    previousLesson.bunny_video_id !== videoSource.bunnyVideoId
  ) {
    const unusedVideoIds = await getUnusedBunnyVideoIds(
      courseId,
      [previousLesson.bunny_video_id],
      [parsed.data.lessonId],
    );
    await deleteBunnyVideos(unusedVideoIds);
  }

  if (attachmentUpload) {
    const { error: attachmentError } = await supabase
      .from("lesson_attachments")
      .insert({
        lesson_id: parsed.data.lessonId,
        title: parsed.data.attachmentTitle || attachmentUpload.fileName,
        file_url: attachmentUpload.secureUrl,
        file_type: attachmentUpload.fileType,
        file_size: attachmentUpload.fileSize,
      });

    if (attachmentError) {
      await deleteRawFileByUrl(attachmentUpload.secureUrl).catch(
        (cleanupError) =>
          console.error(
            "Failed to clean up unattached lesson file.",
            cleanupError,
          ),
      );
      return failure(
        "تم حفظ بيانات الحصة، لكن تعذر إضافة المرفق. حاول مرة أخرى.",
        undefined,
        values,
      );
    }
  }

  await replaceLessonQuiz(
    parsed.data.lessonId,
    (parsed.data.quizQuestions ?? []).map((question, index) => ({
      lesson_id: parsed.data.lessonId,
      question: question.question,
      options: question.options,
      correct_option_index: question.correctOptionIndex,
      order_index: index,
    })),
  );

  revalidateLessonPaths(courseId);
  return success("تم حفظ الحصة.");
}

export async function deleteLessonAttachmentAction(
  _previousState: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const courseId = getString(formData, "courseId");
  const attachmentId = getString(formData, "attachmentId");
  const { teacher } = await requireTeacher();

  if (!(await assertOwnsCourse(teacher.id, courseId))) {
    return failure("الكورس غير موجود أو ليس من كورساتك.");
  }

  const supabase = await createClient();
  const { data: attachment, error: loadError } = await supabase
    .from("lesson_attachments")
    .select("id, file_url, lesson:lessons!inner(course_id)")
    .eq("id", attachmentId)
    .eq("lesson.course_id", courseId)
    .maybeSingle();

  if (loadError || !attachment) {
    console.error(
      "Failed to load lesson attachment before deletion.",
      loadError,
    );
    return failure("المرفق غير موجود أو لا يتبع هذا الكورس.");
  }

  const { data: deleted, error: deleteError } = await supabase
    .from("lesson_attachments")
    .delete()
    .eq("id", attachmentId)
    .select("id");

  if (deleteError || !deleted?.length) {
    console.error("Failed to delete lesson attachment record.", deleteError);
    return failure("تعذر حذف المرفق. حاول مرة أخرى.");
  }

  try {
    await deleteRawFileByUrl(attachment.file_url);
  } catch (error) {
    console.error("Failed to delete lesson attachment from Cloudinary.", error);
  }

  revalidateLessonPaths(courseId);
  return success("تم حذف المرفق.");
}
export async function deleteLessonAction(formData: FormData) {
  const courseId = getString(formData, "courseId");
  const lessonId = getString(formData, "lessonId");
  const { teacher } = await requireTeacher();

  if (!(await assertOwnsCourse(teacher.id, courseId))) {
    return;
  }

  const deletedLessons = await deleteLessonsFromCourse(courseId, [lessonId]);

  if (!deletedLessons) {
    return;
  }

  revalidateLessonPaths(courseId);

  const unusedVideoIds = await getUnusedBunnyVideoIds(
    courseId,
    deletedLessons.map((lesson) => lesson.bunny_video_id),
    [lessonId],
  );

  await deleteBunnyVideos(unusedVideoIds);
}

async function getNextLessonOrderIndex(courseId: string) {
  const rows = await getCourseLessonOrder(courseId);

  return rows.reduce((next, row) => Math.max(next, row.order_index + 1), 0);
}

async function getCourseLessonOrder(courseId: string) {
  const supabase = await createClient();
  const { data } = await supabase
    .from("lessons")
    .select("id, order_index")
    .eq("course_id", courseId)
    .order("order_index", { ascending: true })
    .order("created_at", { ascending: true });

  return data ?? [];
}

// lessons has a unique (course_id, order_index) constraint, so every row is parked
// on a free slot above the current maximum before the final positions are written.
async function applyLessonOrder(courseId: string, lessonIds: string[]) {
  const rows = await getCourseLessonOrder(courseId);
  const currentIndexes = new Map(rows.map((row) => [row.id, row.order_index]));
  const finalOrder = lessonIds.filter((lessonId) =>
    currentIndexes.has(lessonId),
  );

  for (const row of rows) {
    if (!finalOrder.includes(row.id)) {
      finalOrder.push(row.id);
    }
  }

  const isAlreadyApplied = finalOrder.every(
    (lessonId, index) => currentIndexes.get(lessonId) === index,
  );

  if (finalOrder.length === 0 || isAlreadyApplied) {
    return;
  }

  const supabase = await createClient();
  const parkingOffset =
    rows.reduce((max, row) => Math.max(max, row.order_index), 0) + 1;

  for (const targetIndexes of [
    finalOrder.map((_, index) => parkingOffset + index),
    finalOrder.map((_, index) => index),
  ]) {
    await Promise.all(
      finalOrder.map((lessonId, index) =>
        supabase
          .from("lessons")
          .update({ order_index: targetIndexes[index] })
          .eq("id", lessonId)
          .eq("course_id", courseId),
      ),
    );
  }
}

export async function reorderLessonsAction(formData: FormData) {
  const courseId = getString(formData, "courseId");
  const lessonIds = getListFromCsv(formData, "lessonIds");
  const { teacher } = await requireTeacher();

  if (
    !(await assertOwnsCourse(teacher.id, courseId)) ||
    lessonIds.length === 0
  ) {
    return;
  }

  await applyLessonOrder(courseId, lessonIds);
  revalidateLessonPaths(courseId);
}

export async function duplicateLessonAction(formData: FormData) {
  const courseId = getString(formData, "courseId");
  const lessonId = getString(formData, "lessonId");
  const { teacher } = await requireTeacher();

  if (!(await assertOwnsCourse(teacher.id, courseId))) {
    return;
  }

  const supabase = await createClient();
  const { data: lesson } = await supabase
    .from("lessons")
    .select(
      "title, folder_id, vdocipher_video_id, bunny_video_id, youtube_video_id, youtube_url, thumbnail_url, video_provider, duration, is_free_preview",
    )
    .eq("id", lessonId)
    .eq("course_id", courseId)
    .maybeSingle();

  if (!lesson) {
    return;
  }

  if (lesson.bunny_video_id || lesson.youtube_video_id) {
    return;
  }

  await supabase.from("lessons").insert({
    course_id: courseId,
    folder_id: lesson.folder_id,
    title: `${lesson.title} - نسخة`,
    order_index: await getNextLessonOrderIndex(courseId),
    vdocipher_video_id: lesson.vdocipher_video_id,
    bunny_video_id: lesson.bunny_video_id,
    youtube_video_id: lesson.youtube_video_id,
    youtube_url: lesson.youtube_url,
    thumbnail_url: null,
    video_provider: lesson.video_provider,
    duration: lesson.duration,
    is_free_preview: lesson.is_free_preview,
  });

  revalidateLessonPaths(courseId);
}

export async function bulkDeleteLessonsAction(formData: FormData) {
  const courseId = getString(formData, "courseId");
  const lessonIds = getListFromCsv(formData, "lessonIds");
  const { teacher } = await requireTeacher();

  if (
    !(await assertOwnsCourse(teacher.id, courseId)) ||
    lessonIds.length === 0
  ) {
    return;
  }

  const deletedLessons = await deleteLessonsFromCourse(courseId, lessonIds);

  if (!deletedLessons) {
    return;
  }

  revalidateLessonPaths(courseId);

  const unusedVideoIds = await getUnusedBunnyVideoIds(
    courseId,
    deletedLessons.map((lesson) => lesson.bunny_video_id),
    lessonIds,
  );

  await deleteBunnyVideos(unusedVideoIds);
}

export async function moveLessonToCourseAction(formData: FormData) {
  const courseId = getString(formData, "courseId");
  const lessonId = getString(formData, "lessonId");
  const targetCourseId = getString(formData, "targetCourseId");
  const { teacher } = await requireTeacher();

  if (
    !(await assertOwnsCourse(teacher.id, courseId)) ||
    !(await assertOwnsCourse(teacher.id, targetCourseId))
  ) {
    return;
  }

  const supabase = await createClient();

  await supabase
    .from("lessons")
    .update({
      course_id: targetCourseId,
      folder_id: null,
      order_index: await getNextLessonOrderIndex(targetCourseId),
    })
    .eq("id", lessonId)
    .eq("course_id", courseId);

  revalidateLessonPaths(courseId);
  revalidateLessonPaths(targetCourseId);
}

export async function createCouponAction(
  _previousState: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const values = getFormValues(formData, [
    "code",
    "discountType",
    "discountValue",
    "courseId",
    "usageLimit",
    "targetStudentIds",
    "expiresAt",
  ]);
  const { teacher } = await requireTeacher();
  const restrictToStudent = getCheckbox(formData, "restrictToStudent");
  const targetStudentIds = restrictToStudent
    ? getListFromCsv(formData, "targetStudentIds")
    : [];
  const parsed = couponSchema.safeParse({
    code: getString(formData, "code").toUpperCase(),
    discountType: getString(formData, "discountType"),
    discountValue: getString(formData, "discountValue"),
    courseId: getString(formData, "courseId"),
    usageLimit: getOptionalString(formData, "usageLimit"),
    targetStudentIds,
    expiresAt: getOptionalString(formData, "expiresAt"),
    isActive: getCheckbox(formData, "isActive"),
  });

  if (!parsed.success) {
    return failure("راجع بيانات الكوبون.", fieldErrors(parsed.error), values);
  }

  if (!(await assertOwnsCourse(teacher.id, parsed.data.courseId))) {
    return failure(
      "الكورس غير موجود أو ليس من كورساتك.",
      { courseId: ["اختار كورس من كورساتك."] },
      values,
    );
  }

  if (restrictToStudent && targetStudentIds.length === 0) {
    return failure(
      "اختار الطلاب المخصص لهم الكوبون.",
      { targetStudentIds: ["اختار طالب واحد على الأقل."] },
      values,
    );
  }

  if (
    targetStudentIds.length > 0 &&
    !(await assertTeacherStudents(teacher.id, targetStudentIds))
  ) {
    return failure(
      "فيه طالب مختار غير موجود ضمن طلاب كورساتك.",
      { targetStudentIds: ["اختار طلاب من طلاب كورساتك فقط."] },
      values,
    );
  }

  const supabase = await createClient();
  const couponInsert: CouponInsert = {
    teacher_id: teacher.id,
    course_id: parsed.data.courseId,
    code: parsed.data.code,
    discount_type: parsed.data.discountType as DiscountType,
    discount_value: parsed.data.discountValue,
    usage_limit: parsed.data.usageLimit ?? null,
    target_student_id: null,
    expires_at: parsed.data.expiresAt || null,
    is_active: parsed.data.isActive ?? false,
  };
  let { data: createdCoupon, error } = await supabase
    .from("coupons")
    .insert(couponInsert)
    .select("id")
    .single();

  if (
    error &&
    isMissingCouponTargetColumn(error) &&
    targetStudentIds.length === 0
  ) {
    const legacyCouponInsert: Omit<CouponInsert, "target_student_id"> = {
      teacher_id: couponInsert.teacher_id,
      course_id: couponInsert.course_id,
      code: couponInsert.code,
      discount_type: couponInsert.discount_type,
      discount_value: couponInsert.discount_value,
      usage_limit: couponInsert.usage_limit,
      expires_at: couponInsert.expires_at,
      is_active: couponInsert.is_active,
    };
    const legacyResult = await supabase
      .from("coupons")
      .insert(legacyCouponInsert)
      .select("id")
      .single();
    createdCoupon = legacyResult.data;
    error = legacyResult.error;
  }

  if (error) {
    const couponFailure = couponFailureMessage(error);
    return failure(couponFailure.message, couponFailure.fieldErrors, values);
  }

  if (createdCoupon && targetStudentIds.length > 0) {
    const { error: targetsError } = await supabase
      .from("coupon_student_targets")
      .insert(
        targetStudentIds.map((studentId) => ({
          coupon_id: createdCoupon.id,
          student_id: studentId,
        })),
      );

    if (targetsError) {
      return failure(
        "تم إنشاء الكوبون، لكن تعذر حفظ الطلاب المخصصين. تأكد من تطبيق آخر migration.",
        undefined,
        values,
      );
    }
  }

  revalidatePath("/dashboard/teacher/coupons");
  return success("تم إنشاء الكوبون.");
}

export async function updateCouponAction(
  _previousState: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const values = getFormValues(formData, [
    "couponId",
    "code",
    "discountType",
    "discountValue",
    "courseId",
    "usageLimit",
    "targetStudentIds",
    "expiresAt",
  ]);
  const { teacher } = await requireTeacher();
  const restrictToStudent = getCheckbox(formData, "restrictToStudent");
  const targetStudentIds = restrictToStudent
    ? getListFromCsv(formData, "targetStudentIds")
    : [];
  const parsed = couponUpdateSchema.safeParse({
    couponId: getString(formData, "couponId"),
    code: getString(formData, "code").toUpperCase(),
    discountType: getString(formData, "discountType"),
    discountValue: getString(formData, "discountValue"),
    courseId: getString(formData, "courseId"),
    usageLimit: getOptionalString(formData, "usageLimit"),
    targetStudentIds,
    expiresAt: getOptionalString(formData, "expiresAt"),
    isActive: getCheckbox(formData, "isActive"),
  });

  if (!parsed.success) {
    return failure("راجع بيانات الكوبون.", fieldErrors(parsed.error), values);
  }

  if (!(await assertOwnsCourse(teacher.id, parsed.data.courseId))) {
    return failure(
      "الكورس غير موجود أو ليس من كورساتك.",
      { courseId: ["اختار كورس من كورساتك."] },
      values,
    );
  }

  if (restrictToStudent && targetStudentIds.length === 0) {
    return failure(
      "اختار الطلاب المخصص لهم الكوبون.",
      { targetStudentIds: ["اختار طالب واحد على الأقل."] },
      values,
    );
  }

  if (
    targetStudentIds.length > 0 &&
    !(await assertTeacherStudents(teacher.id, targetStudentIds))
  ) {
    return failure(
      "فيه طالب مختار غير موجود ضمن طلاب كورساتك.",
      { targetStudentIds: ["اختار طلاب من طلاب كورساتك فقط."] },
      values,
    );
  }

  const supabase = await createClient();
  const couponUpdate: CouponUpdate = {
    course_id: parsed.data.courseId,
    code: parsed.data.code,
    discount_type: parsed.data.discountType as DiscountType,
    discount_value: parsed.data.discountValue,
    usage_limit: parsed.data.usageLimit ?? null,
    target_student_id: null,
    expires_at: parsed.data.expiresAt || null,
    is_active: parsed.data.isActive ?? false,
  };
  let { error } = await supabase
    .from("coupons")
    .update(couponUpdate)
    .eq("id", parsed.data.couponId)
    .eq("teacher_id", teacher.id);

  if (
    error &&
    isMissingCouponTargetColumn(error) &&
    targetStudentIds.length === 0
  ) {
    const legacyCouponUpdate: Omit<CouponUpdate, "target_student_id"> = {
      code: couponUpdate.code,
      course_id: couponUpdate.course_id,
      discount_type: couponUpdate.discount_type,
      discount_value: couponUpdate.discount_value,
      usage_limit: couponUpdate.usage_limit,
      expires_at: couponUpdate.expires_at,
      is_active: couponUpdate.is_active,
    };
    const legacyResult = await supabase
      .from("coupons")
      .update(legacyCouponUpdate)
      .eq("id", parsed.data.couponId)
      .eq("teacher_id", teacher.id);
    error = legacyResult.error;
  }

  if (error) {
    const couponFailure = couponFailureMessage(error);
    return failure(
      couponFailure.message.replace("إنشاء", "حفظ"),
      couponFailure.fieldErrors,
      values,
    );
  }

  await supabase
    .from("coupon_student_targets")
    .delete()
    .eq("coupon_id", parsed.data.couponId);

  if (targetStudentIds.length > 0) {
    const { error: targetsError } = await supabase
      .from("coupon_student_targets")
      .insert(
        targetStudentIds.map((studentId) => ({
          coupon_id: parsed.data.couponId,
          student_id: studentId,
        })),
      );

    if (targetsError) {
      return failure(
        "تم حفظ الكوبون، لكن تعذر حفظ الطلاب المخصصين. تأكد من تطبيق آخر migration.",
        undefined,
        values,
      );
    }
  }

  revalidatePath("/dashboard/teacher/coupons");
  return success("تم حفظ الكوبون.");
}

export async function deleteCouponAction(formData: FormData) {
  const couponId = getString(formData, "couponId");
  const { teacher } = await requireTeacher();
  const supabase = await createClient();

  await supabase
    .from("coupons")
    .delete()
    .eq("id", couponId)
    .eq("teacher_id", teacher.id);

  revalidatePath("/dashboard/teacher/coupons");
}
