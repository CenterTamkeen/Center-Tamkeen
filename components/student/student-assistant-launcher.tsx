"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useId, useRef, useState, useSyncExternalStore } from "react";

import { StudentAssistantChat } from "@/components/student/student-assistant-chat";
import {
  readAssistantPlayback,
  subscribeToAssistantPlayback,
} from "@/components/student/assistant-playback-context";
import { AssistantRobotIcon } from "@/components/ui/icons";
import {
  assistantPageLabels,
  assistantPlaybackLabels,
  type AssistantCourseContext,
  type AssistantCourseOptions,
  type AssistantMode,
  type AssistantPage,
} from "@/lib/assistant/contracts";

import styles from "./student-assistant.module.css";

const assistantHref = "/dashboard/student/assistant";

function pageFromPath(pathname: string): AssistantPage {
  if (pathname === "/") return "home";
  if (pathname === "/activate-code") return "activation";
  if (pathname === "/profile") return "profile";
  if (pathname.startsWith("/dashboard/student")) return "dashboard";
  if (pathname === "/courses" || pathname.startsWith("/teachers"))
    return "catalog";
  return "other";
}

export function StudentAssistantLauncher({
  courseContext,
  guest = false,
}: {
  courseContext?: AssistantCourseContext;
  guest?: boolean;
}) {
  const pathname = usePathname();
  if (pathname === assistantHref) return null;

  return (
    <AssistantDock
      key={`${pathname}:${guest}:${courseContext?.course.id ?? ""}:${courseContext?.lesson?.id ?? ""}`}
      page={
        courseContext?.lesson
          ? "lesson"
          : courseContext
            ? "course"
            : pageFromPath(pathname)
      }
      courseContext={courseContext}
      guest={guest}
    />
  );
}

