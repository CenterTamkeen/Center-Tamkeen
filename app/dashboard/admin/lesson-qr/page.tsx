import type { Metadata } from "next";
import Image from "next/image";
import QRCode from "qrcode";

import { LessonQrRoster } from "@/components/dashboard/lesson-qr-roster";
import { getAdminCourses } from "@/lib/admin/data";
import { requireRole } from "@/lib/auth/roles";
import { absoluteUrl } from "@/lib/seo";
import { isQrUuid } from "@/lib/storefront/lesson-qr";
import { createAdminClient } from "@/lib/supabase/admin";

import {
  DeleteLessonQrForm,
  GenerateLessonQrForm,
  PrintLessonQrButton,
} from "./controls";
import { lessonQrGenerationIssues } from "./eligibility";
import styles from "./print.module.css";

export const metadata: Metadata = { title: "QR الحصص" };

export default async function AdminLessonQrPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  await requireRole("admin", "/dashboard/admin/lesson-qr");
  const [params, courses] = await Promise.all([
    searchParams,
    getAdminCourses(),
  ]);
  const course = courses.find(({ id }) => id === params.course);
  const admin = createAdminClient();
  const { data: lessons, error: lessonError } = course
    ? await admin
        .from("lessons")
        .select("id, title, is_free_preview, bunny_video_id, youtube_video_id")
        .eq("course_id", course.id)
        .order("order_index")
        .order("id")
    : { data: null, error: null };
  const lesson = lessons?.find(({ id }) => id === params.lesson);
  const generationIssues = course
    ? lessonQrGenerationIssues(course, lesson)
    : [];
  const canGenerate = Boolean(lesson) && generationIssues.length === 0;
  const { data: batches, error: batchError } = lesson
    ? await admin
        .from("lesson_qr_batches")
        .select("id, created_at")
        .eq("lesson_id", lesson.id)
        .order("created_at", { ascending: false })
        .order("id", { ascending: false })
        .limit(100)
    : { data: null, error: null };
  const batchId = isQrUuid(params.batch) ? params.batch : batches?.[0]?.id;
  const { data: codes, error: codeError } =
    lesson && batchId
      ? await admin
          .from("lesson_qr_codes")
          .select("token, position, used_at")
          .eq("lesson_id", lesson.id)
          .eq("batch_id", batchId)
          .order("position")
      : { data: null, error: null };
  const cards = await Promise.all(
    (codes ?? []).map(async (code) => ({
      ...code,
      image:
        code.used_at || !canGenerate
          ? null
          : await QRCode.toDataURL(absoluteUrl(`/lesson-qr/${code.token}`), {
              scale: 8,
              margin: 4,
              errorCorrectionLevel: "M",
            }),
    })),
  );
  const availableCount = cards.filter((card) => !card.used_at).length;
  const batchDate = new Intl.DateTimeFormat("ar-EG", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "Africa/Cairo",
  });

  return (
    <div className="space-y-5">
      <h1 className="text-xl font-black">أكواد QR للحصص</h1>
      <div className="glass-panel-strong space-y-4 rounded-2xl p-4 sm:p-5">
        <form className="flex flex-wrap items-end gap-2">
          <label className="min-w-0 flex-1 basis-52 space-y-2 text-sm font-bold">
            <span>الكورس</span>
            <select
              name="course"
              defaultValue={course?.id ?? ""}
              required
              className="field"
            >
              <option value="" disabled>
                اختار الكورس
              </option>
              {courses.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.title}
                  {item.teacher?.profile?.full_name
                    ? ` · ${item.teacher.profile.full_name}`
                    : ""}
                </option>
              ))}
            </select>
          </label>
          <button className="btn-secondary">اعرض الحصص</button>
        </form>

        {course && lessons?.length ? (
          <form key={course.id} className="flex flex-wrap items-end gap-2">
            <input type="hidden" name="course" value={course.id} />
            <label className="min-w-0 flex-1 basis-52 space-y-2 text-sm font-bold">
              <span>الحصة</span>
              <select
                name="lesson"
                defaultValue={lesson?.id ?? ""}
                required
                className="field"
              >
                <option value="" disabled>
                  اختار الحصة
                </option>
                {lessons.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.title}
                  </option>
                ))}
              </select>
            </label>
            <button className="btn-secondary">اختار الحصة</button>
          </form>
        ) : course && !lessonError ? (
          <p className="text-foreground/65 text-sm">
            مفيش حصص في الكورس ده لسه.
          </p>
        ) : null}

        {generationIssues.length ? (
          <section
            aria-labelledby="qr-unavailable-heading"
            className="border-danger/30 bg-danger/5 space-y-2 rounded-xl border p-3 sm:p-4"
          >
            <h2
              id="qr-unavailable-heading"
              className="text-danger text-sm font-black"
            >
              توليد أكواد QR متوقف
            </h2>
            <ul className="text-foreground/80 list-disc space-y-1 ps-5 text-sm">
              {generationIssues.map((issue) => (
                <li key={issue}>{issue}</li>
              ))}
            </ul>
          </section>
        ) : lesson ? (
          <GenerateLessonQrForm key={lesson.id} lessonId={lesson.id} />
        ) : null}
        {lessonError || batchError || codeError ? (
          <p role="alert" className="text-danger text-sm">
            تعذّر تحميل بيانات الحصص أو الأكواد. حدّث الصفحة وجرّب تاني.
          </p>
        ) : null}
      </div>

      {course && lesson && batches?.length ? (
        <section className="glass-panel-strong space-y-4 rounded-2xl p-4 sm:p-5">
          <form className="flex flex-wrap items-end gap-2">
            <input type="hidden" name="course" value={course.id} />
            <input type="hidden" name="lesson" value={lesson.id} />
            <label className="min-w-0 flex-1 basis-52 space-y-2 text-sm font-bold">
              <span>دفعات الحصة</span>
              <select
                key={batchId}
                name="batch"
                defaultValue={batchId}
                className="field"
              >
                {batches.map((batch) => (
                  <option key={batch.id} value={batch.id}>
                    {batchDate.format(new Date(batch.created_at))} ·{" "}
                    {batch.id.slice(0, 8)}
                  </option>
                ))}
              </select>
            </label>
            <button className="btn-secondary">اعرض الدفعة</button>
          </form>
          {cards.length ? (
            <>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-sm font-bold">
                  {availableCount.toLocaleString("ar-EG")} متاح ·{" "}
                  {(cards.length - availableCount).toLocaleString("ar-EG")}{" "}
                  مستخدم
                </p>
                {canGenerate && availableCount ? <PrintLessonQrButton /> : null}
              </div>
              <ul
                className={`${styles.sheet} grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-4`}
              >
                {cards.map(({ token, position, image, used_at }) => (
                  <li
                    key={token}
                    className={`${styles.card} ${image ? "" : styles.used} flex min-w-0 flex-col items-center gap-2 rounded-xl border p-3 text-center`}
                  >
                    {image ? (
                      <Image
                        src={image}
                        alt={`QR تفعيل ${lesson.title}`}
                        width={160}
                        height={160}
                        unoptimized
                        className="h-auto w-full max-w-40"
                      />
                    ) : (
                      <p className="text-foreground/65 py-4 text-sm font-bold">
                        {used_at ? "الكود مستخدم" : "التوزيع متوقف"}
                      </p>
                    )}
                    <p className="text-sm font-bold break-words">
                      {lesson.title}
                    </p>
                    <p className="text-sm">
                      {position.toLocaleString("ar-EG")}
                    </p>
                    {!used_at && batchId ? (
                      <div
                        className={`${styles.actions} flex flex-wrap justify-center gap-2`}
                      >
                        {image ? (
                          <a
                            href={image}
                            download={`lesson-qr-${batchId.slice(0, 8)}-${position}.png`}
                            className="btn-secondary px-3 py-1.5 text-sm"
                          >
                            نزّل الصورة
                          </a>
                        ) : null}
                        <DeleteLessonQrForm
                          batchId={batchId}
                          position={position}
                        />
                      </div>
                    ) : null}
                  </li>
                ))}
              </ul>
            </>
          ) : !codeError ? (
            <p className="text-sm">
              {batches.some(({ id }) => id === batchId)
                ? "مفيش أكواد متبقية في الدفعة دي."
                : "الدفعة دي مش موجودة للحصة."}
            </p>
          ) : null}
        </section>
      ) : lesson && !batchError ? (
        <p className="text-foreground/65 text-sm">لسه مفيش أكواد للحصة دي.</p>
      ) : null}
      {lesson ? (
        <LessonQrRoster lessonId={lesson.id} lessonTitle={lesson.title} />
      ) : null}
    </div>
  );
}
