import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import type { Database } from "@/types/database";

type TeacherRow = Database["public"]["Tables"]["teachers"]["Row"];
type CourseRow = Database["public"]["Tables"]["courses"]["Row"];
type OrderRow = Database["public"]["Tables"]["orders"]["Row"];
type OrderStatus = Database["public"]["Enums"]["order_status"];
type StudentRow = Database["public"]["Tables"]["students"]["Row"];
type ReviewRow = Database["public"]["Tables"]["reviews"]["Row"];
type TeacherEarningRow =
  Database["public"]["Tables"]["teacher_earnings"]["Row"];
type CouponRow = Database["public"]["Tables"]["coupons"]["Row"];
type ActivationCodeRow =
  Database["public"]["Tables"]["activation_codes"]["Row"];
type SupabaseServerClient = Awaited<ReturnType<typeof createClient>>;

const ADMIN_PAGE_SIZE = 500;
const ADMIN_ORDER_SELECT =
  "id, total_amount, status, fawry_ref_no, rejection_reason, completed_at, created_at, student:students(student_phone, profile:profiles(full_name, phone)), order_items(id, course_id, price_at_purchase, course:courses(title, teacher:teachers(profile:profiles(full_name))))";

export type AdminTeacher = Pick<
  TeacherRow,
  | "id"
  | "profile_id"
  | "slug"
  | "subject"
  | "bio"
  | "avatar_url"
  | "is_active"
  | "created_at"
> & {
  profile: {
    full_name: string;
    email?: string | null;
    phone: string | null;
    avatar_url: string | null;
  } | null;
  courses: { id: string }[];
};

export type AdminCourse = Pick<
  CourseRow,
  | "id"
  | "subject"
  | "title"
  | "price"
  | "target_grade"
  | "target_section"
  | "is_published"
  | "created_at"
> & {
  teacher: {
    subject: string;
    slug: string;
    is_active: boolean;
    profile: {
      full_name: string;
    } | null;
  } | null;
  lessons: { id: string }[];
  enrollments: { id: string }[];
};

export type AdminOrder = Pick<
  OrderRow,
  | "id"
  | "total_amount"
  | "status"
  | "fawry_ref_no"
  | "rejection_reason"
  | "completed_at"
  | "created_at"
> & {
  student: {
    student_phone: string;
    profile: {
      full_name: string;
      phone: string | null;
    } | null;
  } | null;
  order_items: {
    id: string;
    course_id: string;
    price_at_purchase: number;
    course: {
      title: string;
      teacher: {
        profile: {
          full_name: string;
        } | null;
      } | null;
    } | null;
  }[];
};

export type AdminStudent = Pick<
  StudentRow,
  | "id"
  | "profile_id"
  | "student_phone"
  | "father_phone"
  | "school_name"
  | "gender"
  | "grade"
  | "section"
  | "photo_url"
  | "created_at"
  | "updated_at"
> & {
  profile: {
    full_name: string;
    phone: string | null;
    avatar_url: string | null;
    email?: string | null;
  } | null;
  enrollments: {
    id: string;
    enrolled_at: string;
    course: {
      title: string;
      subject: string | null;
      price: number;
      teacher: {
        profile: {
          full_name: string;
        } | null;
      } | null;
    } | null;
  }[];
  student_blocks: {
    id: string;
    teacher_id: string | null;
    reason: string | null;
    created_at: string;
  }[];
};

export type AdminReview = Pick<
  ReviewRow,
  "id" | "rating" | "comment" | "created_at"
> & {
  student: {
    profile: {
      full_name: string;
    } | null;
  } | null;
  course: {
    title: string;
    teacher: {
      profile: {
        full_name: string;
      } | null;
    } | null;
  } | null;
};

export type AdminActivationCode = Pick<
  ActivationCodeRow,
  "id" | "course_id" | "code" | "expires_at" | "used_at" | "created_at"
> & {
  course: {
    title: string;
    price: number;
    teacher: {
      profile: {
        full_name: string;
      } | null;
    } | null;
  } | null;
  used_by_student: {
    student_phone: string;
    profile: {
      full_name: string;
    } | null;
  } | null;
};