function AssistantDock({
  page,
  courseContext,
  guest,
}: {
  page: AssistantPage;
  courseContext?: AssistantCourseContext;
  guest: boolean;
}) {
  const id = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  const [open, setOpen] = useState(false);
  const [openedOnce, setOpenedOnce] = useState(false);
  const [mode, setMode] = useState<AssistantMode>("support");
  const [options, setOptions] = useState<AssistantCourseOptions | null>(null);
  const [error, setError] = useState("");
  const courseId = courseContext?.course.id;
  const lessonId = courseContext?.lesson?.id;
  const playback = useSyncExternalStore(
    subscribeToAssistantPlayback,
    () => readAssistantPlayback(lessonId),
    () => undefined,
  );

  async function loadOptions() {
    setError("");
    try {
      const query = courseId ? `?courseId=${encodeURIComponent(courseId)}` : "";
      const response = await fetch(`/api/student-assistant${query}`, {
        cache: "no-store",
      });
      const result = await response.json();
      if (!response.ok) {
        setError(result.error ?? "تعذّر تحميل المساعد.");
        return;
      }
      setOptions(result);
    } catch {
      setError("الاتصال انقطع. حاول مرة تانية.");
    }
  }

  const courses = options?.[mode] ?? [];
  const initialCourse =
    courses.find((course) => course.id === courseId)?.id ??
    (mode === "curriculum" && courses.length === 1 ? courses[0].id : "");
  const params = new URLSearchParams({ mode });
  if (initialCourse) params.set("course", initialCourse);
  if (initialCourse && initialCourse === courseId && lessonId)
    params.set("lesson", lessonId);

  return (
    <>
      <button
        type="button"
        aria-label="افتح مساعد تمكين"
        aria-haspopup="dialog"
        aria-controls={id}
        aria-expanded={open}
        data-guest={guest}
        data-guest-hint={guest && !openedOnce ? true : undefined}
        onClick={() => {
          dialog.current?.showModal();
          setOpen(true);
          setOpenedOnce(true);
          if (!guest && !options && !open) void loadOptions();
        }}
        className={`${styles.launcher} fixed bottom-[max(1rem,env(safe-area-inset-bottom))] left-[max(1rem,env(safe-area-inset-left))] z-40 grid size-14 place-items-center rounded-full border border-white/25 bg-[#0b4b41] text-white shadow-[0_8px_25px_#083a3260] outline-offset-4 hover:bg-[#0e5f52] focus-visible:outline-2 focus-visible:outline-[#b58b00] sm:bottom-6 sm:left-6 sm:size-16`}
      >
        <AssistantRobotIcon className={`${styles.launcherIcon} size-8`} />
        <span
          aria-hidden="true"
          className={`${styles.hint} border-border bg-surface text-primary-700 rounded-full border px-3.5 py-2 text-sm font-black whitespace-nowrap shadow-[var(--shadow-card)]`}
        >
          {guest ? "محتاج مساعدة؟" : "مساعد تمكين"}
        </span>
      </button>
      <dialog
        ref={dialog}
        id={id}
        aria-labelledby={`${id}-title`}
        onClose={() => setOpen(false)}
        className={`${styles.dialog} border-border bg-surface text-foreground fixed inset-auto bottom-[max(.75rem,env(safe-area-inset-bottom))] left-[max(.75rem,env(safe-area-inset-left))] m-0 max-h-[calc(100dvh-1.5rem)] w-[min(26rem,calc(100%-1.5rem))] max-w-none overflow-x-hidden overflow-y-auto overscroll-contain rounded-3xl border shadow-[var(--shadow-card-hover)] backdrop:bg-[#071411]/35 sm:bottom-6 sm:left-6`}
      >
        <header className="sticky top-0 z-10 flex items-center gap-3 bg-[#0b4b41] px-4 py-3 text-white">
          <span className="grid size-10 shrink-0 place-items-center rounded-full border border-white/25 bg-white/10">
            <AssistantRobotIcon className="size-6" />
          </span>
          <div className="min-w-0 flex-1">
            <h2 id={`${id}-title`} className="text-base font-black">
              مساعد تمكين
            </h2>
            <p className="text-xs text-white/80">{assistantPageLabels[page]}</p>
          </div>
          <button
            type="button"
            aria-label="اقفل المساعد"
            onClick={() => dialog.current?.close()}
            className="grid size-9 shrink-0 place-items-center rounded-full border border-white/30 text-xl leading-none hover:bg-white/10 focus-visible:outline-2 focus-visible:outline-offset-2"
          >
            <span aria-hidden="true">×</span>
          </button>
        </header>
        {guest ? (
          <div className="space-y-4 p-4 sm:p-5">
            <p className="text-sm leading-7">
              سجّل دخول بحساب طالب عشان تسأل عن اشتراكك أو دروسك.
            </p>
            <div className="flex flex-wrap gap-2">
              <Link
                href={`/login?next=${encodeURIComponent(assistantHref)}`}
                className="btn-primary px-4 py-2 text-sm"
              >
                تسجيل الدخول
              </Link>
              <Link href="/contact" className="btn-secondary px-4 py-2 text-sm">
                تواصل مع الدعم
              </Link>
            </div>
          </div>
        ) : (
          <>
            <div className="border-border space-y-3 border-b px-4 py-3">
              {courseContext && (
                <div className="bg-primary-50 rounded-xl px-3 py-2 text-xs leading-6">
                  <p className="font-bold">{courseContext.course.title}</p>
                  {courseContext.lesson && <p>{courseContext.lesson.title}</p>}
                  {playback && (
                    <p className="text-primary-700 font-semibold">
                      {assistantPlaybackLabels[playback]}
                    </p>
                  )}
                </div>
              )}
              <div
                aria-label="نوع المساعدة"
                role="group"
                className="grid grid-cols-2 gap-2"
              >
                {(
                  [
                    ["support", "خدمة العملاء"],
                    ["curriculum", "اسأل عن المنهج"],
                  ] as const
                ).map(([value, label]) => (
                  <button
                    key={value}
                    type="button"
                    aria-pressed={mode === value}
                    onClick={() => setMode(value)}
                    className={`focus-visible:outline-primary rounded-xl border px-2 py-2 text-sm font-bold focus-visible:outline-2 motion-safe:transition-colors ${mode === value ? "border-primary bg-primary-50 text-primary-700" : "border-border hover:bg-primary-50"}`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>
            {options ? (
              <StudentAssistantChat
                key={mode}
                mode={mode}
                courses={courses}
                initialCourse={initialCourse}
                initialLesson={
                  initialCourse === courseId ? lessonId : undefined
                }
                context={
                  initialCourse === courseId || !courseId
                    ? { page, playback }
                    : undefined
                }
                compact
              />
            ) : error ? (
              <div className="p-4">
                <p role="alert" className="text-danger text-sm">
                  {error}
                </p>
                <button
                  type="button"
                  className="btn-secondary mt-2 px-3 py-2 text-sm"
                  onClick={() => void loadOptions()}
                >
                  حاول تاني
                </button>
              </div>
            ) : (
              <p className="p-4 text-sm" role="status">
                بيحمّل المساعد…
              </p>
            )}
            <footer className="border-border text-foreground/75 flex flex-wrap items-center justify-between gap-2 border-t px-4 py-3 text-xs">
              <span>سياق الصفحة بيتشارك وقت إرسال السؤال.</span>
              <Link
                href={`${assistantHref}?${params}`}
                className="text-primary-700 font-bold underline"
              >
                افتح الصفحة الكاملة
              </Link>
            </footer>
          </>
        )}
      </dialog>
    </>
  );
}
