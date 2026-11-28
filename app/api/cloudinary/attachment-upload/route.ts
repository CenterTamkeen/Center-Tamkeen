import { NextResponse } from "next/server";

import { createRawAttachmentUploadCredentials } from "@/lib/cloudinary";
import { createClient } from "@/lib/supabase/server";
import { MAX_LESSON_ATTACHMENT_SIZE } from "@/lib/teacher/attachment-constants";

export async function POST(request: Request) {
  let body: { courseId?: unknown; fileName?: unknown; fileSize?: unknown };

  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      { error: "بيانات الرفع غير صحيحة." },
      { status: 400 },
    );
  }

  if (
    typeof body.courseId !== "string" ||
    typeof body.fileName !== "string" ||
    typeof body.fileSize !== "number" ||
    !Number.isSafeInteger(body.fileSize) ||
    body.fileSize <= 0 ||
    body.fileSize > MAX_LESSON_ATTACHMENT_SIZE
  ) {
    return NextResponse.json(
      { error: "المرفق يجب ألا يتجاوز 100 ميجابايت." },
      { status: 400 },
    );
  }

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json(
      { error: "سجل الدخول وحاول مرة أخرى." },
      { status: 401 },
    );
  }

  const { data: profile } = await supabase
    .from("profiles")
    .select("role")
    .eq("id", user.id)
    .maybeSingle();

  if (profile?.role !== "teacher") {
    return NextResponse.json(
      { error: "رفع المرفقات متاح للمدرس فقط." },
      { status: 403 },
    );
  }

  const { data: teacher } = await supabase
    .from("teachers")
    .select("id")
    .eq("profile_id", user.id)
    .maybeSingle();

  if (!teacher) {
    return NextResponse.json(
      { error: "ملف المدرس غير موجود." },
      { status: 403 },
    );
  }

  const { data: course } = await supabase
    .from("courses")
    .select("id")
    .eq("id", body.courseId)
    .eq("teacher_id", teacher.id)
    .maybeSingle();

  if (!course) {
    return NextResponse.json(
      { error: "الكورس غير موجود أو ليس من كورساتك." },
      { status: 404 },
    );
  }

  try {
    const credentials = await createRawAttachmentUploadCredentials({
      teacherId: teacher.id,
      courseId: course.id,
      fileName: body.fileName,
    });

    return NextResponse.json(credentials, {
      headers: { "Cache-Control": "no-store" },
    });
  } catch {
    return NextResponse.json(
      { error: "نوع الملف غير مدعوم." },
      { status: 400 },
    );
  }
}
