import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import type { Database } from "@/types/database";

export type TeacherRow = Database["public"]["Tables"]["teachers"]["Row"];
type TeacherEarningRow =
  Database["public"]["Tables"]["teacher_earnings"]["Row"];
export type TeacherCourse = Database["public"]["Tables"]["courses"]["Row"] & {
  lessons: { id: string }[];
  enrollments: { id: string; student_id: string }[];
};
export type TeacherLesson = Database["public"]["Tables"]["lessons"]["Row"] & {
  lesson_attachments: Database["public"]["Tables"]["lesson_attachments"]["Row"][];
  lesson_quiz_questions: Database["public"]["Tables"]["lesson_quiz_questions"]["Row"][];
};
export type TeacherLessonFolder =
  Database["public"]["Tables"]["lesson_folders"]["Row"];
export type TeacherReview = Pick<
  Database["public"]["Tables"]["reviews"]["Row"],
  "id" | "rating" | "comment" | "created_at"
> & {
  student: {
    photo_url: string | null;
    profile: {
      full_name: string;
      avatar_url: string | null;
    } | null;
  } | null;
  course: {
    id: string;
    title: string;
  } | null;
};
export type TeacherCoupon = Database["public"]["Tables"]["coupons"]["Row"] & {
  course: {
    id: string;
    title: string;
  } | null;
  target_student: {
    id: string;
    student_phone: string;
    profile: {
      full_name: string;
      phone: string | null;
    } | null;
  } | null;
  target_students: {
    id: string;
    student_phone: string;
    profile: {
      full_name: string;
      phone: string | null;
    } | null;
  }[];
  coupon_redemptions: {
    id: string;
    discount_amount: number;
    redeemed_at: string;
    student: {
      id: string;
      student_phone: string;
      profile: {
        full_name: string;
        phone: string | null;
      } | null;
    } | null;
  }[];
};
export type TeacherCouponStudent = Pick<
  TeacherStudent,
  "id" | "profile_id" | "student_phone" | "profile"
> & {
  email: string | null;
};
export type TeacherStudent = {
  id: string;
  profile_id: string;
  student_phone: string;
  school_name: string;
  profile: {
    full_name: string;
    phone: string | null;
  } | null;
  enrollments: {
    id: string;
    enrolled_at: string;
    course: {
      id: string;
      title: string;
    } | null;
  }[];
  student_blocks: {
    id: string;
    teacher_id: string | null;
    reason: string | null;
    created_at: string;
  }[];
};

const TEACHER_PAGE_SIZE = 500;

function logTeacherError(label: string, error: unknown) {
  if (process.env.NODE_ENV !== "production") {
    console.error(`[teacher:${label}]`, error);
  }
}

function getAdminClient() {
  try {
    return createAdminClient();
  } catch {
    return null;
  }
}

