"use server";

import { z } from "zod";

import { requireRole } from "@/lib/auth/roles";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";

type StudentEmailResult = { email: string | null } | { error: string } | null;

export async function getAdminStudentEmailAction(
  studentId: string,
): Promise<StudentEmailResult> {
  await requireRole("admin", "/dashboard/admin/students");

  if (!z.guid().safeParse(studentId).success) {
    return { error: "معرّف الطالب غير صحيح." };
  }

  const supabase = await createClient();
  const { data: student, error } = await supabase
    .from("students")
    .select("profile_id")
    .eq("id", studentId)
    .maybeSingle();

  if (error) return { error: "تعذر تحميل الإيميل. جرّب تاني." };
  if (!student) return { error: "الطالب غير موجود." };

  const admin = createAdminClient();
  const { data, error: authError } = await admin.auth.admin.getUserById(
    student.profile_id,
  );

  if (authError && authError.status !== 404) {
    return { error: "تعذر تحميل الإيميل. جرّب تاني." };
  }
  return { email: data?.user?.email ?? null };
}
