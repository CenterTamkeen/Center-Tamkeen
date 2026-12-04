import { NextResponse } from "next/server";
import { z } from "zod";

import {
  buildExportSheets,
  buildTeacherStudentsSheet,
} from "@/lib/admin/export-data";
import {
  exportDatasetKeys,
  isExportDatasetKey,
} from "@/lib/admin/export-datasets";
import { buildExportWorkbook } from "@/lib/admin/export-workbook";
import { createClient } from "@/lib/supabase/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 120;

const XLSX_CONTENT_TYPE =
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";

function parseDatasets(value: string | null) {
  if (!value) {
    return [...exportDatasetKeys];
  }

  const requested = value
    .split(",")
    .map((key) => key.trim())
    .filter(isExportDatasetKey);

  return [...new Set(requested)];
}

export async function GET(request: Request) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json(
      { error: "لازم تسجل دخول الأول." },
      { status: 401 },
    );
  }

  const { data: profile } = await supabase
    .from("profiles")
    .select("role")
    .eq("id", user.id)
    .maybeSingle();

  if (profile?.role !== "admin") {
    return NextResponse.json(
      { error: "الصفحة دي للأدمن بس." },
      { status: 403 },
    );
  }

  const params = new URL(request.url).searchParams;
  const teacherId = params.get("teacherId");

  try {
    const date = new Date().toISOString().slice(0, 10);
    let workbook: Awaited<ReturnType<typeof buildExportWorkbook>>;
    let filename: string;

    if (teacherId !== null) {
      if (!z.guid().safeParse(teacherId).success) {
        return NextResponse.json(
          { error: "اختار مدرس صحيح." },
          { status: 400 },
        );
      }

      const { data: teacher, error } = await supabase
        .from("teachers")
        .select("slug, subject, profile:profiles(full_name)")
        .eq("id", teacherId)
        .maybeSingle();

      if (error) throw error;
      if (!teacher) {
        return NextResponse.json(
          { error: "المدرس غير موجود." },
          { status: 404 },
        );
      }

      const sheet = await buildTeacherStudentsSheet(
        teacherId,
        teacher.profile?.full_name ?? teacher.subject,
      );
      workbook = await buildExportWorkbook([sheet], { includeSummary: false });
      const slug = teacher.slug.replace(/[^a-zA-Z0-9_-]/g, "") || teacherId;
      filename = `tamkeen-students-${slug}-${date}.xlsx`;
    } else {
      const datasets = parseDatasets(params.get("datasets"));
      if (datasets.length === 0) {
        return NextResponse.json(
          { error: "اختار على الأقل جدول واحد للتصدير." },
          { status: 400 },
        );
      }

      const sheets = await buildExportSheets(datasets);
      workbook = await buildExportWorkbook(sheets);
      filename = `tamkeen-data-${date}.xlsx`;
    }

    return new NextResponse(workbook as ArrayBuffer, {
      headers: {
        "Content-Type": XLSX_CONTENT_TYPE,
        "Content-Disposition": `attachment; filename="${filename}"`,
        "Cache-Control": "no-store",
      },
    });
  } catch (error) {
    console.error("[admin:export]", error);

    return NextResponse.json(
      { error: "حصلت مشكلة وإحنا بنجهز الملف. جرب تاني." },
      { status: 500 },
    );
  }
}
