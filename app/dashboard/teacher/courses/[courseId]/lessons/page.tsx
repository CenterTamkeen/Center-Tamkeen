import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { LessonQrRoster } from "@/components/dashboard/lesson-qr-roster";
import { CurriculumSourceEditor } from "@/components/teacher/curriculum-source-editor";
import { LessonManager } from "@/components/teacher/lesson-manager";
import { assistantsEnabled } from "@/lib/assistant/config";
import { requireRole } from "@/lib/auth/roles";
import {
  getCurrentTeacher,
  getTeacherCourses,
  getTeacherLessons,
} from "@/lib/teacher/data";

type LessonsPageProps = {
  params: Promise<{ courseId: string }>;
  searchParams: Promise<{ qrLesson?: string | string[] }>;
};

export const metadata: Metadata = {
  title: "حصص الكورس",
};

export default async function CourseLessonsPage({
  params,
  searchParams,
}: LessonsPageProps) {
  const [{ courseId }, { qrLesson }] = await Promise.all([
    params,
    searchParams,
  ]);
  const { profile } = await requireRole(
    "teacher",
    "/dashboard/teacher/courses",
  );
  const teacher = await getCurrentTeacher(profile.id);

  if (!teacher) {
    notFound();
  }

  const [{ course, lessons, folders }, courses] = await Promise.all([
    getTeacherLessons(teacher.id, courseId),
    getTeacherCourses(teacher.id),
  ]);

  if (!course) {
    notFound();
  }

  const rosterLesson = lessons.find((lesson) => lesson.id === qrLesson);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="eyebrow">إدارة الحصص</p>
          <h2 className="text-xl font-black">{course.title}</h2>
        </div>
        <Link href="/dashboard/teacher/courses" className="btn-secondary">
          رجوع للكورسات
        </Link>
      </div>
      {lessons.length ? (
        <form
          action="#qr-roster"
          className="glass-panel-strong flex flex-wrap items-end gap-2 rounded-2xl p-4 sm:p-5"
        >
          <label className="min-w-0 flex-1 basis-52 space-y-2 text-sm font-bold">
            <span>كشف تفعيل الحصص بالـ QR</span>
            <select
              name="qrLesson"
              defaultValue={rosterLesson?.id ?? ""}
              required
              className="field"
            >
              <option disabled value="">
                اختار الحصة
              </option>
              {lessons.map((lesson) => (
                <option key={lesson.id} value={lesson.id}>
                  {lesson.title}
                </option>
              ))}
            </select>
          </label>
          <button className="btn-secondary">اعرض كشف الطلاب</button>
        </form>
      ) : null}
      {rosterLesson ? (
        <LessonQrRoster
          lessonId={rosterLesson.id}
          lessonTitle={rosterLesson.title}
        />
      ) : null}
      {assistantsEnabled() && (
        <CurriculumSourceEditor
          courseId={course.id}
          lessons={lessons.map(({ id, title }) => ({ id, title }))}
        />
      )}
      <LessonManager
        courseId={course.id}
        courseThumbnailUrl={course.thumbnail_url}
        lessons={lessons}
        folders={folders}
        courses={courses.map((item) => ({ id: item.id, title: item.title }))}
      />
    </div>
  );
}
