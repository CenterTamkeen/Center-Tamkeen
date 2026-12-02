"use client";

import Link from "next/link";
import { useEffect, useId, useRef, useState, type FormEvent } from "react";

import {
  assistantQuestionLimit,
  type AssistantCourseOption,
  type AssistantMode,
  type AssistantPageContext,
  type AssistantReply,
} from "@/lib/assistant/contracts";

import styles from "./student-assistant.module.css";

type Exchange = { question: string; reply: AssistantReply };

const prompts = {
  support: [
    "ليه الكورس مش ظاهر عندي؟",
    "الفيديو مش بيفتح، أعمل إيه؟",
    "إزاي أفعّل الكورس؟",
  ],
  curriculum: [
    "ممكن تشرحلي الفكرة الأساسية في الدرس؟",
    "إزاي أطبّق اللي اتشرح في الدرس؟",
  ],
};

export function StudentAssistantChat({
  mode,
  courses,
  initialCourse,
  initialLesson,
  context,
  compact = false,
}: {
  mode: AssistantMode;
  courses: AssistantCourseOption[];
  initialCourse: string;
  initialLesson?: string;
  context?: AssistantPageContext;
  compact?: boolean;
}) {
  const id = useId();
  const [courseId, setCourseId] = useState(initialCourse);
  const lessonId = courseId === initialCourse ? initialLesson : undefined;
  const [draft, setDraft] = useState("");
  const [thread, setThread] = useState<Exchange[]>([]);
  const [error, setError] = useState("");
  const [pendingQuestion, setPendingQuestion] = useState("");
  const transcript = useRef<HTMLDivElement>(null);
  const questionInput = useRef<HTMLTextAreaElement>(null);
  const isCurriculum = mode === "curriculum";
  const needsCourse = isCurriculum && !courseId;
  const isPending = Boolean(pendingQuestion);

  useEffect(() => {
    if (transcript.current)
      transcript.current.scrollTop = transcript.current.scrollHeight;
  }, [thread, pendingQuestion]);

  async function sendQuestion(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const question = draft.trim();
    if (!question || isPending || needsCourse) return;

    setError("");
    setPendingQuestion(question);
    setDraft("");
    try {
      const response = await fetch("/api/student-assistant", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mode,
          courseId: courseId || undefined,
          lessonId,
          context: initialCourse === courseId ? context : undefined,
          questions: [
            ...thread.slice(-2).map((exchange) => exchange.question),
            question,
          ],
        }),
      });
      const data = await response.json();
      if (!response.ok) {
        setError(data.error ?? "حصلت مشكلة أثناء الإرسال.");
        setDraft(question);
        return;
      }
      setThread((current) => [...current, { question, reply: data }]);
    } catch {
      setError("الاتصال انقطع. جرّب تبعت السؤال مرة تانية.");
      setDraft(question);
    } finally {
      setPendingQuestion("");
    }
  }

  return (
    <section
      className={`${styles.messageIn} ${compact ? "bg-surface" : "border-border bg-surface overflow-hidden rounded-3xl border"}`}
    >
      <div
        className={`border-border flex flex-wrap items-center justify-between gap-3 border-b px-4 py-3 ${compact ? "" : "sm:px-6"}`}
      >
        <label
          className="flex min-w-0 flex-wrap items-center gap-2 font-bold"
          htmlFor={`${id}-course`}
        >
          الكورس
          <select
            id={`${id}-course`}
            value={courseId}
            disabled={isPending}
            onChange={(event) => {
              setCourseId(event.target.value);
              setThread([]);
              setError("");
            }}
            className="border-border bg-background focus-visible:outline-primary max-w-full rounded-xl border px-3 py-2 text-sm font-medium focus-visible:outline-2 sm:max-w-sm"
          >
            <option value="">
              {isCurriculum ? "اختار كورس من اشتراكاتك" : "مساعدة عامة"}
            </option>
            {courses.map((course) => (
              <option key={course.id} value={course.id}>
                {course.title}
              </option>
            ))}
          </select>
        </label>
        {!isCurriculum && !compact && (
          <Link
            href="/contact"
            className="text-primary-700 text-sm font-bold underline-offset-4 hover:underline"
          >
            كلم فريق الدعم
          </Link>
        )}
      </div>

      <div
        ref={transcript}
        role="log"
        aria-label="المحادثة"
        className={`bg-background/65 space-y-4 overflow-y-auto px-4 py-4 ${compact ? "max-h-[34dvh] min-h-32" : "max-h-[52vh] min-h-56 sm:px-6"}`}
      >
        {!thread.length && !isPending && (
          <div className="max-w-2xl">
            <h2 className="text-lg font-black">
              {isCurriculum
                ? "محتاج تفهم جزء من حصة؟"
                : "إيه المشكلة اللي قابلتك؟"}
            </h2>
            <p className="text-foreground/75 mt-1 text-sm leading-7">
              {isCurriculum
                ? courses.length
                  ? "اختار الكورس واذكر اسم الدرس أو الموضوع عشان تلاقي الشرح ومصدره."
                  : "اشترك في كورس عشان تسأل المساعد عن الدروس المتاحة فيه."
                : "اختار الكورس لو المشكلة في التفعيل أو المشاهدات، واكتب تفاصيلها هنا."}
            </p>
            {!needsCourse && (
              <div className="mt-4 flex flex-wrap gap-2">
                {prompts[mode].map((prompt) => (
                  <button
                    key={prompt}
                    type="button"
                    onClick={() => {
                      setDraft(prompt);
                      questionInput.current?.focus();
                    }}
                    className="border-border bg-surface text-primary-700 hover:bg-primary-50 focus-visible:outline-primary rounded-xl border px-3 py-2 text-sm font-semibold focus-visible:outline-2"
                  >
                    {prompt}
                  </button>
                ))}
              </div>
            )}
          </div>
        )}
        {thread.map(({ question, reply }, index) => (
          <div key={index} className="space-y-3">
            <p className="bg-primary-700 dark:bg-primary-100 ms-auto w-fit max-w-[88%] rounded-2xl rounded-bl-sm px-4 py-2.5 text-sm leading-7 break-words whitespace-pre-wrap text-white dark:text-white">
              <span className="sr-only">سؤالك</span>
              {question}
            </p>
            <div
              className={`${styles.messageIn} border-border bg-surface max-w-2xl rounded-2xl rounded-br-sm border p-4`}
            >
              <p className="text-primary-700 mb-1 text-xs font-bold">
                مساعد تمكين
              </p>
              {reply.accountStatus && (
                <p className="bg-primary-50 mb-3 rounded-xl px-3 py-2 text-sm leading-7">
                  <strong className="block">حالة الكورس في حسابك</strong>
                  {reply.accountStatus}
                </p>
              )}
              <p
                dir="auto"
                className="text-sm leading-7 break-words whitespace-pre-wrap"
              >
                {reply.answer}
              </p>
              {!!reply.links?.length && (
                <div className="mt-3 flex flex-wrap gap-2">
                  {reply.links.map((link) => (
                    <Link
                      key={link.href}
                      href={link.href}
                      className="border-border text-primary-700 hover:bg-primary-50 focus-visible:outline-primary rounded-lg border px-2.5 py-1.5 text-sm font-bold focus-visible:outline-2"
                    >
                      {isCurriculum ? `المصدر · ${link.label}` : link.label}
                    </Link>
                  ))}
                </div>
              )}
            </div>
          </div>
        ))}
        {isPending && (
          <div className="space-y-3">
            <p className="bg-primary-700 dark:bg-primary-100 ms-auto w-fit max-w-[88%] rounded-2xl rounded-bl-sm px-4 py-2.5 text-sm leading-7 break-words whitespace-pre-wrap text-white">
              {pendingQuestion}
            </p>
            <p
              className="text-primary-700 flex items-center gap-2 text-sm font-bold"
              role="status"
            >
              {isCurriculum ? "بيدوّر في محتوى الكورس" : "بيراجع سؤالك"}
              <span aria-hidden="true" className="flex gap-1">
                {[0, 1, 2].map((dot) => (
                  <span
                    key={dot}
                    className={`${styles.thinkingDot} size-1.5 rounded-full bg-current opacity-60`}
                  />
                ))}
              </span>
            </p>
          </div>
        )}
      </div>

      <form
        onSubmit={sendQuestion}
        className="border-border border-t p-4 sm:p-5"
      >
        <label className="sr-only" htmlFor={`${id}-question`}>
          سؤالك
        </label>
        <div className="flex items-end gap-2 sm:gap-3">
          <textarea
            ref={questionInput}
            id={`${id}-question`}
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
            placeholder={needsCourse ? "اختار الكورس الأول" : "اكتب سؤالك هنا…"}
            maxLength={assistantQuestionLimit}
            disabled={needsCourse || isPending}
            rows={2}
            className="border-border bg-background focus-visible:outline-primary min-w-0 flex-1 resize-y rounded-xl border px-3 py-2 text-sm leading-6 focus-visible:outline-2 disabled:opacity-60"
          />
          <button
            type="submit"
            disabled={needsCourse || isPending || !draft.trim()}
            className="btn-primary shrink-0 px-4 py-2.5 text-sm disabled:cursor-not-allowed disabled:opacity-50"
          >
            إرسال
          </button>
        </div>
        {!isCurriculum && (
          <p className="text-foreground/65 mt-2 text-xs">
            خلي أكواد التفعيل وكلمات المرور خارج المحادثة.
          </p>
        )}
        {error && (
          <p role="alert" className="text-danger mt-2 text-sm font-semibold">
            {error}
          </p>
        )}
      </form>
    </section>
  );
}
