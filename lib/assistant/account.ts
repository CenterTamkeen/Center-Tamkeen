import {
  type AssistantLink,
  type AssistantPrompt,
  type AssistantReply,
  type AssistantTask,
} from "@/lib/assistant/contracts";
import {
  assistantCourseCard,
  summarizeStudyPlan,
  type AssistantCourse,
  type AssistantStudyPlan,
} from "@/lib/assistant/student-courses";

export const activationLink = { label: "فعّل الكورس", href: "/activate-code" };
export const contactLink = { label: "كلم دعم تمكين", href: "/contact" };
export const profileLink = { label: "افتح ملفك الشخصي", href: "/profile" };
export const catalogLink = { label: "تصفّح الكورسات", href: "/courses" };
export const passwordLink = {
  label: "غيّر كلمة المرور",
  href: "/profile#change-password",
};

export function assistantPrompt(
  task: AssistantTask,
  label: string,
  course?: { id: string; title: string },
): AssistantPrompt {
  return {
    task,
    label,
    question: course ? `${label} · ${course.title}` : label,
    courseId: course?.id,
  };
}

const overviewLinks = [catalogLink, activationLink];
const dashboardLink = { label: "افتح لوحة الطالب", href: "/dashboard/student" };

export function replyWithCourseChoices(
  answer: string,
  task: AssistantTask,
  courses: AssistantCourse[],
  question?: string,
): AssistantReply {
  return {
    answer,
    prompts: courses.slice(0, 8).map(({ id, title }) => ({
      label: title,
      question: question ?? title,
      courseId: id,
      task,
    })),
    links: courses.length > 8 ? [dashboardLink] : undefined,
  };
}

export function replyWithAccountActions(
  task: AssistantTask,
  fullName: string,
  courses: AssistantCourse[],
): AssistantReply | undefined {
  switch (task) {
    case "profile":
      return {
        answer: `اسمك المسجّل في تمكين هو ${fullName}. تقدر تراجع بياناتك وتعدّلها من ملفك الشخصي.`,
        links: [profileLink],
        prompts: [assistantPrompt("subscriptions", "اعرض اشتراكاتي")],
      };
    case "subscriptions":
      return {
        answer: courses.length
          ? `عندك ${courses.length.toLocaleString("ar-EG")} كورس متاح في اشتراكاتك.`
          : "مفيش كورسات متفعّلة ومتاحة في حسابك دلوقتي.",
        courses: courses.map(assistantCourseCard),
        links: courses.length ? [dashboardLink] : overviewLinks,
        prompts: courses.length
          ? [
              assistantPrompt("progress", "شوف نسبة تقدّمي"),
              assistantPrompt("resume", "كمّل مذاكرتي"),
            ]
          : undefined,
      };
    case "activation":
      return {
        answer:
          "لو معاك كود من فريق تمكين، افتح صفحة التفعيل واكتب الكود هناك. لو محتاج الكود أو واجهتك مشكلة في التفعيل، كلم فريق الدعم.",
        links: [activationLink, contactLink],
      };
    case "password":
      return {
        answer:
          "تقدر تغيّر كلمة المرور من ملفك الشخصي لو معاك كلمة المرور الحالية. لو نسيتها، استخدم «نسيت كلمة المرور؟» من شاشة تسجيل الدخول أو كلم فريق تمكين.",
        links: [passwordLink, contactLink],
      };
    case "contact":
      return {
        answer: "من صفحة التواصل تقدر توصل لفريق تمكين وتشرح لهم طلبك.",
        links: [contactLink],
      };
  }
}

export function replyWithStudyPlan(
  study: AssistantStudyPlan,
  course: AssistantCourse | undefined,
  resume: boolean,
): AssistantReply {
  if (!study.length) {
    return {
      answer: "مفيش كورسات متاحة في حسابك دلوقتي عشان أعرض تقدمك أو أفتح حصة.",
      links: overviewLinks,
    };
  }
  const plan = course ? study.filter(({ id }) => course.id === id) : study;
  if (course && !plan.length) {
    return {
      answer: `كورس «${course.title}» غير متاح لحسابك دلوقتي.`,
      links: [contactLink],
      prompts: [assistantPrompt("status", "راجع حالة الاشتراك", course)],
    };
  }

  const {
    progress: { lessonCount, completedLessons, progressPercent },
    resumeCourse: next,
  } = summarizeStudyPlan(plan);
  const fmt = (value: number) => value.toLocaleString("ar-EG");
  if (!resume) {
    const subject = course ? `في كورس «${course.title}»` : "في كورساتك المتاحة";
    return {
      answer: lessonCount
        ? `تقدّمك ${subject} ${fmt(progressPercent)}٪. خلّصت ${fmt(completedLessons)} من ${fmt(lessonCount)} حصة، وفاضل لك ${fmt(lessonCount - completedLessons)}.`
        : `لسه مفيش حصص مضافة ${subject}.`,
      courses: plan.map(({ id, title, href, progress }) => ({
        id,
        title,
        href,
        progress,
      })),
      prompts: plan.some(({ nextLesson }) => nextLesson)
        ? [assistantPrompt("resume", "كمّل مذاكرتي", course)]
        : undefined,
      courseId: course?.id,
    };
  }

  if (!next?.nextLesson) {
    const answer = !lessonCount
      ? "لسه مفيش حصص مضافة."
      : lessonCount === completedLessons
        ? "أنت خلّصت كل الحصص في النطاق ده."
        : "الحصص المتبقية مش متاحة للتشغيل دلوقتي. تقدر تراجع الكورس أو تكلم فريق تمكين.";
    const links: AssistantLink[] =
      lessonCount > completedLessons ? [contactLink] : [];
    return {
      answer,
      links,
      courses: plan.map(({ id, title, href }) => ({ id, title, href })),
      courseId: course?.id,
    };
  }
  return {
    answer: `تقدر تكمّل من حصة «${next.nextLesson.title}» في كورس «${next.title}».`,
    links: [
      { label: "كمّل الحصة", href: next.nextLesson.href },
      { label: "افتح الكورس", href: next.href },
    ],
    prompts: [assistantPrompt("progress", "شوف تقدّمي في الكورس", next)],
    courseId: next.id,
  };
}

export function curriculumChoiceReply(
  courses: AssistantCourse[],
  question: string,
): AssistantReply {
  if (!courses.length)
    return {
      answer: "تقدر تسأل عن المنهج بعد تفعيل اشتراك في كورس.",
      links: overviewLinks,
    };
  return replyWithCourseChoices(
    "اختار الكورس اللي تقصد شرحه، أو اكتب اسمه في سؤالك.",
    "curriculum",
    courses,
    question,
  );
}
