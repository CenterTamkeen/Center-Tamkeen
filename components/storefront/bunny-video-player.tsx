"use client";

import Image from "next/image";
import type { ReactNode } from "react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import { setAssistantPlayback } from "@/components/student/assistant-playback-context";
import { YouTubeLessonPlayer } from "@/components/storefront/youtube-lesson-player";

type BunnyVideoStatus = {
  status: number | null;
  isPlayable: boolean;
  hasFailed: boolean;
  label: string;
  encodeProgress?: number | null;
  storageSize?: number | null;
  length?: number | null;
};

type LessonProgressStatus = "not_started" | "in_progress" | "completed";
type VideoProvider = "bunny" | "youtube";

type BunnyVideoPlayerProps = {
  lessonId: string;
  courseId?: string;
  title: string;
  posterUrl?: string | null;
  lessonDurationSeconds?: number | null;
  videoProvider?: VideoProvider;
  watermarkName?: string | null;
  watermarkEmail?: string | null;
  initialStatus?: BunnyVideoStatus;
  initialProgressStatus?: LessonProgressStatus;
  completedContent?: ReactNode;
  shareAssistantContext?: boolean;
};

const defaultStatus: BunnyVideoStatus = {
  status: null,
  isPlayable: false,
  hasFailed: false,
  label: "جاري التحقق من حالة الفيديو.",
  encodeProgress: null,
};

