import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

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
};

export const metadata: Metadata = {
  title: "حصص الكورس",
};

export default async function CourseLessonsPage({ params }: LessonsPageProps) {
  const { courseId } = await params;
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