function logAdminError(label: string, error: unknown) {
  if (process.env.NODE_ENV !== "production") {
    console.error(`[admin:${label}]`, error);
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

async function getAuthEmailByProfileId(profileIds: string[], strict = false) {
  const neededProfileIds = new Set(profileIds);
  const emailByProfileId = new Map<string, string | null>();

  if (
    neededProfileIds.size === 0 ||
    !process.env.NEXT_PUBLIC_SUPABASE_URL ||
    !process.env.SUPABASE_SERVICE_ROLE_KEY
  ) {
    return emailByProfileId;
  }

  try {
    const admin = createAdminClient();
    let page = 1;

    while (neededProfileIds.size > 0) {
      const { data, error } = await admin.auth.admin.listUsers({
        page,
        perPage: 1000,
      });

      if (error) {
        if (strict) throw error;
        logAdminError("auth-email", error.message);
        break;
      }

      for (const user of data.users) {
        if (neededProfileIds.has(user.id)) {
          emailByProfileId.set(user.id, user.email ?? null);
          neededProfileIds.delete(user.id);
        }
      }

      if (data.users.length < 1000) {
        break;
      }

      page += 1;
    }
  } catch (authError) {
    if (strict) throw authError;
    logAdminError("auth-email", authError);
  }

  return emailByProfileId;
}

export async function getAdminTeachers() {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("teachers")
    .select(
      "id, profile_id, slug, subject, bio, avatar_url, is_active, created_at, profile:profiles(full_name, phone, avatar_url), courses(id)",
    )
    .order("created_at", { ascending: false });

  if (error) {
    logAdminError("teachers", error.message);
    return [];
  }

  const teachers = (data ?? []) as AdminTeacher[];
  const profileIds = teachers.map((teacher) => teacher.profile_id);
  const emailByProfileId = await getAuthEmailByProfileId(profileIds);

  return teachers.map((teacher) => ({
    ...teacher,
    profile: teacher.profile
      ? {
          ...teacher.profile,
          email: emailByProfileId.get(teacher.profile_id) ?? null,
        }
      : teacher.profile,
  }));
}

export async function getAdminCourses() {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("courses")
    .select(
      "id, subject, title, price, target_grade, target_section, is_published, created_at, teacher:teachers(subject, slug, is_active, profile:profiles(full_name)), lessons(id), enrollments(id)",
    )
    .order("created_at", { ascending: false });

  if (error) {
    logAdminError("courses", error.message);
    return [];
  }

  return (data ?? []) as AdminCourse[];
}

export async function getAdminOrders(status?: OrderStatus | "all") {
  const supabase = await createClient();
  const orders: AdminOrder[] = [];

  for (let offset = 0; ; offset += ADMIN_PAGE_SIZE) {
    let query = supabase
      .from("orders")
      .select(ADMIN_ORDER_SELECT)
      .order("created_at", { ascending: false });

    if (status && status !== "all") {
      query = query.eq("status", status);
    }

    const { data, error } = await query.range(
      offset,
      offset + ADMIN_PAGE_SIZE - 1,
    );

    if (error) {
      logAdminError("orders", error.message);
      break;
    }

    const page = (data ?? []) as AdminOrder[];
    orders.push(...page);

    if (page.length < ADMIN_PAGE_SIZE) {
      break;
    }
  }

  return orders;
}

export async function getAdminActivationCodes() {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("activation_codes")
    .select(
      "id, course_id, code, expires_at, used_at, created_at, course:courses(title, price, teacher:teachers(profile:profiles(full_name))), used_by_student:students(student_phone, profile:profiles(full_name))",
    )
    .order("created_at", { ascending: false })
    .limit(250);

  if (error) {
    logAdminError("activation-codes", error.message);
    return [];
  }

  return (data ?? []) as AdminActivationCode[];
}

export async function getAdminStudentTeacherOptions() {
  const supabase = await createClient();
  const loadPage = (offset: number) =>
    supabase
      .from("teachers")
      .select("id, subject, profile:profiles(full_name)")
      .order("id")
      .range(offset, offset + ADMIN_PAGE_SIZE - 1);
  const teachers: NonNullable<Awaited<ReturnType<typeof loadPage>>["data"]> =
    [];

  for (let offset = 0; ; offset += ADMIN_PAGE_SIZE) {
    const { data, error } = await loadPage(offset);

    if (error) throw error;

    teachers.push(...data);
    if (data.length < ADMIN_PAGE_SIZE) break;
  }

  return teachers.sort((a, b) =>
    (a.profile?.full_name ?? a.subject).localeCompare(
      b.profile?.full_name ?? b.subject,
      "ar",
    ),
  );
}

export const ADMIN_STUDENTS_PAGE_SIZE = 25;

function queryAdminStudents(
  supabase: SupabaseServerClient,
  teacherId?: string,
  count?: "exact",
) {
  const join = teacherId ? "!inner" : "";
  const query = supabase
    .from("students")
    .select(
      `id, profile_id, student_phone, father_phone, school_name, gender, grade, section, photo_url, created_at, updated_at, profile:profiles(full_name, phone, avatar_url), enrollments${join}(id, enrolled_at, course:courses${join}(title, subject, price, teacher:teachers(profile:profiles(full_name))))`,
      { count },
    )
    .order("created_at", { ascending: false })
    .order("id", { ascending: false })
    .order("enrolled_at", {
      referencedTable: "enrollments",
      ascending: false,
    })
    .order("id", { referencedTable: "enrollments" });

  return teacherId
    ? query.eq("enrollments.course.teacher_id", teacherId)
    : query;
}

export async function getAdminStudentsPage(page: number, teacherId?: string) {
  const supabase = await createClient();
  const offset = (page - 1) * ADMIN_STUDENTS_PAGE_SIZE;
  const { data, count, error } = await queryAdminStudents(
    supabase,
    teacherId,
    "exact",
  ).range(offset, offset + ADMIN_STUDENTS_PAGE_SIZE - 1);

  if (page > 1 && error?.code === "PGRST103") {
    return { students: [], total: 0 };
  }
  if (error) throw error;

  const students = await addAdminStudentBlocks(
    supabase,
    data as Omit<AdminStudent, "student_blocks">[],
  );
  return { students, total: count ?? students.length };
}

export async function getAdminStudents(teacherId: string) {
  const supabase = await createClient();
  const students: Omit<AdminStudent, "student_blocks">[] = [];

  for (let offset = 0; ; offset += ADMIN_PAGE_SIZE) {
    const { data, error } = await queryAdminStudents(supabase, teacherId).range(
      offset,
      offset + ADMIN_PAGE_SIZE - 1,
    );

    if (error) throw error;

    students.push(...(data as Omit<AdminStudent, "student_blocks">[]));
    if (data.length < ADMIN_PAGE_SIZE) break;
  }

  const [emailByProfileId, studentsWithBlocks] = await Promise.all([
    getAuthEmailByProfileId(
      students.map((student) => student.profile_id),
      true,
    ),
    addAdminStudentBlocks(supabase, students),
  ]);
  return studentsWithBlocks.map((student) => ({
    ...student,
    profile: student.profile
      ? {
          ...student.profile,
          email: emailByProfileId.get(student.profile_id) ?? null,
        }
      : student.profile,
  }));
}

async function addAdminStudentBlocks(
  supabase: SupabaseServerClient,
  students: Omit<AdminStudent, "student_blocks">[],
): Promise<AdminStudent[]> {
  const studentIds = students.map((student) => student.id);

  const blocksByStudent = new Map<string, AdminStudent["student_blocks"]>();

  for (let offset = 0; offset < studentIds.length; offset += 100) {
    const { data: blocks, error } = await supabase
      .from("student_blocks")
      .select("id, student_id, teacher_id, reason, created_at")
      .in("student_id", studentIds.slice(offset, offset + 100))
      .is("teacher_id", null);

    if (error) {
      if (error.code !== "PGRST205" && error.code !== "42P01") {
        throw error;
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

export async function getAdminStats() {
  const supabase = await createClient();
  const [
    teachers,
    courses,
    orders,
    earnings,
    coupons,
    couponRedemptionDiscount,
    activationCodeCounts,
  ] = await Promise.all([
    getAdminTeachers(),
    getAdminCourses(),
    getAdminOrders("all"),
    getAdminTeacherEarnings(supabase),
    getAdminCoupons(supabase),
    getAdminCouponRedemptionDiscount(supabase),
    getAdminActivationCodeCounts(supabase),
  ]);

  const completedOrders = orders.filter(
    (order) => order.status === "completed",
  );
  const totalSales = completedOrders.reduce(
    (sum, order) => sum + getOrderItemsTotal(order),
    0,
  );
  const teacherEarnings = earnings.reduce(
    (sum, earning) => sum + earning.amount,
    0,
  );
  const usedCoupons = coupons.reduce(
    (sum, coupon) => sum + coupon.used_count,
    0,
  );
  const fixedCouponDiscountImpact = coupons.reduce((sum, coupon) => {
    return coupon.discount_type === "fixed"
      ? sum + coupon.used_count * coupon.discount_value
      : sum;
  }, 0);
  const couponDiscountImpact =
    couponRedemptionDiscount ?? fixedCouponDiscountImpact;
  return {
    totalTeachers: teachers.length,
    activeTeachers: teachers.filter((teacher) => teacher.is_active).length,
    totalCourses: courses.length,
    publishedCourses: courses.filter((course) => course.is_published).length,
    pendingOrders: orders.filter((order) => order.status === "pending").length,
    completedOrders: completedOrders.length,
    rejectedOrders: orders.filter((order) => order.status === "rejected")
      .length,
    totalSales,
    teacherEarnings,
    centerEarnings: Math.max(0, totalSales - teacherEarnings),
    usedCoupons,
    couponDiscountImpact,
    totalActivationCodes: activationCodeCounts.total,
    usedActivationCodes: activationCodeCounts.used,
    availableActivationCodes: activationCodeCounts.available,
    expiredActivationCodes: activationCodeCounts.expired,
  };
}

function getOrderItemsTotal(order: Pick<AdminOrder, "order_items">) {
  return order.order_items.reduce(
    (sum, item) => sum + item.price_at_purchase,
    0,
  );
}

async function getAdminTeacherEarnings(
  supabase: SupabaseServerClient,
): Promise<Pick<TeacherEarningRow, "amount" | "teacher_id">[]> {
  const earnings: Pick<TeacherEarningRow, "amount" | "teacher_id">[] = [];

  for (let offset = 0; ; offset += ADMIN_PAGE_SIZE) {
    const { data, error } = await supabase
      .from("teacher_earnings")
      .select("amount, teacher_id, order:orders!inner(status)")
      .eq("order.status", "completed")
      .order("created_at", { ascending: true })
      .range(offset, offset + ADMIN_PAGE_SIZE - 1);

    if (error) {
      logAdminError("earnings", error.message);
      break;
    }

    const page = (data ?? []) as Pick<
      TeacherEarningRow,
      "amount" | "teacher_id"
    >[];
    earnings.push(...page);

    if (page.length < ADMIN_PAGE_SIZE) {
      break;
    }
  }

  return earnings;
}

async function getAdminCoupons(
  supabase: SupabaseServerClient,
): Promise<
  Pick<CouponRow, "used_count" | "discount_value" | "discount_type">[]
> {
  const coupons: Pick<
    CouponRow,
    "used_count" | "discount_value" | "discount_type"
  >[] = [];

  for (let offset = 0; ; offset += ADMIN_PAGE_SIZE) {
    const { data, error } = await supabase
      .from("coupons")
      .select("used_count, discount_value, discount_type")
      .order("created_at", { ascending: true })
      .range(offset, offset + ADMIN_PAGE_SIZE - 1);

    if (error) {
      logAdminError("coupons", error.message);
      break;
    }

    const page = (data ?? []) as Pick<
      CouponRow,
      "used_count" | "discount_value" | "discount_type"
    >[];
    coupons.push(...page);

    if (page.length < ADMIN_PAGE_SIZE) {
      break;
    }
  }

  return coupons;
}

async function getAdminCouponRedemptionDiscount(
  supabase: SupabaseServerClient,
) {
  const discounts: number[] = [];

  for (let offset = 0; ; offset += ADMIN_PAGE_SIZE) {
    const { data, error } = await supabase
      .from("coupon_redemptions")
      .select("discount_amount")
      .order("redeemed_at", { ascending: true })
      .range(offset, offset + ADMIN_PAGE_SIZE - 1);

    if (error) {
      if (!isMissingTable(error, "coupon_redemptions")) {
        logAdminError("coupon-redemptions", error.message);
      }
      return null;
    }

    discounts.push(...(data ?? []).map((row) => row.discount_amount));

    if ((data ?? []).length < ADMIN_PAGE_SIZE) {
      break;
    }
  }

  return discounts.reduce((sum, discount) => sum + discount, 0);
}

async function getAdminActivationCodeCounts(
  supabase: Awaited<ReturnType<typeof createClient>>,
) {
  const now = new Date().toISOString();
  const [total, used, available, expired] = await Promise.all([
    supabase
      .from("activation_codes")
      .select("id", { count: "exact", head: true }),
    supabase
      .from("activation_codes")
      .select("id", { count: "exact", head: true })
      .not("used_at", "is", null),
    supabase
      .from("activation_codes")
      .select("id", { count: "exact", head: true })
      .is("used_at", null)
      .gt("expires_at", now),
    supabase
      .from("activation_codes")
      .select("id", { count: "exact", head: true })
      .is("used_at", null)
      .lte("expires_at", now),
  ]);

  for (const [label, result] of [
    ["total", total],
    ["used", used],
    ["available", available],
    ["expired", expired],
  ] as const) {
    if (result.error) {
      logAdminError(`activation-codes-stats-${label}`, result.error.message);
    }
  }

  return {
    total: total.count ?? 0,
    used: used.count ?? 0,
    available: available.count ?? 0,
    expired: expired.count ?? 0,
  };
}

export async function getAdminTeacherEarningsReport() {
  const supabase = await createClient();
  const rows: {
    amount: number;
    teacher_id: string;
    teacher: {
      subject: string;
      profile: { full_name: string } | null;
    } | null;
  }[] = [];

  for (let offset = 0; ; offset += ADMIN_PAGE_SIZE) {
    const { data, error } = await supabase
      .from("teacher_earnings")
      .select(
        "amount, teacher_id, teacher:teachers(subject, profile:profiles(full_name)), order:orders!inner(status)",
      )
      .eq("order.status", "completed")
      .order("created_at", { ascending: true })
      .range(offset, offset + ADMIN_PAGE_SIZE - 1);

    if (error) {
      logAdminError("teacher-earnings-report", error.message);
      break;
    }

    rows.push(...((data ?? []) as typeof rows));

    if ((data ?? []).length < ADMIN_PAGE_SIZE) {
      break;
    }
  }

  const report = new Map<
    string,
    {
      teacherId: string;
      teacherName: string;
      subject: string;
      total: number;
    }
  >();

  for (const row of rows) {
    const current = report.get(row.teacher_id) ?? {
      teacherId: row.teacher_id,
      teacherName: row.teacher?.profile?.full_name ?? "مدرس غير معروف",
      subject: row.teacher?.subject ?? "مادة غير محددة",
      total: 0,
    };

    current.total += row.amount;
    report.set(row.teacher_id, current);
  }

  return Array.from(report.values()).sort((a, b) => b.total - a.total);
}

export async function getAdminFinancialReportDetails() {
  const supabase = await createClient();
  const [orders, courses, coupons] = await Promise.all([
    getAdminOrders("completed"),
    getAdminCourses(),
    getAdminCouponReportRows(supabase),
  ]);

  const salesByDate = new Map<string, number>();

  for (const order of orders) {
    const orderTotal = getOrderItemsTotal(order);

    if (orderTotal === 0) {
      continue;
    }

    const date = new Date(order.completed_at ?? order.created_at)
      .toISOString()
      .slice(0, 10);
    salesByDate.set(date, (salesByDate.get(date) ?? 0) + orderTotal);
  }

  const coursesById = new Map(courses.map((course) => [course.id, course]));
  const topCourseStats = new Map<
    string,
    { enrollments: number; revenue: number }
  >();

  for (const order of orders) {
    for (const item of order.order_items) {
      const current = topCourseStats.get(item.course_id) ?? {
        enrollments: 0,
        revenue: 0,
      };
      current.enrollments += 1;
      current.revenue += item.price_at_purchase;
      topCourseStats.set(item.course_id, current);
    }
  }

  return {
    salesByDate: Array.from(salesByDate.entries()).map(([label, total]) => ({
      label,
      total,
    })),
    topCourses: Array.from(topCourseStats.entries())
      .map(([courseId, stats]) => {
        const course = coursesById.get(courseId);

        return {
          id: courseId,
          title: course?.title ?? "كورس غير معروف",
          teacherName: course?.teacher?.profile?.full_name ?? "مدرس غير معروف",
          ...stats,
        };
      })
      .sort((a, b) => b.enrollments - a.enrollments)
      .slice(0, 10),
    coupons: coupons
      .map((coupon) => ({
        id: coupon.id,
        code: coupon.code,
        usedCount: coupon.used_count,
        discountValue: coupon.discount_value,
        discountType: coupon.discount_type,
      }))
      .sort((a, b) => b.usedCount - a.usedCount),
  };
}

async function getAdminCouponReportRows(
  supabase: SupabaseServerClient,
): Promise<
  Pick<
    CouponRow,
    "id" | "code" | "used_count" | "discount_value" | "discount_type"
  >[]
> {
  const coupons: Pick<
    CouponRow,
    "id" | "code" | "used_count" | "discount_value" | "discount_type"
  >[] = [];

  for (let offset = 0; ; offset += ADMIN_PAGE_SIZE) {
    const { data, error } = await supabase
      .from("coupons")
      .select("id, code, used_count, discount_value, discount_type")
      .order("created_at", { ascending: true })
      .range(offset, offset + ADMIN_PAGE_SIZE - 1);

    if (error) {
      logAdminError("coupon-report", error.message);
      break;
    }

    coupons.push(...(data ?? []));

    if ((data ?? []).length < ADMIN_PAGE_SIZE) {
      break;
    }
  }

  return coupons;
}

export async function getAdminReviews() {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("reviews")
    .select(
      "id, rating, comment, created_at, student:students(profile:profiles(full_name)), course:courses(title, teacher:teachers(profile:profiles(full_name)))",
    )
    .order("created_at", { ascending: false });

  if (error) {
    logAdminError("reviews", error.message);
    return [];
  }

  return (data ?? []) as AdminReview[];
}
