"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";

import {
  ArrowUpRightIcon,
  AssistantRobotIcon,
  CheckCircleIcon,
  PlayCircleIcon,
} from "@/components/ui/icons";

import styles from "./assistant-showcase.module.css";

const examples = [
  {
    label: "شرح الدروس",
    question: "ممكن تشرحلي قانون نيوتن التاني؟",
    answer:
      "لو زوّدت القوة المحصّلة على جسم وكتلته فضلت ثابتة، تسارعه بيزيد. يعني لو ضاعفت القوة، التسارع هيتضاعف.",
    detail: "من حصة قوانين نيوتن",
    icon: ArrowUpRightIcon,
  },
  {
    label: "متابعة التقدّم",
    question: "أنا خلّصت كام حصة في الفيزياء؟",
    answer: "خلّصت ٦ حصص من أصل ١٠ في كورس الفيزياء. فاضل لك ٤ حصص.",
    detail: "تقدّمك في كورس الفيزياء",
    icon: CheckCircleIcon,
  },
  {
    label: "تكملة المذاكرة",
    question: "أكمّل مذاكرة منين؟",
    answer: "تقدر تكمّل من حصة «تطبيقات على قوانين نيوتن» في كورس الفيزياء.",
    detail: "كمّل الحصة",
    icon: PlayCircleIcon,
  },
] as const;

const motionPreference = "(prefers-reduced-motion: reduce)";

function subscribeToMotionPreference(onChange: () => void) {
  const media = window.matchMedia(motionPreference);
  media.addEventListener("change", onChange);
  return () => media.removeEventListener("change", onChange);
}

export function AssistantShowcaseDemo() {
  const demo = useRef<HTMLDivElement>(null);
  const [visible, setVisible] = useState(false);
  const [activeIndex, setActiveIndex] = useState(0);
  const [playOverride, setPlayOverride] = useState<boolean | null>(null);
  const reduceMotion = useSyncExternalStore(
    subscribeToMotionPreference,
    () => window.matchMedia(motionPreference).matches,
    () => false,
  );
  const playing = playOverride ?? !reduceMotion;
  const active = examples[activeIndex];

  useEffect(() => {
    if (!demo.current) return;

    const observer = new IntersectionObserver(
      ([entry]) => setVisible(entry.intersectionRatio >= 0.2),
      { threshold: 0.2 },
    );
    observer.observe(demo.current);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (!playing || !visible) return;

    const timer = window.setInterval(() => {
      if (!document.hidden) {
        setActiveIndex((index) => (index + 1) % examples.length);
      }
    }, 7200);
    return () => window.clearInterval(timer);
  }, [playing, visible]);

  return (
    <div
      className={styles.stage}
      data-visible={visible}
      data-playing={playing}
      ref={demo}
    >
      <div className={styles.orbit} aria-hidden="true">
        <span />
      </div>
      <div className={styles.console}>
        <div className={styles.consoleHeader}>
          <span className={styles.avatar}>
            <AssistantRobotIcon className="size-6" />
          </span>
          <div className={styles.consoleName}>
            <p>مساعد تمكين</p>
            <span>عرض توضيحي</span>
          </div>
          <button
            type="button"
            className={styles.playback}
            onClick={() => setPlayOverride(!playing)}
          >
            {playing ? (
              <span className={styles.pauseIcon} aria-hidden="true" />
            ) : (
              <PlayCircleIcon className="size-3.5" />
            )}
            {playing ? "إيقاف العرض" : "تشغيل العرض"}
          </button>
        </div>

        <div
          className={styles.conversation}
          id="tamkeen-assistant-example"
          aria-live={playing ? "off" : "polite"}
          aria-atomic="true"
        >
          <div key={activeIndex} className={styles.messages}>
            <p className={styles.question}>{active.question}</p>
            <div className={styles.answerWrap}>
              {playing && (
                <span className={styles.typing} aria-hidden="true">
                  <i />
                  <i />
                  <i />
                </span>
              )}
              <div className={styles.answer}>
                <p>{active.answer}</p>
                <div className={styles.detail}>
                  <active.icon />
                  <span>{active.detail}</span>
                  {activeIndex === 1 && (
                    <>
                      <span
                        className={styles.progressTrack}
                        role="progressbar"
                        aria-label={active.detail}
                        aria-valuenow={60}
                        aria-valuetext="٦٠٪"
                      >
                        <span />
                      </span>
                      <strong>٦٠٪</strong>
                    </>
                  )}
                </div>
              </div>
            </div>
          </div>
        </div>

        <div className={styles.examples} role="group" aria-label="اختار مثال">
          {examples.map(({ label, icon: Icon }, index) => (
            <button
              key={label}
              type="button"
              className={styles.example}
              aria-pressed={index === activeIndex}
              aria-controls="tamkeen-assistant-example"
              onClick={() => {
                setActiveIndex(index);
                setPlayOverride(false);
              }}
            >
              <Icon />
              {label}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
