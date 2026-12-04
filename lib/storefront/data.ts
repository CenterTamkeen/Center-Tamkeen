import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import type { Database } from "@/types/database";

type CourseRow = Database["public"]["Tables"]["courses"]["Row"];
type TeacherRow = Database["public"]["Tables"]["teachers"]["Row"];
type ReviewRow = Database["public"]["Tables"]["reviews"]["Row"];
type LessonRow = Database["public"]["Tables"]["lessons"]["Row"];
type LessonProgressRow = Database["public"]["Tables"]["lesson_progress"]["Row"];
type StudentGrade = Database["public"]["Enums"]["student_grade"];
type StudentSection = Database["public"]["Enums"]["student_section"];

// Keep the course filter useful even before every subject has a published
// course. Database subjects are merged below so existing/custom subjects are
// still preserved.
export const GENERAL_SECONDARY_SUBJECTS = [
  "الفيزياء",
  "الكيمياء",
  "الرياضيات",
  "الأحياء",
  "العربي",
  "الإنجليزي",
  "اللغة الثانية",
  "التاريخ",
  "الجغرافيا",
  "الفلسفة والمنطق",
  "علم النفس والاجتماع",
  "الاقتصاد والإحصاء",
  "العلوم المتكاملة",
  "البرمجة والذكاء الاصطناعي",
  "التربية الدينية",
  "التربية الوطنية",
  "الجيولوجيا",
] as const;

export type TeacherSummary = Pick<
  TeacherRow,
  | "id"
  | "profile_id"
  | "slug"
  | "bio"
  | "subject"
  | "avatar_url"
  | "cover_url"
  | "is_active"
> & {
  profile: {
    full_name: string;
    avatar_url: string | null;
  } | null;
  stats?: {
    publishedCourses: number;
    studentCount: number;
  };
};

export type TeacherPublicStats = {
  publishedCourses: number;
  studentCount: number;
  ratingAverage: number | null;
  reviewCount: number;
};

export type CourseSummary = Pick<
  CourseRow,
  | "id"
  | "teacher_id"
  | "subject"
  | "title"
  | "description"
  | "price"
  | "target_grade"
  | "target_section"
  | "thumbnail_url"
  | "is_published"
  | "created_at"
> & {
  teacher: {
    slug: string;
    subject: string;
    is_active: boolean;
    avatar_url: string | null;
    profile: {
      full_name: string;
    } | null;
  } | null;
  enrollments?: { id: string }[];
};

export type CourseLessonDetails = Pick<
  LessonRow,
  | "id"
  | "folder_id"
  | "title"
  | "order_index"
  | "duration"
  | "is_free_preview"
  | "bunny_video_id"
  | "youtube_video_id"
  | "youtube_url"
  | "thumbnail_url"
  | "video_provider"
> & {
  lesson_attachments: Database["public"]["Tables"]["lesson_attachments"]["Row"][];
  lesson_quiz_questions: Database["public"]["Tables"]["lesson_quiz_questions"]["Row"][];
};

export type CourseLessonFolder = Pick<
  Database["public"]["Tables"]["lesson_folders"]["Row"],
  "id" | "name" | "order_index"
>;

export type CourseDetails = CourseSummary & {
  lessonCount: number;
  lessons: CourseLessonDetails[];
  folders: CourseLessonFolder[];
  reviews: (Pick<
    ReviewRow,
    "id" | "student_id" | "rating" | "comment" | "created_at"
  > & {
    student: {
      photo_url: string | null;
      profile: {
        full_name: string;
        avatar_url: string | null;
      } | null;
    } | null;
  })[];
};

export type ReviewSummary = Pick<
  ReviewRow,
  "id" | "rating" | "comment" | "created_at"
> & {
  course: {
    title: string;
  } | null;
  student: {
    photo_url: string | null;
    profile: {
      full_name: string;
      avatar_url: string | null;
    } | null;
  } | null;
};

type CourseFilters = {
  query?: string;
  teacher?: string;
  subject?: string;
  grade?: StudentGrade;
  section?: StudentSection;
  priceType?: "free" | "paid";
  minPrice?: number;
  maxPrice?: number;
  sort?: "price_asc" | "price_desc" | "newest" | "popular";
};

