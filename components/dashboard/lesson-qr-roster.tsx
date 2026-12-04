import { createClient } from "@/lib/supabase/server";
import type { Database } from "@/types/database";

type Redemption =
  Database["public"]["Functions"]["get_lesson_qr_redemptions"]["Returns"][number];

const PAGE_SIZE = 200;
const redemptionDate = new Intl.DateTimeFormat("ar-EG", {
  dateStyle: "medium",
  timeStyle: "short",
  timeZone: "Africa/Cairo",
});

async function getRedemptions(lessonId: string) {
  const supabase = await createClient();
  const rows: Redemption[] = [];

  for (let start = 0; ; start += PAGE_SIZE) {
    const { data, error } = await supabase
      .rpc("get_lesson_qr_redemptions", { lesson_uuid: lessonId })
      .order("redeemed_at", { ascending: false })
      .order("student_id")
      .range(start, start + PAGE_SIZE - 1);
    if (error) return null;

    rows.push(...data);
    if (data.length < PAGE_SIZE) return rows;
  }
}

export async function LessonQrRoster({
  lessonId,
  lessonTitle,
}: {
  lessonId: string;
  lessonTitle: string;
}) {
  const students = await getRedemptions(lessonId);

  return (
    <section
      id="qr-roster"
      className="glass-panel-strong scroll-mt-24 space-y-3 rounded-2xl p-4 sm:p-5"
    >
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h3 className="font-black">الطلاب اللي فعّلوا الحصة بالـ QR</h3>
          <p className="text-foreground/65 mt-1 text-sm">{lessonTitle}</p>
        </div>
        {students ? (
          <span className="chip">
            {students.length.toLocaleString("ar-EG")} طالب
          </span>
        ) : null}
      </div>
      {students === null ? (
        <p role="alert" className="text-danger text-sm">
          تعذّر تحميل الكشف. حدّث الصفحة وجرّب تاني.
        </p>
      ) : students.length === 0 ? (
        <p className="text-foreground/65 text-sm">
          لسه مفيش طالب فعّل الحصة بالـ QR.
        </p>
      ) : (
        <ul className="divide-y">
          {students.map((student) => (
            <li
              key={student.student_id}
              className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 py-3 text-sm"
            >
              <span className="font-bold">{student.student_name}</span>
              <time
                dateTime={student.redeemed_at}
                className="text-foreground/65"
              >
                {redemptionDate.format(new Date(student.redeemed_at))}
              </time>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
