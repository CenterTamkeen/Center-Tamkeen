"use client";

import { useEffect, useEffectEvent, useRef, useState } from "react";

import { cn } from "@/lib/utils";

type YouTubePlayer = {
  destroy(): void;
  getAvailablePlaybackRates(): number[];
  getCurrentTime(): number;
  getDuration(): number;
  getPlaybackRate(): number;
  getPlayerState(): number;
  isMuted(): boolean;
  mute(): void;
  pauseVideo(): void;
  playVideo(): void;
  seekTo(seconds: number, allowSeekAhead: boolean): void;
  setPlaybackRate(rate: number): void;
  unMute(): void;
};

type PlayerEvent = { target: YouTubePlayer };
type YouTubeApi = {
  Player: new (
    iframe: HTMLIFrameElement,
    options: {
      events: {
        onReady: (event: PlayerEvent) => void;
        onStateChange: (event: PlayerEvent & { data: number }) => void;
        onPlaybackRateChange: (event: PlayerEvent & { data: number }) => void;
        onError: (event: PlayerEvent & { data: number }) => void;
      };
    },
  ) => YouTubePlayer;
};

type YouTubeWindow = Window & {
  YT?: YouTubeApi;
  onYouTubeIframeAPIReady?: () => void;
};

let apiRequest: Promise<YouTubeApi> | undefined;

function loadYouTubeApi() {
  const host = window as YouTubeWindow;
  if (host.YT?.Player) return Promise.resolve(host.YT);
  if (apiRequest) return apiRequest;

  apiRequest = new Promise<YouTubeApi>((resolve, reject) => {
    const script = document.createElement("script");
    const previousCallback = host.onYouTubeIframeAPIReady;
    const timeout = window.setTimeout(onFailure, 10000);

    function cleanup() {
      window.clearTimeout(timeout);
      script.removeEventListener("error", onFailure);
      if (host.onYouTubeIframeAPIReady === onReady) {
        host.onYouTubeIframeAPIReady = previousCallback;
      }
    }

    function onReady() {
      if (!host.YT?.Player) return;
      cleanup();
      resolve(host.YT);
      previousCallback?.();
    }

    function onFailure() {
      cleanup();
      script.remove();
      reject(new Error("Unable to load the YouTube IFrame API."));
    }

    host.onYouTubeIframeAPIReady = onReady;
    script.src = "https://www.youtube.com/iframe_api";
    script.async = true;
    script.addEventListener("error", onFailure);
    document.head.append(script);
  }).catch((error: unknown) => {
    apiRequest = undefined;
    throw error;
  });

  return apiRequest;
}

function formatTime(seconds: number) {
  const total = Math.max(0, Math.floor(seconds));
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const remainder = String(total % 60).padStart(2, "0");

  return hours
    ? `${hours}:${String(minutes).padStart(2, "0")}:${remainder}`
    : `${minutes}:${remainder}`;
}

const controlClassName =
  "inline-flex min-h-11 min-w-11 shrink-0 items-center justify-center rounded-lg text-sm font-bold text-white/90 transition-colors hover:bg-white/10 hover:text-white focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-primary-400 disabled:opacity-40 motion-reduce:transition-none";

