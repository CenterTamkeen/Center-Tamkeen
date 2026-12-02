import Link from "next/link";

import { ArrowUpRightIcon, AssistantRobotIcon } from "@/components/ui/icons";
import { assistantHref } from "@/lib/assistant/contracts";
import type { AppRole } from "@/lib/auth/roles";

import { AssistantShowcaseDemo } from "./assistant-showcase-demo";
import styles from "./assistant-showcase.module.css";

export function AssistantShowcase({ role }: { role?: AppRole }) {
  return (
    <section
      id="tamkeen-assistant"
      aria-labelledby="tamkeen-assistant-title"
      className={styles.section}
    >
      <div className="container-page relative">
        <div className={styles.layout}>
          <div className={styles.intro}>
            <p className={styles.eyebrow}>
              <AssistantRobotIcon className="size-5" />
              اول ايجنت في منصه تعليميه في مصر
            </p>
            <h2 id="tamkeen-assistant-title" className={styles.title}>
              اسأل عن الدرس.
              <span>وكمّل من مكانك.</span>
            </h2>
            <p className={styles.description}>
              مساعد ذكي معمول لطلاب الثانوية في مصر. لو في نقطة وقفت معاك، اسأله
              يشرحها من محتوى دروسك المتاح. ولو راجع تذاكر، اسأله عن تقدّمك أو
              خليه يوصّلك للحصة الجاية.
            </p>
            {(!role || role === "student") && (
              <div className={styles.actions}>
                <Link
                  href={role ? assistantHref : "/login"}
                  className={styles.cta}
                >
                  {role ? "افتح مساعد تمكين" : "سجّل دخولك وجرّب المساعد"}
                  <ArrowUpRightIcon className={styles.ctaArrow} />
                </Link>
                {!role && (
                  <Link href="/signup" className={styles.signup}>
                    اعمل حساب طالب
                  </Link>
                )}
              </div>
            )}
          </div>

          <AssistantShowcaseDemo />
        </div>
      </div>
    </section>
  );
}