function isMissingOptionalCouponFeature(message: string) {
  return (
    message.includes("target_student_id") ||
    message.includes("course_id") ||
    message.includes("coupon_student_targets") ||
    message.includes("coupon_redemptions") ||
    message.includes("schema cache") ||
    message.includes("does not exist") ||
    message.includes("Could not find")
  );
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

export async function getCurrentTeacher(profileId: string) {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("teachers")
    .select(
      "id, profile_id, slug, bio, subject, avatar_url, is_active, created_at, updated_at",
    )
    .eq("profile_id", profileId)
    .maybeSingle();

  if (error) {
    logTeacherError("current-teacher", error.message);
    return null;
  }

  return data as TeacherRow | null;
}

export async function getTeacherCourses(teacherId: string) {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("courses")
    .select(
      "id, teacher_id, subject, title, description, price, target_grade, target_section, thumbnail_url, video_playback_limit, is_published, created_at, updated_at, lessons(id), enrollments(id, student_id)",
    )
    .eq("teacher_id", teacherId)
    .order("created_at", { ascending: false });

  if (error) {
    logTeacherError("courses", error.message);
    return [];
  }

  return (data ?? []) as TeacherCourse[];
}

export async function getTeacherSubjectOptions(
  fallbackSubject?: string | null,
) {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("teachers")
    .select("subject")
    .order("subject", { ascending: true });

  if (error) {
    logTeacherError("subject-options", error.message);
  }

  return Array.from(
    new Set(
      [fallbackSubject, ...(data ?? []).map((teacher) => teacher.subject)]
        .map((subject) => subject?.trim())
        .filter((subject): subject is string => Boolean(subject)),
    ),
  ).sort((a, b) => a.localeCompare(b, "ar"));
}

export async function getTeacherCourseById(
  teacherId: string,
  courseId: string,
) {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("courses")
    .select(
      "id, teacher_id, subject, title, description, price, target_grade, target_section, thumbnail_url, video_playback_limit, is_published, created_at, updated_at",
    )
    .eq("teacher_id", teacherId)
    .eq("id", courseId)
    .maybeSingle();

  if (error) {
    logTeacherError("course-by-id", error.message);
    return null;
  }

  return data;
}

export async function getTeacherLessons(teacherId: string, courseId: string) {
  const course = await getTeacherCourseById(teacherId, courseId);

  if (!course) {
    return {
      course: null,
      lessons: [] as TeacherLesson[],
      folders: [] as TeacherLessonFolder[],
    };
  }

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("lessons")
    .select(
      "id, course_id, folder_id, title, order_index, vdocipher_video_id, bunny_video_id, youtube_video_id, youtube_url, thumbnail_url, video_provider, duration, is_free_preview, created_at, updated_at, lesson_attachments(id, lesson_id, title, file_url, file_type, file_size, created_at), lesson_quiz_questions(id, lesson_id, question, options, correct_option_index, order_index, created_at, updated_at)",
    )
    .eq("course_id", courseId)
    .order("order_index", { ascending: true })
    .order("created_at", { ascending: true });

  if (error) {
    logTeacherError("lessons", error.message);
    return {
      course,
      lessons: [],
      folders: [] as TeacherLessonFolder[],
    };
  }

  const { data: folders, error: foldersError } = await supabase
    .from("lesson_folders")
    .select("id, course_id, name, order_index, created_at, updated_at")
    .eq("course_id", courseId)
    .order("order_index", { ascending: true })
    .order("created_at", { ascending: true });

  if (foldersError) {
    logTeacherError("lesson-folders", foldersError.message);
  }

  return {
    course,
    lessons: (data ?? []) as TeacherLesson[],
    folders: (folders ?? []) as TeacherLessonFolder[],
  };
}

export async function getTeacherReviews(teacherId: string) {
  const admin = getAdminClient();

  if (!admin) {
    return [] as TeacherReview[];
  }

  const { data, error } = await admin
    .from("reviews")
    .select(
      "id, rating, comment, created_at, student:students(photo_url, profile:profiles(full_name, avatar_url)), course:courses!inner(id, title, teacher_id)",
    )
    .eq("course.teacher_id", teacherId)
    .order("created_at", { ascending: false });

  if (error) {
    logTeacherError("reviews", error.message);
    return [];
  }

  return (data ?? []) as TeacherReview[];
}

export async function getTeacherCoupons(teacherId: string) {
  const supabase = await createClient();
  const fullSelect =
    "id, teacher_id, course_id, code, discount_type, discount_value, usage_limit, used_count, target_student_id, is_active, expires_at, created_at, updated_at";
  const legacySelect =
    "id, teacher_id, code, discount_type, discount_value, usage_limit, used_count, is_active, expires_at, created_at, updated_at";
  const fullQuery = await supabase
    .from("coupons")
    .select(fullSelect)
    .eq("teacher_id", teacherId)
    .order("created_at", { ascending: false });
  let couponData: unknown[] | null = fullQuery.data;
  let couponError = fullQuery.error;

  if (couponError && isMissingOptionalCouponFeature(couponError.message)) {
    const legacyQuery = await supabase
      .from("coupons")
      .select(legacySelect)
      .eq("teacher_id", teacherId)
      .order("created_at", { ascending: false });

    couponData = legacyQuery.data;
    couponError = legacyQuery.error;
  }

  if (couponError) {
    logTeacherError("coupons", couponError.message);
    return [];
  }

  const coupons = (couponData ?? []).map((coupon) => {
    const couponRow = coupon as Partial<
      Database["public"]["Tables"]["coupons"]["Row"]
    >;

    return {
      ...couponRow,
      course_id: couponRow.course_id ?? null,
      target_student_id: couponRow.target_student_id ?? null,
      course: null,
      target_student: null,
      target_students: [],
      coupon_redemptions: [],
    };
  }) as TeacherCoupon[];

  if (coupons.length === 0) {
    return [];
  }

  const targetStudentIds = Array.from(
    new Set(coupons.map((coupon) => coupon.target_student_id).filter(Boolean)),
  ) as string[];
  const courseIds = Array.from(
    new Set(coupons.map((coupon) => coupon.course_id).filter(Boolean)),
  ) as string[];
  const studentsById = new Map<
    string,
    NonNullable<TeacherCoupon["target_student"]>
  >();
  const coursesById = new Map<string, NonNullable<TeacherCoupon["course"]>>();

  if (courseIds.length > 0) {
    const { data: courses, error: coursesError } = await supabase
      .from("courses")
      .select("id, title")
      .in("id", courseIds);

    if (coursesError) {
      logTeacherError("coupon-courses", coursesError.message);
    }

    for (const course of courses ?? []) {
      coursesById.set(course.id, course);
    }
  }

  if (targetStudentIds.length > 0) {
    const { data: targetStudents, error: targetStudentsError } = await supabase
      .from("students")
      .select("id, student_phone, profile:profiles(full_name, phone)")
      .in("id", targetStudentIds);

    if (targetStudentsError) {
      logTeacherError("coupon-target-students", targetStudentsError.message);
    }

    for (const student of targetStudents ?? []) {
      studentsById.set(student.id, student);
    }
  }

  const couponIds = coupons.map((coupon) => coupon.id);
  const { data: targets, error: targetsError } = await supabase
    .from("coupon_student_targets")
    .select("coupon_id, student_id")
    .in("coupon_id", couponIds);

  const targetRows = targets ?? [];
  const multiTargetStudentIds = Array.from(
    new Set(targetRows.map((target) => target.student_id)),
  );

  if (targetsError && !isMissingOptionalCouponFeature(targetsError.message)) {
    logTeacherError("coupon-student-targets", targetsError.message);
  }

  if (multiTargetStudentIds.length > 0) {
    const { data: multiTargetStudents, error: multiTargetStudentsError } =
      await supabase
        .from("students")
        .select("id, student_phone, profile:profiles(full_name, phone)")
        .in("id", multiTargetStudentIds);

    if (multiTargetStudentsError) {
      logTeacherError(
        "coupon-multi-target-students",
        multiTargetStudentsError.message,
      );
    }

    for (const student of multiTargetStudents ?? []) {
      studentsById.set(student.id, student);
    }
  }

  const { data: redemptions, error: redemptionsError } = await supabase
    .from("coupon_redemptions")
    .select("id, coupon_id, student_id, discount_amount, redeemed_at")
    .in("coupon_id", couponIds)
    .order("redeemed_at", { ascending: false });

  const couponRedemptions = redemptions ?? [];
  const redemptionStudentIds = Array.from(
    new Set(couponRedemptions.map((redemption) => redemption.student_id)),
  );

  if (
    redemptionsError &&
    !isMissingOptionalCouponFeature(redemptionsError.message)
  ) {
    logTeacherError("coupon-redemptions", redemptionsError.message);
  }

  if (redemptionStudentIds.length > 0) {
    const { data: redemptionStudents, error: redemptionStudentsError } =
      await supabase
        .from("students")
        .select("id, student_phone, profile:profiles(full_name, phone)")
        .in("id", redemptionStudentIds);

    if (redemptionStudentsError) {
      logTeacherError(
        "coupon-redemption-students",
        redemptionStudentsError.message,
      );
    }

    for (const student of redemptionStudents ?? []) {
      studentsById.set(student.id, student);
    }
  }

  const redemptionsByCoupon = new Map<
    string,
    TeacherCoupon["coupon_redemptions"]
  >();
  const targetsByCoupon = new Map<string, TeacherCoupon["target_students"]>();

  for (const target of targetRows) {
    const student = studentsById.get(target.student_id);

    if (!student) {
      continue;
    }

    const current = targetsByCoupon.get(target.coupon_id) ?? [];
    current.push(student);
    targetsByCoupon.set(target.coupon_id, current);
  }

  for (const redemption of couponRedemptions) {
    const current = redemptionsByCoupon.get(redemption.coupon_id) ?? [];
    current.push({
      id: redemption.id,
      discount_amount: redemption.discount_amount,
      redeemed_at: redemption.redeemed_at,
      student: studentsById.get(redemption.student_id) ?? null,
    });
    redemptionsByCoupon.set(redemption.coupon_id, current);
  }

  return coupons.map((coupon) => ({
    ...coupon,
    course: coupon.course_id
      ? (coursesById.get(coupon.course_id) ?? null)
      : null,
    target_student: coupon.target_student_id
      ? (studentsById.get(coupon.target_student_id) ?? null)
      : null,
    target_students: targetsByCoupon.get(coupon.id) ?? [],
    coupon_redemptions: redemptionsByCoupon.get(coupon.id) ?? [],
  }));
}

export async function getTeacherCouponStudents(teacherId: string) {
  const students = await getTeacherStudents(teacherId);
  const admin = getAdminClient();
  const emailsByProfileId = new Map<string, string | null>();

  if (admin) {
    await Promise.all(
      students.map(async (student) => {
        const { data } = await admin.auth.admin.getUserById(student.profile_id);
        emailsByProfileId.set(student.profile_id, data.user?.email ?? null);
      }),
    );
  }

  return students.map((student) => ({
    id: student.id,
    profile_id: student.profile_id,
    student_phone: student.student_phone,
    profile: student.profile,
    email: emailsByProfileId.get(student.profile_id) ?? null,
  }));
}

export async function getTeacherStats(teacherId: string) {
  const [courses, coupons, studentIds] = await Promise.all([
    getTeacherCourses(teacherId),
    getTeacherCoupons(teacherId),
    getTeacherEnrollmentStudentIds(teacherId),
  ]);
  const supabase = await createClient();
  const earnings = await getTeacherEarnings(teacherId, supabase);
  const totalEarnings = earnings.reduce(
    (sum, earning) => sum + earning.amount,
    0,
  );
  return {
    totalCourses: courses.length,
    publishedCourses: courses.filter((course) => course.is_published).length,
    totalLessons: courses.reduce(
      (sum, course) => sum + course.lessons.length,
      0,
    ),
    studentCount: new Set(studentIds).size,
    activeCoupons: coupons.filter((coupon) => {
      const notExpired =
        !coupon.expires_at ||
        new Date(coupon.expires_at).getTime() > Date.now();
      const withinLimit =
        coupon.usage_limit === null || coupon.used_count < coupon.usage_limit;

      return coupon.is_active && notExpired && withinLimit;
    }).length,
    totalEarnings,
  };
}

async function getTeacherEnrollmentStudentIds(teacherId: string) {
  const supabase = await createClient();
  const studentIds: string[] = [];

  for (let offset = 0; ; offset += TEACHER_PAGE_SIZE) {
    const { data, error } = await supabase
      .from("enrollments")
      .select("student_id, course:courses!inner(teacher_id)")
      .eq("course.teacher_id", teacherId)
      .range(offset, offset + TEACHER_PAGE_SIZE - 1);

    if (error) {
      logTeacherError("enrollment-students", error.message);
      break;
    }

    studentIds.push(...(data ?? []).map((row) => row.student_id));

    if ((data ?? []).length < TEACHER_PAGE_SIZE) {
      break;
    }
  }

  return studentIds;
}

async function getTeacherEarnings(
  teacherId: string,
  supabase: Awaited<ReturnType<typeof createClient>>,
): Promise<Pick<TeacherEarningRow, "amount" | "created_at">[]> {
  const earnings: Pick<TeacherEarningRow, "amount" | "created_at">[] = [];

  for (let offset = 0; ; offset += TEACHER_PAGE_SIZE) {
    const { data, error } = await supabase
      .from("teacher_earnings")
      .select("amount, created_at, order:orders!inner(status)")
      .eq("teacher_id", teacherId)
      .eq("order.status", "completed")
      .order("created_at", { ascending: true })
      .range(offset, offset + TEACHER_PAGE_SIZE - 1);

    if (error) {
      logTeacherError("earnings", error.message);
      break;
    }

    const page = (data ?? []) as Pick<
      TeacherEarningRow,
      "amount" | "created_at"
    >[];
    earnings.push(...page);

    if (page.length < TEACHER_PAGE_SIZE) {
      break;
    }
  }

  return earnings;
}

async function getTeacherCourseSales(
  teacherId: string,
  supabase: Awaited<ReturnType<typeof createClient>>,
) {
  const salesByCourse = new Map<
    string,
    { enrollments: number; revenue: number }
  >();

  for (let offset = 0; ; offset += TEACHER_PAGE_SIZE) {
    const { data, error } = await supabase
      .from("order_items")
      .select(
        "course_id, price_at_purchase, order:orders!inner(status), course:courses!inner(teacher_id)",
      )
      .eq("course.teacher_id", teacherId)
      .eq("order.status", "completed")
      .range(offset, offset + TEACHER_PAGE_SIZE - 1);

    if (error) {
      logTeacherError("course-sales", error.message);
      break;
    }

    for (const row of data ?? []) {
      const current = salesByCourse.get(row.course_id) ?? {
        enrollments: 0,
        revenue: 0,
      };
      current.enrollments += 1;
      current.revenue += row.price_at_purchase;
      salesByCourse.set(row.course_id, current);
    }

    if ((data ?? []).length < TEACHER_PAGE_SIZE) {
      break;
    }
  }

  return salesByCourse;
}

export async function getTeacherStudents(
  teacherId: string,
  { courseId, strict = false }: { courseId?: string; strict?: boolean } = {},
) {
  const supabase = getAdminClient() ?? (await createClient());
  const students: Omit<TeacherStudent, "student_blocks">[] = [];

  for (let offset = 0; ; offset += TEACHER_PAGE_SIZE) {
    let query = supabase
      .from("students")
      .select(
        "id, profile_id, student_phone, school_name, profile:profiles(full_name, phone), enrollments!inner(id, enrolled_at, course:courses!inner(id, title, teacher_id))",
      )
      .eq("enrollments.course.teacher_id", teacherId)
      .order("created_at", { ascending: false })
      .order("id", { ascending: false });

    if (courseId) {
      query = query.eq("enrollments.course_id", courseId);
    }

    const { data, error } = await query.range(
      offset,
      offset + TEACHER_PAGE_SIZE - 1,
    );

    if (error) {
      if (strict) throw error;
      logTeacherError("students", error.message);
      return [];
    }

    students.push(...data);
    if (data.length < TEACHER_PAGE_SIZE) break;
  }

  const blocksByStudent = new Map<string, TeacherStudent["student_blocks"]>();

  for (let offset = 0; offset < students.length; offset += 100) {
    const studentIds = students.slice(offset, offset + 100).map(({ id }) => id);
    const { data: blocks, error } = await supabase
      .from("student_blocks")
      .select("id, student_id, teacher_id, reason, created_at")
      .in("student_id", studentIds)
      .eq("teacher_id", teacherId);

    if (error) {
      if (strict && error.code !== "PGRST205" && error.code !== "42P01") {
        throw error;
      }
      if (!isMissingTable(error, "student_blocks")) {
        logTeacherError("student-blocks", error.message);
      }
      break;
    }

    for (const { student_id, ...block } of blocks) {
      const current = blocksByStudent.get(student_id) ?? [];
      current.push(block);
      blocksByStudent.set(student_id, current);
    }
  }

  return students.map((student) => ({
    ...student,
    student_blocks: blocksByStudent.get(student.id) ?? [],
  }));
}

export async function getTeacherDashboardDetails(teacherId: string) {
  const supabase = await createClient();
  const dashboardClient = getAdminClient() ?? supabase;
  const [courses, coupons, earnings, courseSales, enrollmentsQuery] =
    await Promise.all([
      getTeacherCourses(teacherId),
      getTeacherCoupons(teacherId),
      getTeacherEarnings(teacherId, dashboardClient),
      getTeacherCourseSales(teacherId, dashboardClient),
      dashboardClient
        .from("enrollments")
        .select(
          "id, enrolled_at, student:students(student_phone, profile:profiles(full_name)), course:courses!inner(id, title, teacher_id)",
        )
        .eq("course.teacher_id", teacherId)
        .order("enrolled_at", { ascending: false })
        .limit(8),
    ]);

  if (enrollmentsQuery.error) {
    logTeacherError("dashboard-enrollments", enrollmentsQuery.error.message);
  }

  const salesByMonth = new Map<string, number>();

  for (const earning of earnings) {
    const month = new Intl.DateTimeFormat("ar-EG", {
      month: "short",
      year: "numeric",
    }).format(new Date(earning.created_at));
    salesByMonth.set(month, (salesByMonth.get(month) ?? 0) + earning.amount);
  }

  return {
    salesByMonth: Array.from(salesByMonth.entries()).map(([label, total]) => ({
      label,
      total,
    })),
    topCourses: courses
      .map((course) => ({
        id: course.id,
        title: course.title,
        enrollments: courseSales.get(course.id)?.enrollments ?? 0,
        revenue: courseSales.get(course.id)?.revenue ?? 0,
      }))
      .sort((a, b) => b.enrollments - a.enrollments)
      .slice(0, 5),
    recentEnrollments: (enrollmentsQuery.data ?? []).map((enrollment) => ({
      id: enrollment.id,
      enrolledAt: enrollment.enrolled_at,
      studentName:
        enrollment.student?.profile?.full_name?.trim() ||
        enrollment.student?.student_phone ||
        "طالب بدون اسم",
      courseTitle: enrollment.course?.title ?? "كورس غير معروف",
    })),
    topCoupons: coupons
      .map((coupon) => ({
        id: coupon.id,
        code: coupon.code,
        usedCount: coupon.used_count,
        courseTitle: coupon.course?.title ?? "كل الكورسات",
      }))
      .sort((a, b) => b.usedCount - a.usedCount)
      .slice(0, 5),
  };
}