type TeacherFilters = {
  query?: string;
  subject?: string;
  sort?: "newest" | "name";
};

type CoursePageOptions = CourseFilters & {
  page?: number;
  pageSize?: number;
};

type TeacherPageOptions = TeacherFilters & {
  page?: number;
  pageSize?: number;
};

const TEACHER_PRIORITY_NAMES = ["سيد مخلوف", "محمد كريم"];

export type StorefrontStats = {
  totalTeachers: number;
  totalCourses: number;
};

function logStorefrontError(label: string, error: unknown) {
  if (process.env.NODE_ENV !== "production") {
    console.error(`[storefront:${label}]`, error);
  }
}

function isRangeNotSatisfiable(error: { message?: string; code?: string }) {
  return (
    error.code === "PGRST103" ||
    error.message?.toLowerCase().includes("requested range not satisfiable")
  );
}

function getAdminClient() {
  try {
    return createAdminClient();
  } catch {
    return null;
  }
}

function isMissingTable(
  error: { message?: string; code?: string },
  table: string,
) {
  return (
    error.code === "PGRST205" ||
    error.message?.includes(table) ||
    error.message?.includes("schema cache") ||
    error.message?.includes("Could not find")
  );
}

async function isCurrentStudentBlockedFromTeacher(teacherId: string) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return false;
  }

  const admin = getAdminClient();

  if (!admin) {
    return false;
  }

  const { data: student } = await admin
    .from("students")
    .select("id")
    .eq("profile_id", user.id)
    .maybeSingle();

  if (!student) {
    return false;
  }

  const { data, error } = await admin
    .from("student_blocks")
    .select("id")
    .eq("student_id", student.id)
    .or(`teacher_id.is.null,teacher_id.eq.${teacherId}`)
    .limit(1);

  if (error) {
    if (isMissingTable(error, "student_blocks")) {
      return false;
    }

    logStorefrontError("student-blocks", error.message);
    return false;
  }

  return (data ?? []).length > 0;
}

export function formatPrice(price: number) {
  return new Intl.NumberFormat("ar-EG", {
    style: "currency",
    currency: "EGP",
    maximumFractionDigits: 0,
  }).format(price);
}

export function formatDuration(seconds: number | null) {
  if (!seconds) {
    return "مدة غير محددة";
  }

  const minutes = Math.max(1, Math.round(seconds / 60));
  return `${minutes.toLocaleString("ar-EG")} دقيقة`;
}

function uniqueTeachers(teachers: TeacherSummary[]) {
  const seen = new Set<string>();

  return teachers.filter((teacher) => {
    const key = teacher.profile_id || teacher.id;

    if (seen.has(key)) {
      return false;
    }

    seen.add(key);
    return true;
  });
}

