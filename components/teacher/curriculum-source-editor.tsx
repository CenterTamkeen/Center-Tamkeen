"use client";

import { useState } from "react";

import { curriculumTextLimit } from "@/lib/assistant/contracts";
import {
  loadCurriculumSource,
  saveCurriculumSource,
} from "@/lib/assistant/teacher-actions";

export function CurriculumSourceEditor({
  courseId,
  lessons,
}: {
  courseId: string;
  lessons: { id: string; title: string }[];
}) {
  const [lessonId, setLessonId] = useState("");
  const [content, setContent] = useState("");
  const [savedContent, setSavedContent] = useState("");
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);
  const [loaded, setLoaded] = useState(false);

  async function load(id: string) {
    setLessonId(id);
    setContent("");
    setSavedContent("");
    setNotice("");
    setError("");
    setLoaded(false);
    if (!id) return;

    setPending(true);
    try {
      const result = await loadCurriculumSource(courseId, id);
      if (result.error) {
        setError(result.error);
      } else {
        setContent(result.content ?? "");
        setSavedContent(result.content ?? "");
        setLoaded(true);
      }
    } catch {
      setError("تعذّر تحميل نص الحصة. حاول مرة أخرى.");
    } finally {
      setPending(false);
    }
  }

  async function save(removing = false) {
    setPending(true);
    setError("");
    setNotice("");
    try {
      const result = await saveCurriculumSource(
        courseId,
        lessonId,
        removing ? null : content,
      );
      if (result.error) {
        setError(result.error);
      } else {
        setContent(result.content ?? "");
        setSavedContent(result.content ?? "");
        setNotice(
          removing
            ? "اتشال نص الحصة من مساعد المنهج."
            : "اتحفظ نص الحصة وبقى متاح لمساعد المنهج.",
        );
      }
    } catch {
      setError("تعذّر تحديث النص. حاول مرة أخرى.");
    } finally {
      setPending(false);
    }
  }

  if (!lessons.length) return null;

  return (
    <details className="border-border bg-surface rounded-2xl border p-4 sm:p-5">
      <summary className="text-primary-700 cursor-pointer font-black">
        محتوى مساعد المنهج
      </summary>
      <p className="text-foreground/70 mt-2 text-sm leading-7">
        أضف ملخص الحصة أو نص الشرح عشان المساعد يقدر يجاوب الطلاب المشتركين في
        الكورس.
      </p>
      <label htmlFor="source-lesson" className="mt-4 block text-sm font-bold">
        الحصة
      </label>
      <select
        id="source-lesson"
        value={lessonId}
        disabled={pending}
        onChange={(event) => void load(event.target.value)}
        className="border-border bg-background mt-1 w-full max-w-md rounded-xl border px-3 py-2"
      >
        <option value="">اختار الحصة</option>
        {lessons.map((lesson) => (
          <option key={lesson.id} value={lesson.id}>
            {lesson.title}
          </option>
        ))}
      </select>

      {loaded && (
        <form
          className="mt-4"
          onSubmit={(event) => {
            event.preventDefault();
            if (!pending && content.trim().length >= 60) void save();
          }}
        >
          <label
            htmlFor="lesson-source-text"
            className="block text-sm font-bold"
          >
            نص الحصة
          </label>
          <textarea
            id="lesson-source-text"
            aria-describedby="lesson-source-hint"
            value={content}
            onChange={(event) => setContent(event.target.value)}
            disabled={pending}
            minLength={60}
            maxLength={curriculumTextLimit}
            required
            rows={6}
            className="border-border bg-background mt-1 w-full resize-y rounded-xl border p-3 text-sm leading-7"
          />
          <p
            id="lesson-source-hint"
            className="text-foreground/65 mt-1 text-xs"
          >
            من ٦٠ إلى ٢٤٬٠٠٠ حرف.
          </p>
          <div className="mt-3 flex flex-wrap gap-2">
            <button
              type="submit"
              disabled={
                pending ||
                content.trim().length < 60 ||
                content.trim() === savedContent
              }
              className="btn-primary px-4 py-2 text-sm disabled:opacity-50"
            >
              حفظ للمساعد
            </button>
            {savedContent && (
              <button
                type="button"
                onClick={() => void save(true)}
                disabled={pending}
                className="btn-secondary px-4 py-2 text-sm disabled:opacity-50"
              >
                إزالة النص من المساعد
              </button>
            )}
          </div>
        </form>
      )}
      {lessonId && error && !loaded && (
        <button
          type="button"
          onClick={() => void load(lessonId)}
          className="btn-secondary mt-3 block px-4 py-2 text-sm"
        >
          إعادة التحميل
        </button>
      )}
      {(pending || notice) && (
        <p role="status" className="text-primary-700 mt-2 text-sm font-bold">
          {pending ? "لحظة من فضلك…" : notice}
        </p>
      )}
      {error && (
        <p role="alert" className="text-danger mt-2 text-sm font-bold">
          {error}
        </p>
      )}
    </details>
  );
}