export function BunnyVideoPlayer({
  lessonId,
  courseId,
  title,
  posterUrl,
  lessonDurationSeconds,
  videoProvider = "bunny",
  watermarkName,
  watermarkEmail,
  initialStatus,
  initialProgressStatus = "not_started",
  completedContent,
  shareAssistantContext = false,
}: BunnyVideoPlayerProps) {
  const [hasStarted, setHasStarted] = useState(!posterUrl);
  const [embedUrl, setEmbedUrl] = useState<string | null>(null);
  const [provider, setProvider] = useState<VideoProvider>(videoProvider);
  const [playbackError, setPlaybackError] = useState<
    "playback_limit_reached" | "unavailable" | "fetch_failed" | null
  >(null);
  const [remainingPlaybacks, setRemainingPlaybacks] = useState<number | null>(
    null,
  );
  const [playbackLimit, setPlaybackLimit] = useState<number | null>(null);
  const [progressStatus, setProgressStatus] = useState<LessonProgressStatus>(
    initialProgressStatus,
  );
  const [progressSaving, setProgressSaving] = useState(false);
  const [progressError, setProgressError] = useState("");
  const [youTubeFrameLoaded, setYouTubeFrameLoaded] = useState(false);
  const playerRef = useRef<HTMLDivElement | null>(null);
  const startRecordedRef = useRef(initialProgressStatus !== "not_started");
  const [isExpanded, setIsExpanded] = useState(false);
  const [status, setStatus] = useState<BunnyVideoStatus>(
    initialStatus ??
      (videoProvider === "youtube"
        ? {
            status: 4,
            isPlayable: true,
            hasFailed: false,
            label: "الفيديو جاهز للتشغيل.",
            encodeProgress: null,
          }
        : defaultStatus),
  );
  const shouldPoll = Boolean(
    provider === "bunny" && !status.isPlayable && !status.hasFailed,
  );
  const effectiveDurationSeconds =
    lessonDurationSeconds ?? status.length ?? null;
  const watermarkText = [watermarkName, watermarkEmail]
    .filter(Boolean)
    .join(" • ");
  const progressText = useMemo(() => {
    if (typeof status.encodeProgress !== "number") {
      return null;
    }

    return `${Math.round(status.encodeProgress).toLocaleString("ar-EG")}%`;
  }, [status.encodeProgress]);

  useEffect(() => {
    if (!shareAssistantContext) return;

    if (playbackError === "playback_limit_reached") {
      setAssistantPlayback(lessonId, "limit_reached");
    } else if (playbackError || status.hasFailed) {
      setAssistantPlayback(lessonId, "unavailable");
    } else if (hasStarted) {
      setAssistantPlayback(
        lessonId,
        !embedUrl ? "opening" : shouldPoll ? "processing" : "player_open",
      );
    }
    return () => setAssistantPlayback(lessonId);
  }, [
    embedUrl,
    hasStarted,
    lessonId,
    playbackError,
    shareAssistantContext,
    shouldPoll,
    status.hasFailed,
  ]);

  const saveProgress = useCallback(
    async (nextStatus: "in_progress" | "completed", watchedSeconds = 0) => {
      if (!courseId || progressStatus === "completed") {
        return;
      }

      if (nextStatus === "in_progress" && startRecordedRef.current) {
        return;
      }

      setProgressSaving(true);
      setProgressError("");

      try {
        const response = await fetch("/api/course-progress", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            courseId,
            lessonId,
            status: nextStatus,
            watchedSeconds,
          }),
        });

        if (!response.ok) {
          setProgressError("تعذر حفظ تقدم الحصة.");
          return;
        }

        if (nextStatus === "in_progress") {
          startRecordedRef.current = true;
        }

        setProgressStatus(nextStatus);
      } catch {
        setProgressError("تعذر حفظ تقدم الحصة.");
      } finally {
        setProgressSaving(false);
      }
    },
    [courseId, lessonId, progressStatus],
  );

  function handleStart() {
    setHasStarted(true);
  }

  function handleIframeLoad() {
    if (hasStarted) {
      void saveProgress("in_progress");
    }
  }

  function handleYouTubeLoad() {
    setYouTubeFrameLoaded(true);
    handleIframeLoad();
  }

  async function toggleExpanded() {
    const player = playerRef.current;

    if (!player || !document.fullscreenEnabled) {
      return;
    }

    if (document.fullscreenElement === player) {
      await document.exitFullscreen();
      return;
    }

    await player.requestFullscreen();
  }

  useEffect(() => {
    function handleFullscreenChange() {
      setIsExpanded(document.fullscreenElement === playerRef.current);
    }

    document.addEventListener("fullscreenchange", handleFullscreenChange);

    return () => {
      document.removeEventListener("fullscreenchange", handleFullscreenChange);
    };
  }, []);

  useEffect(() => {
    if (
      !hasStarted ||
      !embedUrl ||
      (provider === "youtube" && !youTubeFrameLoaded) ||
      !courseId ||
      progressStatus === "completed" ||
      !status.isPlayable ||
      !effectiveDurationSeconds
    ) {
      return;
    }

    const completeAfterSeconds =
      effectiveDurationSeconds <= 30
        ? effectiveDurationSeconds * 0.9
        : Math.max(
            20,
            Math.min(
              effectiveDurationSeconds - 5,
              effectiveDurationSeconds * 0.95,
            ),
          );
    const timeout = window.setTimeout(() => {
      void saveProgress("completed", Math.round(completeAfterSeconds));
    }, completeAfterSeconds * 1000);

    return () => window.clearTimeout(timeout);
  }, [
    hasStarted,
    embedUrl,
    courseId,
    provider,
    progressStatus,
    status.isPlayable,
    effectiveDurationSeconds,
    saveProgress,
    youTubeFrameLoaded,
  ]);

  useEffect(() => {
    if (!hasStarted) {
      return;
    }

    const controller = new AbortController();

    async function loadPlaybackUrl() {
      try {
        setPlaybackError(null);
        const response = await fetch(
          `/api/bunny/playback?lessonId=${encodeURIComponent(lessonId)}`,
          {
            signal: controller.signal,
          },
        );

        if (!response.ok) {
          const data = (await response.json().catch(() => null)) as {
            reason?: string;
          } | null;

          setPlaybackError(
            data?.reason === "playback_limit_reached"
              ? "playback_limit_reached"
              : "unavailable",
          );
          return;
        }

        const data = (await response.json()) as {
          embedUrl?: string;
          provider?: VideoProvider;
          playbackLimit?: number | null;
          remainingPlaybacks?: number | null;
        };
        setEmbedUrl(data.embedUrl ?? null);
        setPlaybackLimit(data.playbackLimit ?? null);
        setRemainingPlaybacks(data.remainingPlaybacks ?? null);

        if (data.provider) setProvider(data.provider);

        if (data.provider === "youtube") {
          setStatus({
            status: 4,
            isPlayable: true,
            hasFailed: false,
            label: "الفيديو جاهز للتشغيل.",
            encodeProgress: null,
          });
        }
      } catch {
        if (!controller.signal.aborted) {
          setPlaybackError("fetch_failed");
        }
      }
    }

    loadPlaybackUrl();

    return () => {
      controller.abort();
    };
  }, [hasStarted, lessonId]);

  useEffect(() => {
    if (!shouldPoll) {
      return;
    }

    const controller = new AbortController();
    const interval = window.setInterval(async () => {
      try {
        const response = await fetch(
          `/api/bunny/video-status?lessonId=${encodeURIComponent(lessonId)}`,
          {
            signal: controller.signal,
          },
        );

        if (!response.ok) {
          return;
        }

        const nextStatus = (await response.json()) as BunnyVideoStatus;
        setStatus(nextStatus);
      } catch {
        // Keep the current status while the next poll retries.
      }
    }, 10000);

    return () => {
      controller.abort();
      window.clearInterval(interval);
    };
  }, [shouldPoll, lessonId]);

  if (posterUrl && !hasStarted) {
    return (
      <button
        type="button"
        onClick={handleStart}
        className="group relative aspect-video w-full overflow-hidden rounded-xl bg-black text-white"
        aria-label={`تشغيل ${title}`}
      >
        <Image
          src={posterUrl}
          alt={title}
          fill
          sizes="(max-width: 1024px) 100vw, 760px"
          className="object-cover transition duration-500 group-hover:scale-105"
        />
        <span className="absolute inset-0 bg-black/35 transition group-hover:bg-black/25" />
        <span className="absolute inset-0 flex items-center justify-center">
          <span className="text-primary-700 flex h-16 w-16 items-center justify-center rounded-full bg-white/92 shadow-[var(--shadow-card)] transition group-hover:scale-105">
            <svg
              width="26"
              height="26"
              viewBox="0 0 24 24"
              fill="currentColor"
              aria-hidden="true"
              className="mr-0.5"
            >
              <path d="M8 5v14l11-7z" />
            </svg>
          </span>
        </span>
        <span className="absolute right-4 bottom-4 left-4 text-right">
          <span className="inline-flex rounded-xl bg-black/60 px-3 py-2 text-sm font-black backdrop-blur">
            {progressStatus === "completed"
              ? "إعادة تشغيل الحصة"
              : "تشغيل الحصة"}
          </span>
        </span>
      </button>
    );
  }

  if (!embedUrl) {
    const message = {
      playback_limit_reached: "وصلت للحد الأقصى لمشاهدة هذه الحصة.",
      unavailable: "الفيديو غير متاح حاليًا.",
      fetch_failed: "تعذر تجهيز تشغيل الفيديو.",
    };
    return (
      <div className="bg-foreground/5 text-foreground/55 flex aspect-video items-center justify-center rounded-xl px-4 text-center text-sm font-bold">
        {playbackError ? message[playbackError] : "جاري تجهيز تشغيل الفيديو."}
      </div>
    );
  }

  if (provider === "bunny" && !status.isPlayable) {
    return (
      <div className="flex aspect-video flex-col items-center justify-center rounded-xl bg-black px-5 text-center text-white">
        <p className="text-lg font-black">
          {status.hasFailed ? "تعذر تجهيز الفيديو" : "الفيديو قيد المعالجة"}
        </p>
        <p className="mt-3 max-w-md text-sm leading-6 text-white/70">
          {status.label}
          {progressText ? ` (${progressText})` : ""}
        </p>
        {!status.hasFailed ? (
          <p className="mt-2 text-xs text-white/45">
            سيتم تشغيله تلقائيًا هنا بعد انتهاء Bunny من المعالجة.
          </p>
        ) : null}
      </div>
    );
  }

  return (
    <div className="space-y-3">
      {provider === "youtube" ? (
        <YouTubeLessonPlayer
          key={embedUrl}
          embedUrl={embedUrl}
          title={title}
          watermarkText={watermarkText}
          onLoad={handleYouTubeLoad}
        />
      ) : (
        <div
          ref={playerRef}
          className="video-player-shell relative aspect-video overflow-hidden rounded-xl bg-black"
        >
          <iframe
            src={embedUrl}
            title={title}
            loading="lazy"
            className="absolute inset-0 h-full w-full border-0"
            allow="accelerometer; gyroscope; autoplay; encrypted-media;"
            onLoad={handleIframeLoad}
          />
          <button
            type="button"
            onClick={() => void toggleExpanded()}
            className="video-fullscreen-btn absolute right-[6px] bottom-[2px] z-20 flex h-[48px] w-[48px] items-center justify-center text-white/90 transition-all hover:text-white focus:outline-none"
            aria-label={isExpanded ? "تصغير الفيديو" : "تكبير الفيديو"}
          >
            <svg
              width="20"
              height="20"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.5"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              {isExpanded ? (
                <>
                  <path d="M8 3v5H3" />
                  <path d="M16 3v5h5" />
                  <path d="M8 21v-5H3" />
                  <path d="M16 21v-5h5" />
                </>
              ) : (
                <>
                  <path d="M8 3H3v5" />
                  <path d="M16 3h5v5" />
                  <path d="M8 21H3v-5" />
                  <path d="M16 21h5v-5" />
                </>
              )}
            </svg>
          </button>
          {watermarkText ? (
            <div className="pointer-events-none absolute inset-0 z-10 overflow-hidden text-white/25 select-none">
              <div className="video-watermark rounded-full border border-white/3 bg-black/5 px-3 py-1.5 text-right text-xs leading-5 font-black sm:text-sm">
                {watermarkText}
              </div>
            </div>
          ) : null}
        </div>
      )}
      {courseId ? (
        <div className="border-border/70 bg-surface-muted/55 rounded-xl border px-3 py-2.5">
          <p className="text-foreground/65 text-sm font-bold">
            {progressStatus === "completed"
              ? "تم احتساب الحصة ضمن تقدمك."
              : playbackLimit === null
                ? "يمكنك مشاهدة هذه الحصة بلا حدود."
                : remainingPlaybacks !== null
                  ? `متبقي لك ${remainingPlaybacks.toLocaleString("ar-EG")} مرات تشغيل لهذه الحصة.`
                  : effectiveDurationSeconds
                    ? "سيتم احتساب الحصة تلقائيًا عند الوصول لنهاية الفيديو."
                    : "تم تسجيل بداية الحصة، وسيتم حساب اكتمالها عند توفر مدة الفيديو."}
          </p>
          {progressSaving ? (
            <p className="text-foreground/45 mt-1 text-xs font-bold">
              جاري حفظ التقدم...
            </p>
          ) : null}
          {progressError ? (
            <p className="text-danger mt-1 text-xs font-bold">
              {progressError}
            </p>
          ) : null}
        </div>
      ) : null}
      {progressStatus === "completed" && completedContent ? (
        <div className="animate-fade-up">{completedContent}</div>
      ) : null}
    </div>
  );
}