function normalizeArabicName(name: string) {
  return name
    .replace(/[\u064B-\u065F\u0670\u0640]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

function getTeacherPriority(teacher: TeacherSummary) {
  const name = normalizeArabicName(teacher.profile?.full_name ?? "");
  const index = TEACHER_PRIORITY_NAMES.findIndex(
    (priorityName) => normalizeArabicName(priorityName) === name,
  );

  return index === -1 ? TEACHER_PRIORITY_NAMES.length : index;
}

function prioritizeTeachers(teachers: TeacherSummary[]) {
  return [...teachers].sort(
    (a, b) => getTeacherPriority(a) - getTeacherPriority(b),
  );
}

async function attachTeacherSummaryStats(teachers: TeacherSummary[]) {
  if (teachers.length === 0) {
    return teachers;
  }

  const admin = getAdminClient();

  if (!admin) {
    return teachers.map((teacher) => ({
      ...teacher,
      stats: {
        publishedCourses: 0,
        studentCount: 0,
      },
    }));
  }

  const teacherIds = teachers.map((teacher) => teacher.id);
  const { data, error } = await admin
    .from("courses")
    .select("id, teacher_id, enrollments(student_id)")
    .in("teacher_id", teacherIds)
    .eq("is_published", true);

  if (error) {
    logStorefrontError("teacher-summary-stats", error.message);
    return teachers;
  }

  const statsByTeacher = new Map<
    string,
    { publishedCourses: number; studentIds: Set<string> }
  >();

  for (const course of data ?? []) {
    const stats = statsByTeacher.get(course.teacher_id) ?? {
      publishedCourses: 0,
      studentIds: new Set<string>(),
    };

    stats.publishedCourses += 1;

    for (const enrollment of course.enrollments ?? []) {
      if (enrollment.student_id) {
        stats.studentIds.add(enrollment.student_id);
      }
    }

    statsByTeacher.set(course.teacher_id, stats);
  }

  return teachers.map((teacher) => {
    const stats = statsByTeacher.get(teacher.id);

    return {
      ...teacher,
      stats: {
        publishedCourses: stats?.publishedCourses ?? 0,
        studentCount: stats?.studentIds.size ?? 0,
      },
    };
  });
}
export async function getFeaturedTeachers(limit = 6) {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("teachers")
    .select(
      "id, profile_id, slug, bio, subject, avatar_url, is_active, created_at, profile:profiles(full_name, avatar_url)",
    )
    .eq("is_active", true)
    .order("created_at", { ascending: false });

  if (error) {
    logStorefrontError("featured-teachers", error.message);
    return [];
  }

  return prioritizeTeachers(
    uniqueTeachers(
      (data ?? []).map((teacher) => ({
        ...teacher,
        cover_url: null,
      })) as TeacherSummary[],
    ),
  ).slice(0, limit);
}

export async function getStorefrontStats(): Promise<StorefrontStats> {
  const supabase = await createClient();
  const [teachers, courses] = await Promise.all([
    supabase
      .from("teachers")
      .select("id", { count: "exact", head: true })
      .eq("is_active", true),
    supabase
      .from("courses")
      .select("id, teacher:teachers!inner(id)", { count: "exact", head: true })
      .eq("is_published", true)
      .eq("teacher.is_active", true),
  ]);

  if (teachers.error) {
    logStorefrontError("teachers-count", teachers.error.message);
  }

  if (courses.error) {
    logStorefrontError("courses-count", courses.error.message);
  }

  return {
    totalTeachers: teachers.count ?? 0,
    totalCourses: courses.count ?? 0,
  };
}

export async function getTeacherBySlug(slug: string) {
  const supabase = await createClient();
  const withCover = await supabase
    .from("teachers")
    .select(
      "id, profile_id, slug, bio, subject, avatar_url, cover_url, is_active, profile:profiles(full_name, avatar_url)",
    )
    .eq("slug", slug)
    .eq("is_active", true)
    .maybeSingle();

  if (!withCover.error) {
    return withCover.data as TeacherSummary | null;
  }

  const missingCoverColumn =
    withCover.error.message.includes("cover_url") &&
    withCover.error.message.includes("does not exist");

  if (!missingCoverColumn) {
    logStorefrontError("teacher-by-slug", withCover.error.message);
    return null;
  }

  const withoutCover = await supabase
    .from("teachers")
    .select(
      "id, profile_id, slug, bio, subject, avatar_url, is_active, profile:profiles(full_name, avatar_url)",
    )
    .eq("slug", slug)
    .eq("is_active", true)
    .maybeSingle();

  if (withoutCover.error) {
    logStorefrontError("teacher-by-slug-fallback", withoutCover.error.message);
    return null;
  }

  return withoutCover.data
    ? ({ ...withoutCover.data, cover_url: null } as TeacherSummary)
    : null;
}

export async function getTeacherSubjects() {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("teachers")
    .select("subject")
    .eq("is_active", true)
    .order("subject", { ascending: true });

  if (error) {
    logStorefrontError("teacher-subjects", error.message);
    return [];
  }

  return Array.from(
    new Set((data ?? []).map((teacher) => teacher.subject).filter(Boolean)),
  );
}

export async function getCourseSubjects() {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("courses")
    .select("subject, teacher:teachers!inner(subject, is_active)")
    .eq("is_published", true)
    .eq("teacher.is_active", true)
    .order("subject", { ascending: true });

  if (error) {
    logStorefrontError("course-subjects", error.message);
    return [...GENERAL_SECONDARY_SUBJECTS];
  }

  const databaseSubjects = (data ?? [])
    .map((course) => course.subject ?? course.teacher?.subject)
    .filter((subject): subject is string => Boolean(subject));
  const subjects = Array.from(
    new Set([...GENERAL_SECONDARY_SUBJECTS, ...databaseSubjects]),
  );
  const defaultOrder = new Map<string, number>(
    GENERAL_SECONDARY_SUBJECTS.map((subject, index) => [subject, index]),
  );

  return subjects.sort((a, b) => {
    const aOrder = defaultOrder.get(a) ?? Number.MAX_SAFE_INTEGER;
    const bOrder = defaultOrder.get(b) ?? Number.MAX_SAFE_INTEGER;

    if (aOrder !== bOrder) {
      return aOrder - bOrder;
    }

    return a.localeCompare(b, "ar");
  });
}

export async function getTeachersPage(options: TeacherPageOptions = {}) {
  const page = Math.max(1, options.page ?? 1);
  const pageSize = Math.min(24, Math.max(6, options.pageSize ?? 12));
  const from = (page - 1) * pageSize;
  const to = from + pageSize - 1;
  const supabase = await createClient();
  let query = supabase
    .from("teachers")
    .select(
      "id, profile_id, slug, bio, subject, avatar_url, is_active, created_at, profile:profiles(full_name, avatar_url)",
      { count: "exact" },
    )
    .eq("is_active", true);

  if (options.query) {
    const { data: matchingProfiles, error: profilesError } = await supabase
      .from("profiles")
      .select("id")
      .ilike("full_name", `%${options.query}%`);
    const profileIds = (matchingProfiles ?? []).map((profile) => profile.id);

    if (profilesError) {
      logStorefrontError("teacher-profile-search", profilesError.message);
    }

    if (profileIds.length > 0) {
      query = query.or(
        `subject.ilike.%${options.query}%,profile_id.in.(${profileIds.join(",")})`,
      );
    } else {
      query = query.ilike("subject", `%${options.query}%`);
    }
  }

  if (options.subject) {
    query = query.eq("subject", options.subject);
  }

  if (options.sort === "name") {
    query = query.order("full_name", {
      ascending: true,
      referencedTable: "profiles",
    });
  } else {
    query = query.order("created_at", { ascending: false });
  }

  const { data, error, count } = await query;

  if (error) {
    if (page > 1 && isRangeNotSatisfiable(error)) {
      return getTeachersPage({ ...options, page: 1 });
    }

    logStorefrontError("teachers-page", error.message);
    return {
      teachers: [] as TeacherSummary[],
      totalCount: 0,
      totalPages: 1,
      page,
    };
  }

  const totalCount = count ?? 0;
  const totalPages = Math.max(1, Math.ceil(totalCount / pageSize));

  if (page > totalPages) {
    return getTeachersPage({ ...options, page: 1 });
  }

  const pagedTeachers = prioritizeTeachers(
    uniqueTeachers(
      (data ?? []).map((teacher) => ({
        ...teacher,
        cover_url: null,
      })) as TeacherSummary[],
    ),
  ).slice(from, to + 1);

  const teachers = await attachTeacherSummaryStats(pagedTeachers);

  return {
    teachers,
    totalCount,
    totalPages,
    page,
  };
}

export async function getLatestCourses(limit = 6) {
  return getCourses(
    {
      sort: "newest",
    },
    limit,
  );
}

export async function getCourses(filters: CourseFilters = {}, limit = 24) {
  const supabase = await createClient();
  let query = supabase
    .from("courses")
    .select(
      "id, teacher_id, subject, title, description, price, target_grade, target_section, thumbnail_url, is_published, created_at, teacher:teachers!inner(slug, subject, is_active, avatar_url, profile:profiles(full_name)), enrollments(id)",
    )
    .eq("is_published", true)
    .eq("teacher.is_active", true)
    .limit(limit);

  if (filters.query) {
    query = query.ilike("title", `%${filters.query}%`);
  }

  if (filters.teacher) {
    query = query.eq("teacher_id", filters.teacher);
  }

  if (filters.subject) {
    query = query.eq("subject", filters.subject);
  }

  if (filters.grade) {
    query = query.eq("target_grade", filters.grade);
  }

  if (filters.section) {
    query = query.eq("target_section", filters.section);
  }

  if (filters.priceType === "free") {
    query = query.eq("price", 0);
  } else if (filters.priceType === "paid") {
    query = query.gt("price", 0);
  }

  if (typeof filters.minPrice === "number") {
    query = query.gte("price", filters.minPrice);
  }

  if (typeof filters.maxPrice === "number") {
    query = query.lte("price", filters.maxPrice);
  }

  if (filters.sort === "price_asc") {
    query = query.order("price", { ascending: true });
  } else if (filters.sort === "price_desc") {
    query = query.order("price", { ascending: false });
  } else {
    query = query.order("created_at", { ascending: false });
  }

  const { data, error } = await query;

  if (error) {
    logStorefrontError("courses", error.message);
    return [];
  }

  const courses = (data ?? []) as CourseSummary[];

  if (filters.sort === "popular") {
    return courses.sort(
      (a, b) => (b.enrollments?.length ?? 0) - (a.enrollments?.length ?? 0),
    );
  }

  return courses;
}

export async function getCoursesPage(options: CoursePageOptions = {}) {
  const page = Math.max(1, options.page ?? 1);
  const pageSize = Math.min(24, Math.max(6, options.pageSize ?? 12));
  const from = (page - 1) * pageSize;
  const to = from + pageSize - 1;
  const supabase = await createClient();
  let query = supabase
    .from("courses")
    .select(
      "id, teacher_id, subject, title, description, price, target_grade, target_section, thumbnail_url, is_published, created_at, teacher:teachers!inner(slug, subject, is_active, avatar_url, profile:profiles(full_name)), enrollments(id)",
      {
        count: "exact",
      },
    )
    .eq("is_published", true)
    .eq("teacher.is_active", true)
    .range(from, to);

  if (options.query) {
    query = query.ilike("title", `%${options.query}%`);
  }

  if (options.teacher) {
    query = query.eq("teacher_id", options.teacher);
  }

  if (options.subject) {
    query = query.eq("subject", options.subject);
  }

  if (options.grade) {
    query = query.eq("target_grade", options.grade);
  }

  if (options.section) {
    query = query.eq("target_section", options.section);
  }

  if (options.priceType === "free") {
    query = query.eq("price", 0);
  } else if (options.priceType === "paid") {
    query = query.gt("price", 0);
  }

  if (typeof options.minPrice === "number") {
    query = query.gte("price", options.minPrice);
  }

  if (typeof options.maxPrice === "number") {
    query = query.lte("price", options.maxPrice);
  }

  if (options.sort === "price_asc") {
    query = query.order("price", { ascending: true });
  } else if (options.sort === "price_desc") {
    query = query.order("price", { ascending: false });
  } else {
    query = query.order("created_at", { ascending: false });
  }

  const { data, error, count } = await query;

  if (error) {
    if (page > 1 && isRangeNotSatisfiable(error)) {
      return getCoursesPage({ ...options, page: 1 });
    }

    logStorefrontError("courses-page", error.message);
    return {
      courses: [] as CourseSummary[],
      totalCount: 0,
      totalPages: 1,
      page,
    };
  }

  const totalCount = count ?? 0;

  const courses = (data ?? []) as CourseSummary[];

  return {
    courses:
      options.sort === "popular"
        ? courses.sort(
            (a, b) =>
              (b.enrollments?.length ?? 0) - (a.enrollments?.length ?? 0),
          )
        : courses,
    totalCount,
    totalPages: Math.max(1, Math.ceil(totalCount / pageSize)),
    page,
  };
}

export async function getCurrentStudentEnrollmentCourseIds(
  courseIds?: string[],
) {
  if (courseIds && courseIds.length === 0) {
    return [];
  }

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return [];
  }

  const admin = getAdminClient();

  if (!admin) {
    return [];
  }

  const { data: student, error: studentError } = await admin
    .from("students")
    .select("id")
    .eq("profile_id", user.id)
    .maybeSingle();

  if (studentError) {
    logStorefrontError("current-student", studentError.message);
    return [];
  }

  if (!student) {
    return [];
  }

  const candidateCourseIds =
    courseIds ?? (await getStudentEnrollmentCourseIds(student.id));
  const checks = await Promise.all(
    candidateCourseIds.map(async (courseId) => {
      const { data, error } = await admin.rpc("can_access_course", {
        course_uuid: courseId,
        student_uuid: student.id,
      });

      return !error && data ? courseId : null;
    }),
  );

  return checks.filter((courseId): courseId is string => Boolean(courseId));
}

async function getStudentEnrollmentCourseIds(studentId: string) {
  const admin = getAdminClient();

  if (!admin) {
    return [];
  }

  const { data, error } = await admin
    .from("enrollments")
    .select("course_id")
    .eq("student_id", studentId);

  if (error) {
    logStorefrontError("current-student-enrollments", error.message);
    return [];
  }

  return (data ?? []).map((enrollment) => enrollment.course_id);
}

export async function getCurrentStudentCourseProgress(
  courseId: string,
  accessibleLessonIds?: string[],
) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return {
      studentId: null,
      progress: [] as LessonProgressRow[],
    };
  }

  const admin = getAdminClient();

  if (!admin) {
    return {
      studentId: null,
      progress: [] as LessonProgressRow[],
    };
  }

  const { data: student, error: studentError } = await admin
    .from("students")
    .select("id")
    .eq("profile_id", user.id)
    .maybeSingle();

  if (studentError) {
    logStorefrontError("current-student-progress", studentError.message);
    return {
      studentId: null,
      progress: [] as LessonProgressRow[],
    };
  }

  if (!student) {
    return {
      studentId: null,
      progress: [] as LessonProgressRow[],
    };
  }

  if (!accessibleLessonIds) {
    const { data: canAccess, error: accessError } = await admin.rpc(
      "can_access_course",
      {
        course_uuid: courseId,
        student_uuid: student.id,
      },
    );

    if (accessError || !canAccess) {
      return { studentId: student.id, progress: [] as LessonProgressRow[] };
    }
  }

  const progressQuery = admin
    .from("lesson_progress")
    .select("*")
    .eq("student_id", student.id)
    .eq("course_id", courseId);
  const { data, error } = await (accessibleLessonIds
    ? progressQuery.in("lesson_id", accessibleLessonIds)
    : progressQuery);

  if (error) {
    if (!isMissingTable(error, "lesson_progress")) {
      logStorefrontError("lesson-progress", error.message);
    }

    return {
      studentId: student.id,
      progress: [] as LessonProgressRow[],
    };
  }

  return {
    studentId: student.id,
    progress: (data ?? []) as LessonProgressRow[],
  };
}
export async function getCoursesByTeacher(teacherId: string) {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("courses")
    .select(
      "id, teacher_id, subject, title, description, price, target_grade, target_section, thumbnail_url, is_published, created_at, teacher:teachers!inner(slug, subject, is_active, avatar_url, profile:profiles(full_name)), enrollments(id)",
    )
    .eq("teacher_id", teacherId)
    .eq("is_published", true)
    .eq("teacher.is_active", true)
    .order("created_at", { ascending: false });

  if (error) {
    logStorefrontError("teacher-courses", error.message);
    return [];
  }

  return (data ?? []) as CourseSummary[];
}

