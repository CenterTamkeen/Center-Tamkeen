"use client";

import Link from "next/link";
import { useEffect, useId, useMemo, useRef, useState, type FormEvent } from "react";

import {
  assistantHref,
  assistantQuestionLimit,
  type AssistantPageContext,
  type AssistantPrompt,
  type AssistantReply,
  type AssistantSection,
  type AssistantWelcome,
} from "@/lib/assistant/contracts";

import styles from "./student-assistant.module.css";

type Exchange = { question: string; reply: AssistantReply };
type SavedConversation = {
  id: string;
  title: string;
  updatedAt: string;
  exchanges: Exchange[];
};

function isSavedConversation(value: unknown): value is SavedConversation {
  if (typeof value !== "object" || value === null) return false;
  const conversation = value as Partial<SavedConversation>;
  return (
    typeof conversation.id === "string" &&
    typeof conversation.title === "string" &&
    typeof conversation.updatedAt === "string" &&
    Array.isArray(conversation.exchanges) &&
    conversation.exchanges.every(
      (exchange) =>
        typeof exchange?.question === "string" &&
        isAssistantReply(exchange.reply),
    )
  );
}

const conversationTitle = (question: string) =>
  question.replace(/\s+/g, " ").slice(0, 48) || "محادثة جديدة";

const actionClass =
  "border-border bg-surface text-primary-700 hover:bg-primary-50 focus-visible:outline-primary inline-flex min-h-10 items-center rounded-xl border px-3 py-2 text-start text-sm font-bold leading-5 focus-visible:outline-2 disabled:opacity-60";

type PendingStatus = "checking" | "searching" | "answering" | "thinking";

function isAssistantReply(value: unknown): value is AssistantReply {
  return (
    typeof value === "object" &&
    value !== null &&
    "answer" in value &&
    typeof value.answer === "string"
  );
}

async function readProgressStream(
  response: Response,
  onStatus: (status: PendingStatus) => void,
): Promise<AssistantReply> {
  const reader = response.body?.getReader();
  if (!reader) throw new Error("الاتصال انقطع. جرّب تبعت السؤال مرة تانية.");

  const decoder = new TextDecoder();
  let buffer = "";
  let reply: AssistantReply | undefined;
  let failure: string | undefined;

  function readEvent(block: string) {
    const dataLine = block
      .split(/\r?\n/)
      .find((line) => line.startsWith("data:"));
    if (!dataLine) return;

    const event: unknown = JSON.parse(dataLine.slice(5).trim());
    if (typeof event !== "object" || event === null) return;
    const record = event as Record<string, unknown>;

    if (
      record.type === "status" &&
      (record.status === "checking" ||
        record.status === "searching" ||
        record.status === "answering")
    ) {
      onStatus(record.status);
    } else if (record.type === "complete" && isAssistantReply(record.reply)) {
      reply = record.reply;
    } else if (record.type === "error" && typeof record.message === "string") {
      failure = record.message;
    }
  }

  while (true) {
    const { done, value } = await reader.read();
    buffer += decoder.decode(value, { stream: !done });
    let boundary = buffer.indexOf("\n\n");
    while (boundary !== -1) {
      readEvent(buffer.slice(0, boundary));
      buffer = buffer.slice(boundary + 2);
      boundary = buffer.indexOf("\n\n");
    }
    if (done) break;
  }

  if (buffer.trim()) readEvent(buffer);
  if (failure) throw new Error(failure);
  if (!reply) throw new Error("تعذّر استلام إجابة المساعد. جرّب مرة تانية.");
  return reply;
}