export function YouTubeLessonPlayer({
  embedUrl,
  title,
  watermarkText,
  onLoad,
}: {
  embedUrl: string;
  title: string;
  watermarkText: string;
  onLoad: () => void;
}) {
  const shellRef = useRef<HTMLDivElement>(null);
  const frameRef = useRef<HTMLDivElement>(null);
  const playerRef = useRef<YouTubePlayer | null>(null);
  const scrubbingRef = useRef(false);
  const seekUntilRef = useRef(0);
  const [mode, setMode] = useState<"loading" | "custom" | "native" | "error">(
    "loading",
  );
  const [error, setError] = useState("");
  const [isPlaying, setIsPlaying] = useState(false);
  const [isMuted, setIsMuted] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [duration, setDuration] = useState(0);
  const [currentTime, setCurrentTime] = useState(0);
  const [previewTime, setPreviewTime] = useState<number | null>(null);
  const [rates, setRates] = useState([1]);
  const [rate, setRate] = useState(1);
  const notifyLoad = useEffectEvent(onLoad);

  useEffect(() => {
    const frame = frameRef.current;
    if (!frame) return;

    let disposed = false;
    let player: YouTubePlayer | undefined;
    let readyTimeout: number | undefined;
    let poll: number | undefined;
    let didLoad = false;
    let native = false;

    function mountIframe(nativeControls = false) {
      const iframe = document.createElement("iframe");
      const url = new URL(embedUrl);
      url.searchParams.set("origin", window.location.origin);
      if (nativeControls) {
        url.searchParams.set("controls", "1");
        url.searchParams.set("autoplay", "0");
      }
      iframe.src = url.href;
      iframe.title = title;
      iframe.className = "absolute inset-0 h-full w-full border-0";
      // Keep YouTube's player links from opening tabs or navigating the lesson page.
      iframe.sandbox.add(
        "allow-scripts",
        "allow-same-origin",
        "allow-presentation",
      );
      iframe.allow =
        "autoplay; encrypted-media; fullscreen; accelerometer; gyroscope";
      iframe.allowFullscreen = true;
      iframe.referrerPolicy = "strict-origin-when-cross-origin";
      iframe.addEventListener(
        "load",
        () => {
          if (!disposed && !didLoad) {
            didLoad = true;
            notifyLoad();
          }
        },
        { once: true },
      );
      frame?.replaceChildren(iframe);
      return iframe;
    }

    function syncTimeline(target: YouTubePlayer) {
      setDuration(target.getDuration());
      if (performance.now() >= seekUntilRef.current) {
        setCurrentTime(target.getCurrentTime());
      }
      setIsMuted(target.isMuted());
    }

    function showNativeControls() {
      if (disposed) return;
      native = true;
      window.clearTimeout(readyTimeout);
      player?.destroy();
      player = undefined;
      playerRef.current = null;
      mountIframe(true);
      setMode("native");
    }

    async function mountPlayer() {
      const iframe = mountIframe();
      try {
        const api = await loadYouTubeApi();
        if (disposed) return;

        readyTimeout = window.setTimeout(showNativeControls, 10000);
        player = new api.Player(iframe, {
          events: {
            onReady({ target }) {
              if (disposed || native) return;
              window.clearTimeout(readyTimeout);
              playerRef.current = target;
              syncTimeline(target);
              const state = target.getPlayerState();
              setIsPlaying(state === 1 || state === 3);
              setRates(target.getAvailablePlaybackRates());
              setRate(target.getPlaybackRate());
              setMode("custom");
              poll = window.setInterval(() => syncTimeline(target), 250);
            },
            onStateChange({ target, data }) {
              if (disposed || playerRef.current !== target) return;
              setIsPlaying(data === 1 || data === 3);
              setRates(target.getAvailablePlaybackRates());
              syncTimeline(target);
            },
            onPlaybackRateChange({ target, data }) {
              if (!disposed && playerRef.current === target) setRate(data);
            },
            onError({ data }) {
              if (disposed || native) return;
              window.clearTimeout(readyTimeout);
              window.clearInterval(poll);
              playerRef.current = null;
              setMode("error");
              setError(
                data === 100
                  ? "الفيديو غير متاح حاليًا على يوتيوب."
                  : data === 101 || data === 150
                    ? "صاحب الفيديو لا يسمح بتشغيله داخل المنصة."
                    : "تعذر تشغيل الفيديو. جرّب تحديث الصفحة.",
              );
            },
          },
        });
      } catch {
        showNativeControls();
      }
    }

    const observer = new IntersectionObserver(
      ([entry]) => {
        if (disposed || entry.intersectionRatio <= 0.5) return;
        observer.disconnect();
        void mountPlayer();
      },
      { threshold: 0.51 },
    );
    observer.observe(frame);

    function syncFullscreen() {
      setIsFullscreen(document.fullscreenElement === shellRef.current);
    }
    document.addEventListener("fullscreenchange", syncFullscreen);

    return () => {
      disposed = true;
      observer.disconnect();
      window.clearTimeout(readyTimeout);
      window.clearInterval(poll);
      document.removeEventListener("fullscreenchange", syncFullscreen);
      playerRef.current = null;
      player?.destroy();
      frame.replaceChildren();
    };
  }, [embedUrl, title]);

  const ready = mode === "custom";
  const displayedTime = Math.min(previewTime ?? currentTime, duration);
  const canFullscreen = ready && document.fullscreenEnabled;

  function seek(seconds: number) {
    seekUntilRef.current = performance.now() + 600;
    setCurrentTime(seconds);
    playerRef.current?.seekTo(seconds, true);
  }

  async function toggleFullscreen() {
    try {
      if (document.fullscreenElement === shellRef.current) {
        await document.exitFullscreen();
      } else {
        await shellRef.current?.requestFullscreen();
      }
    } catch {
      // A browser or its host iframe can deny a fullscreen request.
    }
  }

  return (
    <div
      ref={shellRef}
      className="video-player-shell flex w-full min-w-0 flex-col overflow-hidden rounded-xl bg-black text-white"
    >
      <div
        ref={frameRef}
        className="in-fullscreen:aspect-auto in-fullscreen:min-h-0 in-fullscreen:flex-1 relative aspect-video min-h-[200px] w-full bg-black"
      />
      <div className="border-t border-white/10 bg-zinc-950 px-3 py-2 [color-scheme:dark] sm:px-4">
        {mode === "error" ? (
          <p role="status" className="py-2 text-sm text-white/80">
            {error}
          </p>
        ) : mode === "native" ? (
          <p role="status" className="py-2 text-sm text-white/80">
            يمكنك التحكم في التشغيل من داخل الفيديو.
          </p>
        ) : (
          <>
            <div
              dir="ltr"
              className="flex items-center gap-2 text-xs text-white/75 tabular-nums sm:gap-3"
            >
              <span aria-hidden="true">{formatTime(displayedTime)}</span>
              <input
                type="range"
                min={0}
                max={duration || 1}
                step={1}
                value={displayedTime}
                aria-label="التنقل في وقت الحصة"
                aria-valuetext={`${formatTime(displayedTime)} من ${formatTime(duration)}`}
                disabled={!ready || duration <= 0}
                className="accent-primary-400 focus-visible:outline-primary-400 h-8 min-w-0 flex-1 cursor-pointer rounded focus-visible:outline-2 disabled:opacity-40"
                onPointerDown={(event) => {
                  scrubbingRef.current = true;
                  event.currentTarget.setPointerCapture(event.pointerId);
                }}
                onChange={(event) => {
                  const seconds = event.currentTarget.valueAsNumber;
                  if (scrubbingRef.current) setPreviewTime(seconds);
                  else seek(seconds);
                }}
                onPointerUp={(event) => {
                  scrubbingRef.current = false;
                  setPreviewTime(null);
                  seek(event.currentTarget.valueAsNumber);
                }}
                onLostPointerCapture={() => {
                  scrubbingRef.current = false;
                  setPreviewTime(null);
                }}
              />
              <span aria-hidden="true">{formatTime(duration)}</span>
            </div>
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  aria-label={isPlaying ? "إيقاف مؤقت" : "تشغيل الحصة"}
                  disabled={!ready}
                  className={cn(
                    controlClassName,
                    "bg-white/9 hover:bg-white/15",
                  )}
                  onClick={() => {
                    if (isPlaying) playerRef.current?.pauseVideo();
                    else playerRef.current?.playVideo();
                  }}
                >
                  <svg
                    aria-hidden="true"
                    width="20"
                    height="20"
                    viewBox="0 0 24 24"
                    fill="currentColor"
                  >
                    <path
                      d={
                        isPlaying
                          ? "M6 5h4v14H6zm8 0h4v14h-4z"
                          : "M8 5v14l11-7z"
                      }
                    />
                  </svg>
                </button>
                <button
                  type="button"
                  aria-label={isMuted ? "تشغيل الصوت" : "كتم الصوت"}
                  disabled={!ready}
                  className={controlClassName}
                  onClick={() => {
                    if (isMuted) playerRef.current?.unMute();
                    else playerRef.current?.mute();
                  }}
                >
                  <svg
                    aria-hidden="true"
                    width="20"
                    height="20"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.8"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  >
                    <path d="M11 5 6 9H3v6h3l5 4V5Z" />
                    <path
                      d={
                        isMuted
                          ? "m16 10 5 5m0-5-5 5"
                          : "M15.5 9a4 4 0 0 1 0 6M18 6.5a7.5 7.5 0 0 1 0 11"
                      }
                    />
                  </svg>
                </button>
              </div>
              <div className="flex items-center gap-1">
                <label className={cn(controlClassName, "gap-1.5 ps-2")}>
                  <span>السرعة</span>
                  <select
                    dir="ltr"
                    value={rate}
                    disabled={!ready || rates.length < 2}
                    className="focus-visible:outline-primary-400 min-h-11 cursor-pointer rounded-lg bg-transparent px-1 font-bold tabular-nums focus-visible:outline-2 disabled:cursor-default disabled:opacity-50"
                    onChange={(event) =>
                      playerRef.current?.setPlaybackRate(
                        Number(event.target.value),
                      )
                    }
                  >
                    {rates.map((option) => (
                      <option
                        key={option}
                        value={option}
                        className="bg-zinc-950"
                      >
                        {option}×
                      </option>
                    ))}
                  </select>
                </label>
                {canFullscreen ? (
                  <button
                    type="button"
                    aria-label={
                      isFullscreen ? "الخروج من ملء الشاشة" : "ملء الشاشة"
                    }
                    className={controlClassName}
                    onClick={() => void toggleFullscreen()}
                  >
                    <svg
                      aria-hidden="true"
                      width="20"
                      height="20"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="1.8"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    >
                      <path
                        d={
                          isFullscreen
                            ? "M8 3v5H3m13-5v5h5M8 21v-5H3m13 5v-5h5"
                            : "M8 3H3v5m13-5h5v5M8 21H3v-5m13 5h5v-5"
                        }
                      />
                    </svg>
                  </button>
                ) : null}
              </div>
            </div>
          </>
        )}
        {watermarkText ? (
          <p className="mt-1 px-1 text-xs break-words text-white/55" dir="auto">
            {watermarkText}
          </p>
        ) : null}
      </div>
    </div>
  );
}
