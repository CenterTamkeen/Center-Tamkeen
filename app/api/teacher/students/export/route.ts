import { NextResponse } from "next/server";
import { z } from "zod";

import { buildExportWorkbook } from "@/lib/admin/export-workbook";
import { getCurrentUserProfile } from "@/lib/auth/roles";
import { getCurrentTeacher, getTeacherStudents } from "@/lib/teacher/data";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 120;

const dateFormatter = new Intl.DateTimeFormat("ar-EG", {
  dateStyle: "short",
  timeZone: "Africa/Cairo",
});

export async function GET(request: Request) {
  const session = await getCurrentUserProfile();

  if (!session) {
    return NextResponse.json(
      { error: "لازم تسجل دخول الأول." },
      { status: 401 },
    );
  }
  if (session.profile.role !== "teacher") {
    return NextResponse.json(
      { error: "التصدير ده للمدرسين بس." },
      { status: 403 },
    );
  }

  const courseId = new URL(request.url).searchParams.get("courseId");
  if (courseId !== null && !z.guid().safeParse(courseId).success) {
    return NextResponse.json({ error: "اختار كورس صحيح." }, { status: 400 });
  }

  try {
    const teacher = await getCurrentTeacher(session.profile.id);
    if (!teacher) {
      return NextResponse.json(
        { error: "حساب المدرس غير موجود." },
        { status: 404 },
      );
    }

    const students = await getTeacherStudents(teacher.id, {
      courseId: courseId ?? undefined,
      strict: true,
    });
    const workbook = await buildExportWorkbook(
      [
        {
          key: "students",
          name: "طلاب الكورسات",
          columns: [
            { header: "الاسم الكامل", width: 30 },
            { header: "رقم الطالب", width: 18 },
            { header: "المدرسة", width: 28 },
            { header: "الكورسات وتواريخ الاشتراك", width: 64, wrapText: true },
            { header: "الحالة", width: 12 },
            { header: "سبب الحظر", width: 26 },
          ],
          rows: students.map((student) => {
            const block = student.student_blocks.find(
              ({ reason }) => reason !== "__global_placeholder__",
            );

            return [
              student.profile?.full_name ?? "",
              student.student_phone,
              student.school_name,
              student.enrollments
                .map(
                  ({ course, enrolled_at }) =>
                    `${course?.title ?? "كورس غير معروف"} (${dateFormatter.format(new Date(enrolled_at))})`,
                )
                .join("\n"),
              block ? "محظور" : "نشط",
              block?.reason ?? "",
            ];
          }),
        },
      ],
      { includeSummary: false },
    );
    const date = new Date().toISOString().slice(0, 10);

    return new NextResponse(workbook as ArrayBuffer, {
      headers: {
        "Content-Type":
          "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "Content-Disposition": `attachment; filename="tamkeen-students-${date}.xlsx"`,
        "Cache-Control": "no-store",
      },
    });
  } catch (error) {
    console.error("[teacher:students:export]", error);
    return NextResponse.json(
      { error: "حصلت مشكلة وإحنا بنجهز الملف. جرب تاني." },
      { status: 500 },
    );
  }
}
