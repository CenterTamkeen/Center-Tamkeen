import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { z } from "zod";

import { DashboardShell } from "@/components/dashboard/dashboard-shell";
import { ActivationCodeForm } from "@/components/site/activation-code-form";
import { StudentAssistantSections } from "@/components/student/student-assistant-sections";
import { assistantsEnabled } from "@/lib/assistant/config";
import { assistantHref, assistantSections } from "@/lib/assistant/contracts";
import {
  assistantWelcome,
  getAssistantCourses,
} from "@/lib/assistant/student-courses";
import { requireRole } from "@/lib/auth/roles";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "مساعد تمكين" };

export default async function StudentAssistantPage({
  searchParams,
}: {
  searchParams: Promise<{ mode?: string; course?: string; lesson?: string }>;
}) {
  if (!assistantsEnabled()) notFound();

  const { profile } = await requireRole("student", assistantHref);
  const query = await searchParams;
  const section = z.enum(assistantSections).safeParse(query.mode).data;
  const targetCourse = z.uuid().safeParse(query.course).data;
  const targetLesson = z.uuid().safeParse(query.lesson).data;
  const supabase = await createClient();
  const { data: student, error } = await supabase
    .from("students")
    .select("id")
    .eq("profile_id", profile.id)
    .maybeSingle();
  if (error) throw error;
  const courses = student
    ? await getAssistantCourses(
        supabase,
        student.id,
        targetCourse,
        targetLesson,
      )
    : { support: [], curriculum: [], qrLesson: null };
  return (
    <DashboardShell title="مساعد تمكين" eyebrow="لوحة الطالب">
      {student ? (
        <StudentAssistantSections
          key={`${section ?? "support"}-${targetCourse ?? ""}-${targetLesson ?? ""}`}
          initialSection={section}
          welcome={assistantWelcome(profile.full_name, courses)}
          courseId={targetCourse}
          lessonId={targetLesson}
          context={{
            page: targetCourse
              ? targetLesson
                ? "lesson"
                : "course"
              : "dashboard",
          }}
          supportActions={
            <details className="border-border bg-surface mt-4 rounded-2xl border px-4 py-3 sm:px-6">
              <summary className="text-primary-700 cursor-pointer font-bold">
                معاك كود تفعيل؟
              </summary>
              <ActivationCodeForm
                userRole="student"
                dashboardHref="/dashboard/student"
                embedded
              />
            </details>
          }
        />
      ) : (
        <p
          className="border-border bg-surface rounded-2xl border p-4 text-sm"
          role="status"
        >
          ملف الطالب غير مكتمل. تواصل مع فريق تمكين عشان تقدر تستخدم المساعد.
        </p>
      )}
      <Link
        href="/dashboard/student"
        className="text-primary-700 inline-block text-sm font-bold underline-offset-4 hover:underline"
      >
        رجوع للوحة الطالب
      </Link>
    </DashboardShell>
  );
}