export function StudentAssistantChat({
  mode,
  active,
  welcome,
  initialCourse,
  initialLesson,
  context,
  compact = false,
}: {
  mode: AssistantSection;
  active: boolean;
  welcome: AssistantWelcome;
  initialCourse: string;
  initialLesson?: string;
  context?: AssistantPageContext;
  compact?: boolean;
}) {
  const id = useId();
  const [courseId, setCourseId] = useState(initialCourse);
  const lessonId = courseId === initialCourse ? initialLesson : undefined;
  const [draft, setDraft] = useState("");
  const [conversations, setConversations] = useState<SavedConversation[]>([]);
  const [activeConversationId, setActiveConversationId] = useState<
    string | null
  >(null);
  const [error, setError] = useState("");
  const [pendingQuestion, setPendingQuestion] = useState("");
  const [pendingStatus, setPendingStatus] = useState<PendingStatus>("thinking");
  const sending = useRef(false);
  const transcript = useRef<HTMLDivElement>(null);
  const questionInput = useRef<HTMLTextAreaElement>(null);
  const isPending = Boolean(pendingQuestion);
  const thread = useMemo(
    () =>
      conversations.find(
        ({ id: conversationId }) => conversationId === activeConversationId,
      )?.exchanges ?? [],
    [activeConversationId, conversations],
  );
  const isCurriculum = mode === "curriculum";
  const activeCount = welcome.curriculum.length;
  const canAsk = !isCurriculum || activeCount > 0;
  const fullPageParams = new URLSearchParams({ mode });
  if (courseId) fullPageParams.set("course", courseId);
  if (lessonId) fullPageParams.set("lesson", lessonId);

  useEffect(() => {
    let cancelled = false;
    void fetch(`/api/student-assistant/history?mode=${mode}`, {
      cache: "no-store",
    })
      .then(async (response) => {
        const data: unknown = await response.json();
        if (
          !response.ok ||
          typeof data !== "object" ||
          data === null ||
          !("conversations" in data) ||
          !Array.isArray(data.conversations)
        )
          throw new Error("تعذّر تحميل المحادثات.");
        const parsed = data.conversations.flatMap((item: unknown) => {
          if (
            typeof item !== "object" ||
            item === null ||
            !("updated_at" in item)
          )
            return [];
          const saved = { ...item, updatedAt: item.updated_at };
          return isSavedConversation(saved) ? [saved] : [];
        });
        if (cancelled) return;
        setConversations(parsed);
        setActiveConversationId(parsed[0]?.id ?? null);
      })
      .catch(() => {
        if (cancelled) return;
        setConversations([]);
        setActiveConversationId(null);
        setError("مش قادر أحمل سجل المحادثات. جرّب تحدّث الصفحة.");
      });
    return () => {
      cancelled = true;
    };
  }, [mode]);

  async function startNewConversation() {
    if (isPending) return;
    setError("");
    try {
      const response = await fetch("/api/student-assistant/history", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "create", mode }),
      });
      const data: unknown = await response.json();
      if (
        !response.ok ||
        typeof data !== "object" ||
        data === null ||
        !("id" in data) ||
        typeof data.id !== "string"
      )
        throw new Error();
      const conversation: SavedConversation = {
        id: data.id,
        title: "محادثة جديدة",
        updatedAt: new Date().toISOString(),
        exchanges: [],
      };
      setConversations((current) => [conversation, ...current]);
      setActiveConversationId(conversation.id);
      setDraft("");
    } catch {
      setError("تعذّر إنشاء محادثة جديدة. جرّب تاني.");
    }
  }

  const starters: AssistantPrompt[] = [];
  if (isCurriculum && canAsk) {
    starters.push({
      label: lessonId ? "اشرح الحصة دي" : "اسأل عن الدرس",
      question: lessonId ? "ممكن تشرحلي الفكرة الأساسية في الحصة دي؟" : "",
      task: "curriculum",
      courseId: courseId || undefined,
    });
  } else if (!isCurriculum) {
    const activeCourse = welcome.curriculum.some(({ id }) => id === courseId);
    if (context?.page === "lesson" && lessonId && courseId) {
      starters.push({
        label: "راجع تشغيل الحصة",
        question: "ممكن تراجع تشغيل الحصة دي؟",
        task: "playback",
        courseId,
      });
    }
    if (courseId && !activeCourse) {
      starters.push({
        label: "راجع حالة الكورس",
        question: "إيه حالة الكورس ده في حسابي؟",
        task: "status",
        courseId,
      });
    }
    starters.push({
      label: "اشتراكاتي",
      question: "أنا مشترك في كام كورس؟",
      task: "subscriptions",
    });
    if (activeCount) {
      starters.push(
        {
          label: "تقدّمي",
          question: "إيه نسبة تقدّمي؟",
          task: "progress",
          courseId: activeCourse ? courseId : undefined,
        },
        {
          label: "كمّل مذاكرتي",
          question: "أكمّل مذاكرتي منين؟",
          task: "resume",
          courseId: activeCourse ? courseId : undefined,
        },
      );
    } else {
      starters.push({
        label: "فعّل كورس",
        question: "إزاي أفعّل كورس بكود؟",
        task: "activation",
      });
    }
  }

  useEffect(() => {
    if (active && (thread.length || pendingQuestion) && transcript.current)
      transcript.current.scrollTop = transcript.current.scrollHeight;
  }, [active, thread, pendingQuestion]);

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void sendQuestion(draft);
  }

  async function sendQuestion(text: string, prompt?: AssistantPrompt) {
    const question = text.trim();
    if (!question || sending.current) return;
    const requestedCourse = prompt ? prompt.courseId : courseId;
    sending.current = true;

    setError("");
    setPendingQuestion(question);
    setPendingStatus(isCurriculum ? "checking" : "thinking");
    setDraft("");
    try {
      let conversationId = activeConversationId;
      if (!conversationId) {
        const createResponse = await fetch("/api/student-assistant/history", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ action: "create", mode }),
        });
        const created: unknown = await createResponse.json();
        if (
          !createResponse.ok ||
          typeof created !== "object" ||
          created === null ||
          !("id" in created) ||
          typeof created.id !== "string"
        )
          throw new Error("تعذّر إنشاء محادثة.");
        conversationId = created.id;
        setActiveConversationId(conversationId);
        setConversations((current) => [
          {
            id: conversationId!,
            title: "محادثة جديدة",
            updatedAt: new Date().toISOString(),
            exchanges: [],
          },
          ...current,
        ]);
      }
      const response = await fetch("/api/student-assistant", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(isCurriculum ? { Accept: "text/event-stream" } : {}),
        },
        body: JSON.stringify({
          mode,
          task: prompt?.task,
          courseId: requestedCourse || undefined,
          previousCourseId: thread.findLast(({ reply }) => reply.courseId)
            ?.reply.courseId,
          lessonId:
            requestedCourse === initialCourse ? initialLesson : undefined,
          context: requestedCourse === initialCourse ? context : undefined,
          questions: [
            ...thread.slice(-2).map((exchange) => exchange.question),
            question,
          ],
        }),
      });
      const data =
        isCurriculum &&
        response.headers.get("content-type")?.includes("text/event-stream")
          ? await readProgressStream(response, setPendingStatus)
          : await response.json();
      if (!response.ok) {
        setError(data.error ?? "حصلت مشكلة أثناء الإرسال.");
        setDraft(question);
        return;
      }
      const exchange = { question, reply: data as AssistantReply };
      const saveResponse = await fetch("/api/student-assistant/history", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "append",
          mode,
          conversationId,
          question,
          reply: exchange.reply,
        }),
      });
      if (!saveResponse.ok)
        setError("وصل الرد، بس حصلت مشكلة في حفظ المحادثة على حسابك.");
      setConversations((current) => {
        const existing = current.find(
          ({ id: savedId }) => savedId === conversationId,
        );
        const updated: SavedConversation = {
          id: conversationId,
          title: existing?.title ?? conversationTitle(question),
          updatedAt: new Date().toISOString(),
          exchanges: [...(existing?.exchanges ?? []), exchange],
        };
        return [
          updated,
          ...current.filter(({ id: savedId }) => savedId !== conversationId),
        ];
      });
      setActiveConversationId(conversationId);
    } catch {
      setError("الاتصال انقطع أو حصلت مشكلة في حفظ المحادثة. جرّب تاني.");
      setDraft(question);
    } finally {
      sending.current = false;
      setPendingQuestion("");
    }
  }

  function promptButton(prompt: AssistantPrompt) {
    return (
      <button
        key={`${prompt.task}:${prompt.courseId}:${prompt.label}`}
        type="button"
        disabled={isPending}
        onClick={() => {
          if (prompt.question) void sendQuestion(prompt.question, prompt);
          else {
            setDraft("اشرح لي درس ");
            questionInput.current?.focus();
          }
        }}
        className={actionClass}
      >
        {prompt.label}
      </button>
    );
  }

  return (
    <section
      className={`${styles.messageIn} ${compact ? "bg-surface" : "border-border bg-surface overflow-hidden rounded-3xl border"}`}
    >
      <div className="border-border flex flex-wrap items-center justify-between gap-2 border-b px-4 py-3 sm:px-6">
        <p className="text-primary-700 text-sm font-bold">محادثاتك</p>
        <button
          type="button"
          disabled={isPending}
          onClick={() => void startNewConversation()}
          className={actionClass}
        >
          + شات جديد
        </button>
        {conversations.length > 0 && (
          <label className="sr-only" htmlFor={`${id}-history`}>
            المحادثات السابقة
          </label>
        )}
        {conversations.length > 0 && (
          <select
            id={`${id}-history`}
            value={activeConversationId ?? ""}
            disabled={isPending}
            onChange={(event) => {
              setActiveConversationId(event.target.value || null);
              setError("");
            }}
            className="border-border bg-background focus-visible:outline-primary min-h-10 max-w-full min-w-0 flex-1 rounded-xl border px-3 py-2 text-sm focus-visible:outline-2 sm:max-w-sm"
          >
            <option value="">محادثة جديدة</option>
            {conversations.map((conversation) => (
              <option key={conversation.id} value={conversation.id}>
                {conversation.title}
              </option>
            ))}
          </select>
        )}
      </div>
      {canAsk && (
        <div
          className={`border-border flex flex-wrap items-center justify-between gap-3 border-b px-4 py-3 ${compact ? "" : "sm:px-6"}`}
        >
          <label
            className="flex max-w-full min-w-0 flex-wrap items-center gap-2 font-bold"
            htmlFor={`${id}-course`}
          >
            {isCurriculum ? "الكورس" : "سياق الكورس"}
            <select
              id={`${id}-course`}
              value={courseId}
              disabled={isPending}
              onChange={(event) => {
                setCourseId(event.target.value);
                setError("");
              }}
              className="border-border bg-background focus-visible:outline-primary max-w-full rounded-xl border px-3 py-2 text-sm font-medium focus-visible:outline-2 sm:max-w-sm"
            >
              <option value="">
                {isCurriculum ? "اختار الكورس" : "كل الحساب"}
              </option>
              {welcome[mode].map((course) => (
                <option key={course.id} value={course.id}>
                  {course.title}
                </option>
              ))}
            </select>
          </label>
        </div>
      )}

      <div
        ref={transcript}
        role="log"
        aria-label="المحادثة"
        className={`bg-background/65 space-y-4 overflow-y-auto px-4 py-4 ${compact ? "max-h-[34dvh] min-h-32" : "max-h-[52vh] min-h-56 sm:px-6"}`}
      >
        {!thread.length && !isPending && (
          <div className="max-w-2xl">
            <h2 className="text-lg font-black break-words">
              أهلًا يا <bdi>{welcome.fullName.trim().split(/\s+/)[0]}</bdi>
            </h2>
            <p className="text-foreground/75 mt-1 text-sm leading-7">
              {isCurriculum
                ? !canAsk
                  ? "فعّل اشتراك في كورس عشان تقدر تسأل عن المنهج."
                  : courseId
                    ? "اسألني عن أي درس في الكورس اللي اخترته."
                    : "اختار كورس من القائمة أو اكتب اسمه مع سؤالك عن الدرس."
                : "اسألني عن التفعيل والاشتراكات وتشغيل الحصص أو تقدّمك."}
            </p>
            <div className="mt-4 flex flex-wrap gap-2">
              {starters.map(promptButton)}
              {!canAsk && (
                <Link href="/activate-code" className={actionClass}>
                  فعّل كورس
                </Link>
              )}
            </div>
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
              {!!reply.courses?.length && (
                <ul className="mt-3 space-y-2">
                  {reply.courses.map(({ id, title, href, progress }) => (
                    <li
                      key={id}
                      className="border-border bg-background/60 rounded-xl border p-3"
                    >
                      <div className="flex flex-wrap items-baseline justify-between gap-x-2 gap-y-1">
                        <Link
                          href={href}
                          className="text-primary-700 text-sm font-bold break-words underline-offset-4 hover:underline"
                        >
                          {title}
                        </Link>
                        {progress && progress.lessonCount > 0 && (
                          <span className="text-primary-700 text-sm font-black tabular-nums">
                            {progress.progressPercent.toLocaleString("ar-EG")}٪
                          </span>
                        )}
                      </div>
                      {progress && progress.lessonCount > 0 && (
                        <div className="mt-2">
                          <progress
                            aria-label={`التقدّم في ${title}`}
                            value={progress.completedLessons}
                            max={progress.lessonCount}
                            className={`${styles.progress} block h-1.5 w-full rounded-full`}
                          />
                          <p className="text-foreground/70 mt-1 text-xs">
                            {progress.completedLessons.toLocaleString("ar-EG")}{" "}
                            من {progress.lessonCount.toLocaleString("ar-EG")}{" "}
                            حصة
                          </p>
                        </div>
                      )}
                      {progress?.lessonCount === 0 && (
                        <p className="text-foreground/70 mt-1 text-xs">
                          لسه مفيش حصص
                        </p>
                      )}
                    </li>
                  ))}
                </ul>
              )}
              {!!reply.links?.length && (
                <div className="mt-3 flex flex-wrap gap-2">
                  {reply.links.map((link) => (
                    <Link
                      key={link.href}
                      href={link.href}
                      className={actionClass}
                    >
                      {link.source ? `المصدر · ${link.label}` : link.label}
                    </Link>
                  ))}
                </div>
              )}
              {index === thread.length - 1 &&
                !isPending &&
                !!reply.prompts?.length && (
                  <div
                    className="mt-3 flex flex-wrap gap-2"
                    aria-label="متابعة السؤال"
                  >
                    {reply.prompts.map(promptButton)}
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
              {pendingStatus === "checking"
                ? "بيتحقق إن السؤال من منهج الثانوية العامة..."
                : pendingStatus === "searching"
                  ? "السؤال من المنهج، بيبحث على الإنترنت عن مصادر موثوقة..."
                  : pendingStatus === "answering"
                    ? "بيراجع نتائج البحث وبيجهز الشرح..."
                    : "بيراجع سؤالك"}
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

      {canAsk && (
        <form
          onSubmit={handleSubmit}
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
              placeholder={
                isCurriculum ? "اكتب سؤالك عن الدرس…" : "اكتب سؤالك هنا…"
              }
              maxLength={assistantQuestionLimit}
              disabled={isPending}
              rows={2}
              className="border-border bg-background focus-visible:outline-primary min-w-0 flex-1 resize-y rounded-xl border px-3 py-2 text-sm leading-6 focus-visible:outline-2 disabled:opacity-60"
            />
            <button
              type="submit"
              disabled={isPending || !draft.trim()}
              className="btn-primary shrink-0 px-4 py-2.5 text-sm disabled:cursor-not-allowed disabled:opacity-50"
            >
              إرسال
            </button>
          </div>
          <p className="text-foreground/65 mt-2 text-xs">
            خلي أكواد التفعيل وكلمات المرور خارج المحادثة.
          </p>
          {error && (
            <p role="alert" className="text-danger mt-2 text-sm font-semibold">
              {error}
            </p>
          )}
        </form>
      )}
      {compact && (
        <footer className="border-border border-t px-4 py-3 text-xs">
          <Link
            href={`${assistantHref}?${fullPageParams}`}
            className="text-primary-700 font-bold underline"
          >
            افتح الصفحة الكاملة
          </Link>
        </footer>
      )}
    </section>
  );
}