export async function getTeacherPublicStats(
  teacherId: string,
): Promise<TeacherPublicStats> {
  const supabase = await createClient();
  // Enrollments are hidden from anonymous/public clients by RLS. Use the same
  // privileged server-side source as the teachers listing for accurate stats.
  const client = getAdminClient() ?? supabase;
  const { data, error } = await client
    .from("courses")
    .select("id, enrollments(student_id), reviews(rating)")
    .eq("teacher_id", teacherId)
    .eq("is_published", true);

  if (error) {
    logStorefrontError("teacher-public-stats", error.message);
    return {
      publishedCourses: 0,
      studentCount: 0,
      ratingAverage: null,
      reviewCount: 0,
    };
  }

  const courses = data ?? [];
  const studentIds = new Set<string>();
  const ratings: number[] = [];

  for (const course of courses) {
    for (const enrollment of course.enrollments ?? []) {
      studentIds.add(enrollment.student_id);
    }

    for (const review of course.reviews ?? []) {
      ratings.push(review.rating);
    }
  }

  return {
    publishedCourses: courses.length,
    studentCount: studentIds.size,
    ratingAverage:
      ratings.length > 0
        ? ratings.reduce((sum, rating) => sum + rating, 0) / ratings.length
        : null,
    reviewCount: ratings.length,
  };
}

