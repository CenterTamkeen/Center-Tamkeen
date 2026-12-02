import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { z } from "zod";

import { DashboardShell } from "@/components/dashboard/dashboard-shell";
import { ActivationCodeForm } from "@/components/site/activation-code-form";
import { StudentAssistantChat } from "@/components/student/student-assistant-chat";
import { assistantsEnabled } from "@/lib/assistant/config";
import { requireRole } from "@/lib/auth/roles";
import { getAssistantCourseOptions } from "@/lib/assistant/student-courses";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "مساعد تمكين" };

const baseHref = "/dashboard/student/assistant";

export default async function StudentAssistantPage({
  searchParams,
}: {
  searchParams: Promise<{ mode?: string; course?: string; lesson?: string }>;
}) {
  if (!assistantsEnabled()) notFound();

  const { profile } = await requireRole("student", baseHref);
  const query = await searchParams;
  const mode = query.mode === "curriculum" ? "curriculum" : "support";
  const targetCourse = z.uuid().safeParse(query.course).data;
  const targetLesson = z.uuid().safeParse(query.lesson).data;
  const supabase = await createClient();
  const { data: student } = await supabase
    .from("students")
    .select("id")
    .eq("profile_id", profile.id)
    .maybeSingle();
  const options = student
    ? await getAssistantCourseOptions(supabase, student.id, targetCourse)
    : { support: [], curriculum: [] };
  const courses = options[mode];
  const initialCourse =
    targetCourse && courses.some(({ id }) => id === targetCourse)
      ? targetCourse
      : mode === "curriculum" && courses.length === 1
        ? courses[0].id
        : "";
  const lesson =
    initialCourse && initialCourse === targetCourse ? targetLesson : undefined;
  const courseQuery = initialCourse
    ? `&course=${initialCourse}${lesson ? `&lesson=${lesson}` : ""}`
    : "";

  return (
    <DashboardShell title="مساعد تمكين" eyebrow="لوحة الطالب">
      <nav aria-label="اختيار المساعد" className="grid gap-2 sm:grid-cols-2">
        {(
          [
            {
              value: "support",
              title: "خدمة العملاء",
              description: "التفعيل والاشتراكات وتشغيل الحصص",
            },
            {
              value: "curriculum",
              title: "اسأل عن المنهج",
              description: "شرح من محتوى كورساتك مع روابط الدروس",
            },
          ] as const
        ).map((item) => (
          <Link
            key={item.value}
            href={`${baseHref}?mode=${item.value}${courseQuery}`}
            aria-current={mode === item.value ? "page" : undefined}
            className={`focus-visible:outline-primary rounded-2xl border px-4 py-3 focus-visible:outline-2 ${mode === item.value ? "border-primary bg-primary-50" : "border-border bg-surface hover:bg-primary-50"}`}
          >
            <strong className="text-primary-700 block">{item.title}</strong>
            <span className="text-foreground/75 text-sm">
              {item.description}
            </span>
          </Link>
        ))}
      </nav>
      <StudentAssistantChat
        key={`${mode}-${initialCourse}-${targetLesson ?? ""}`}
        mode={mode}
        courses={courses}
        initialCourse={initialCourse}
        initialLesson={lesson}
      />
      {mode === "support" && student && (
        <details className="border-border bg-surface rounded-2xl border px-4 py-3 sm:px-6">
          <summary className="text-primary-700 cursor-pointer font-bold">
            معاك كود تفعيل؟
          </summary>
          <ActivationCodeForm
            userRole="student"
            dashboardHref="/dashboard/student"
            embedded
          />
        </details>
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