export async function getCourseById(id: string) {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("courses")
    .select(
      "id, teacher_id, subject, title, description, price, target_grade, target_section, thumbnail_url, is_published, created_at, teacher:teachers!inner(slug, subject, is_active, avatar_url, profile:profiles(full_name)), enrollments(id), lesson_folders(id, name, order_index), lessons(id, folder_id, title, order_index, duration, is_free_preview, bunny_video_id, youtube_video_id, youtube_url, thumbnail_url, video_provider, lesson_attachments(id, lesson_id, title, file_url, file_type, file_size, created_at), lesson_quiz_questions(id, lesson_id, question, options, correct_option_index, order_index, created_at, updated_at)), reviews(id, student_id, rating, comment, created_at, student:students(photo_url, profile:profiles(full_name, avatar_url)))",
    )
    .eq("id", id)
    .eq("is_published", true)
    .eq("teacher.is_active", true)
    .order("order_index", {
      referencedTable: "lessons",
      ascending: true,
    })
    .maybeSingle();

  if (error) {
    logStorefrontError("course-by-id", error.message);
    return null;
  }

  if (!data) {
    return null;
  }

  if (
    data.teacher_id &&
    (await isCurrentStudentBlockedFromTeacher(data.teacher_id))
  ) {
    return null;
  }

  // Read a safe lesson index separately with the server-only admin
  // client so the public course page can show locked lesson titles without
  // exposing videos, attachments, or quiz questions.
  const admin = getAdminClient();
  const { data: lessonIndex, error: lessonIndexError } = admin
    ? await admin
        .from("lessons")
        .select("id, folder_id, title, order_index, duration, is_free_preview")
        .eq("course_id", id)
        .order("order_index", { ascending: true })
    : { data: null, error: null };

  if (lessonIndexError) {
    logStorefrontError("course-lesson-index", lessonIndexError.message);
  }

  const visibleLessons = (data.lessons ?? []) as CourseLessonDetails[];
  const lessonDetailsById = new Map(
    visibleLessons.map((lesson) => [lesson.id, lesson]),
  );
  const lessons = lessonIndex
    ? lessonIndex.map((lesson) => {
        const details = lessonDetailsById.get(lesson.id);

        if (details) {
          return details;
        }

        return {
          ...lesson,
          bunny_video_id: null,
          youtube_video_id: null,
          youtube_url: null,
          video_provider: "bunny",
          thumbnail_url: null,
          lesson_attachments: [],
          lesson_quiz_questions: [],
        } as CourseLessonDetails;
      })
    : visibleLessons;

  const folders = ((data.lesson_folders ?? []) as CourseLessonFolder[])
    .slice()
    .sort(
      (first, second) =>
        first.order_index - second.order_index ||
        first.name.localeCompare(second.name, "ar"),
    );

  return {
    ...data,
    folders,
    lessons,
    lessonCount: lessonIndex?.length ?? lessons.length,
  } as CourseDetails;
}

export async function getLatestReviews(limit = 6) {
  const admin = getAdminClient();
  const client = admin ?? (await createClient());
  const { data, error } = await client
    .from("reviews")
    .select(
      "id, rating, comment, created_at, course:courses!inner(title, is_published), student:students(photo_url, profile:profiles(full_name, avatar_url))",
    )
    .eq("course.is_published", true)
    .order("created_at", { ascending: false })
    .limit(limit);

  if (error) {
    logStorefrontError("reviews", error.message);
    return [];
  }

  return (data ?? []) as ReviewSummary[];
}
