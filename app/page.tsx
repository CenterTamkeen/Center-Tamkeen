import Link from "next/link";
import Image from "next/image";

import { getPublicHeroAnnouncements } from "@/lib/announcements/data";
import { AssistantShowcase } from "@/components/site/assistant-showcase";
import { HeroAnnouncementsSlider } from "@/components/site/hero-announcements-slider";
import { SiteFooter } from "@/components/site/site-footer";
import { SiteHeader } from "@/components/site/site-header";
import { CourseCard } from "@/components/storefront/course-card";
import { EmptyState } from "@/components/storefront/empty-state";
import { ReviewCard } from "@/components/storefront/review-card";
import { AnimatedCounter } from "@/components/ui/animated-counter";
import { AssistantRobotIcon } from "@/components/ui/icons";
import { ScrollReveal } from "@/components/ui/scroll-reveal";
import { assistantsEnabled } from "@/lib/assistant/config";
import { getCurrentUserProfile, getRoleHomePath } from "@/lib/auth/roles";
import {
  absoluteUrl,
  siteDescription,
  siteName,
  siteTitle,
  siteUrl,
} from "@/lib/seo";
import {
  getCurrentStudentEnrollmentCourseIds,
  getFeaturedTeachers,
  getLatestCourses,
  getLatestReviews,
  getStorefrontStats,
  type ReviewSummary,
  type TeacherSummary,
} from "@/lib/storefront/data";

type SubjectIconName =
  | "physics"
  | "chemistry"
  | "math"
  | "biology"
  | "arabic"
  | "english"
  | "second-language"
  | "history"
  | "geography"
  | "philosophy"
  | "psychology"
  | "economics"
  | "integrated-science"
  | "programming"
  | "religion"
  | "national"
  | "geology";

const subjects: {
  title: string;
  descriptor: string;
  accent: string;
  icon: SubjectIconName;
}[] = [
  {
    title: "الفيزياء",
    descriptor: "فهم القوانين والتطبيقات",
    accent: "#65bdf5",
    icon: "physics",
  },
  {
    title: "الكيمياء",
    descriptor: "تجارب ومفاهيم ببساطة",
    accent: "#f3c95d",
    icon: "chemistry",
  },
  {
    title: "الرياضيات",
    descriptor: "حل المسائل خطوة بخطوة",
    accent: "#8bd17c",
    icon: "math",
  },
  {
    title: "الأحياء",
    descriptor: "اكتشف أسرار الحياة",
    accent: "#55d2c1",
    icon: "biology",
  },
  {
    title: "العربي",
    descriptor: "لغة وبلاغة ونصوص",
    accent: "#e98d9a",
    icon: "arabic",
  },
  {
    title: "الإنجليزي",
    descriptor: "طوّر مهاراتك بثقة",
    accent: "#b39afd",
    icon: "english",
  },
  {
    title: "اللغة الثانية",
    descriptor: "فرنساوي وألماني ولغات أكثر",
    accent: "#f59a68",
    icon: "second-language",
  },
  {
    title: "التاريخ",
    descriptor: "افهم الأحداث وصنّاعها",
    accent: "#d7a35d",
    icon: "history",
  },
  {
    title: "الجغرافيا",
    descriptor: "اقرأ العالم من حولك",
    accent: "#5fb8a5",
    icon: "geography",
  },
  {
    title: "الفلسفة والمنطق",
    descriptor: "فكّر وحلّل بوضوح",
    accent: "#c18cf0",
    icon: "philosophy",
  },
  {
    title: "علم النفس والاجتماع",
    descriptor: "افهم الإنسان والمجتمع",
    accent: "#ed8caf",
    icon: "psychology",
  },
  {
    title: "الاقتصاد والإحصاء",
    descriptor: "أرقام وقرارات أذكى",
    accent: "#78c878",
    icon: "economics",
  },
  {
    title: "العلوم المتكاملة",
    descriptor: "علوم مترابطة في مادة واحدة",
    accent: "#54c5e8",
    icon: "integrated-science",
  },
  {
    title: "البرمجة والذكاء الاصطناعي",
    descriptor: "مهارات المستقبل تبدأ هنا",
    accent: "#68a7f5",
    icon: "programming",
  },
  {
    title: "التربية الدينية",
    descriptor: "قيم ومعرفة وبناء شخصية",
    accent: "#d8bb68",
    icon: "religion",
  },
  {
    title: "التربية الوطنية",
    descriptor: "انتماء ووعي ومسؤولية",
    accent: "#e67c78",
    icon: "national",
  },
  {
    title: "الجيولوجيا",
    descriptor: "الأرض وثرواتها وتكوينها",
    accent: "#b88a68",
    icon: "geology",
  },
];

function SubjectIcon({ name }: { name: SubjectIconName }) {
  const iconProps = {
    width: 24,
    height: 24,
    viewBox: "0 0 24 24",
    fill: "none",
    stroke: "currentColor",
    strokeWidth: 1.8,
    strokeLinecap: "round",
    strokeLinejoin: "round",
    "aria-hidden": true,
  } as const;

  switch (name) {
    case "physics":
      return (
        <svg {...iconProps}>
          <circle cx="12" cy="12" r="2.3" />
          <path d="M20 12c0 2-3.6 3.6-8 3.6S4 14 4 12s3.6-3.6 8-3.6 8 1.6 8 3.6Z" />
          <path d="M15.2 5.2c1.7 1.1 1.2 5-.9 8.6s-5 5.6-6.7 4.6-1.2-5 .9-8.6 5-5.7 6.7-4.6Z" />
        </svg>
      );
    case "chemistry":
      return (
        <svg {...iconProps}>
          <path d="M9 3h6M10 3v6l-5.4 9.2A1.8 1.8 0 0 0 6.2 21h11.6a1.8 1.8 0 0 0 1.6-2.8L14 9V3" />
          <path d="M7.2 16h9.6" />
        </svg>
      );
    case "math":
      return (
        <svg {...iconProps}>
          <path d="M7 4h10l-9.5 16M7 20h10M9 7h.01M13 14h.01" />
        </svg>
      );
    case "biology":
      return (
        <svg {...iconProps}>
          <path d="M20 4C10 4 5 8.5 5 15c0 2.8 2 5 5 5 6.5 0 10-5 10-16Z" />
          <path d="M4 20c4-4 7.2-7 12-10" />
        </svg>
      );
    case "arabic":
      return (
        <svg {...iconProps}>
          <text
            x="12"
            y="17"
            textAnchor="middle"
            fill="currentColor"
            stroke="none"
            fontSize="14"
            fontWeight="800"
          >
            ع
          </text>
        </svg>
      );
    case "english":
      return (
        <svg {...iconProps}>
          <text
            x="12"
            y="16"
            textAnchor="middle"
            fill="currentColor"
            stroke="none"
            fontSize="9"
            fontWeight="800"
          >
            EN
          </text>
        </svg>
      );
    case "second-language":
      return (
        <svg {...iconProps}>
          <text
            x="12"
            y="16"
            textAnchor="middle"
            fill="currentColor"
            stroke="none"
            fontSize="9"
            fontWeight="800"
          >
            2L
          </text>
        </svg>
      );
    case "history":
      return (
        <svg {...iconProps}>
          <path d="m4 8 8-4 8 4M5 9h14M6 9v8M10 9v8M14 9v8M18 9v8M4 19h16" />
        </svg>
      );
    case "geography":
      return (
        <svg {...iconProps}>
          <circle cx="12" cy="12" r="8.5" />
          <path d="M3.8 12h16.4M12 3.5c2 2.3 3 5.1 3 8.5s-1 6.2-3 8.5c-2-2.3-3-5.1-3-8.5s1-6.2 3-8.5Z" />
        </svg>
      );
    case "philosophy":
      return (
        <svg {...iconProps}>
          <path d="M9 18h6M10 21h4M8.5 14.5a5.2 5.2 0 1 1 7 0c-.9.8-1.3 1.8-1.5 3.5h-4c-.2-1.7-.6-2.7-1.5-3.5Z" />
          <path d="M12 6v3M10.5 7.5h3" />
        </svg>
      );
    case "psychology":
      return (
        <svg {...iconProps}>
          <path d="M9.2 4.5A3 3 0 0 0 6 7.4a3 3 0 0 0-1.2 5.7A3.1 3.1 0 0 0 8 17.7a3 3 0 0 0 5.5.7 3 3 0 0 0 5.5-1 3.1 3.1 0 0 0 2-4.3A3 3 0 0 0 20 7.3a3.1 3.1 0 0 0-4.5-2.6 3.2 3.2 0 0 0-6.3-.2Z" />
          <path d="M12 6v12M8 9.5h2M14 8h2M14 14h2M8 15h2" />
        </svg>
      );
    case "economics":
      return (
        <svg {...iconProps}>
          <path d="M4 19V5M4 19h16M7 15l3-3 3 2 5-6" />
          <path d="M15 8h3v3" />
        </svg>
      );
    case "integrated-science":
      return (
        <svg {...iconProps}>
          <path d="m12 3 7.8 4.5v9L12 21l-7.8-4.5v-9L12 3Z" />
          <circle cx="12" cy="12" r="2" />
          <path d="m7.5 7.5 2.8 2.8M16.5 7.5l-2.8 2.8M7.5 16.5l2.8-2.8M16.5 16.5l-2.8-2.8" />
        </svg>
      );
    case "programming":
      return (
        <svg {...iconProps}>
          <path d="m8 8-4 4 4 4M16 8l4 4-4 4M14 5l-4 14" />
        </svg>
      );
    case "religion":
      return (
        <svg {...iconProps}>
          <path d="M12 3a8.5 8.5 0 1 0 8.5 8.5A6.5 6.5 0 1 1 12 3Z" />
          <path d="M17.5 5.5v4M15.5 7.5h4" />
        </svg>
      );
    case "national":
      return (
        <svg {...iconProps}>
          <path d="M5 21V4M5 5c4-3 7 3 14 0v9c-7 3-10-3-14 0" />
          <path d="M3 21h4" />
        </svg>
      );
    case "geology":
      return (
        <svg {...iconProps}>
          <path d="m3 19 6-8 3 4 3-5 6 9H3Z" />
          <path d="m9 11 2-3 2 3M5 19h14" />
        </svg>
      );
  }
}

const features = [
  {
    title: "مدرسين متخصصين",
    text: "اختار مدرسك وشوف كورساته وتفاصيله قبل الاشتراك.",
    icon: "👥",
  },
  {
    title: "محتوى منظم",
    text: "كل كورس متقسم لحصص واضحة ومتابعة سهلة.",
    icon: "▷",
  },
  {
    title: "حساب طالب",
    text: "بوابة للطالب لمتابعة الاشتراكات والكورسات المفعلة.",
    icon: "▣",
  },
  {
    title: "إدارة قوية",
    text: "لوحات للمدرس والإدارة لمتابعة الكورسات والطلاب.",
    icon: "↗",
  },
];

const steps = [
  ["01", "سجّل حسابك", "أنشئ حساب طالب وادخل على المنصة."],
  ["02", "اختار كورسك", "تصفح المواد والمدرسين واختار المناسب."],
  ["03", "فعّل بالكود", "ادخل كود التفعيل وابدأ متابعة الحصص من مكان واحد."],
];

export default async function Home() {
  const [teachers, courses, reviews, session, announcements, stats] =
    await Promise.all([
      getFeaturedTeachers(6),
      getLatestCourses(6),
      getLatestReviews(12),
      getCurrentUserProfile(),
      getPublicHeroAnnouncements(),
      getStorefrontStats(),
    ]);
  const dashboardHref = session ? getRoleHomePath(session.profile.role) : null;
  const showAssistant = assistantsEnabled();
  const enrolledCourseIds = new Set(
    await getCurrentStudentEnrollmentCourseIds(
      courses.map((course) => course.id),
    ),
  );
  const structuredData = {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "EducationalOrganization",
        "@id": `${siteUrl}/#organization`,
        name: siteName,
        alternateName: ["تمكين", "مبادرة تمكين", "منصة تمكين", "Tamkeen"],
        url: siteUrl,
        logo: absoluteUrl("/Logo/tamkeen-transparent.png"),
        description: siteDescription,
        areaServed: "EG",
        sameAs: ["https://www.facebook.com/share/1b84HsBzqi/"],
        contactPoint: {
          "@type": "ContactPoint",
          telephone: "+201111901562",
          contactType: "customer support",
          areaServed: "EG",
          availableLanguage: ["Arabic"],
        },
      },
      {
        "@type": "WebSite",
        "@id": `${siteUrl}/#website`,
        name: siteTitle,
        alternateName: ["تمكين", "مبادرة تمكين", "منصة تمكين"],
        url: siteUrl,
        description: siteDescription,
        inLanguage: "ar-EG",
        publisher: {
          "@id": `${siteUrl}/#organization`,
        },
        potentialAction: {
          "@type": "SearchAction",
          target: `${siteUrl}/courses?q={search_term_string}`,
          "query-input": "required name=search_term_string",
        },
      },
    ],
  };

  return (
    <>
      <SiteHeader />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(structuredData) }}
      />
      <main>
        <section
          className="border-border/60 relative overflow-hidden border-b"
          style={{ background: "var(--hero-wash-background)" }}
        >
          <div className="absolute inset-0 bg-[radial-gradient(circle_at_18%_18%,rgb(22_138_117/0.08),transparent_28%),radial-gradient(circle_at_78%_30%,rgb(245_197_24/0.12),transparent_24%)]" />
          <div className="container-page relative grid min-h-[860px] items-center gap-14 py-24 lg:grid-cols-[1fr_580px] lg:py-32">
            <div className="max-w-4xl space-y-8">
              <div className="chip">منصة تعليمية لطلاب الثانوية العامة</div>
              <div className="space-y-4">
                <h1 className="heading-gradient text-5xl leading-tight font-black sm:text-6xl lg:text-7xl">
                  ابدأ رحلتك في تمكين بثقة وتنظيم
                </h1>
                <p className="text-foreground/65 max-w-3xl text-xl leading-10">
                  كورسات منظمة، مدرسين متخصصين، وتجربة عربية بسيطة تساعدك توصل
                  للمادة والمدرس المناسب بسرعة.
                </p>
              </div>
              <div className="flex flex-wrap gap-3">
                <Link href="/courses" className="btn-primary px-7 py-3.5">
                  تصفح الكورسات
                </Link>
                {showAssistant && (
                  <Link
                    href="#tamkeen-assistant"
                    className="btn-secondary group gap-2.5 px-6 py-3.5"
                  >
                    <AssistantRobotIcon className="size-5 motion-safe:transition-transform motion-safe:group-hover:-rotate-12" />
                    شوف مساعد تمكين
                  </Link>
                )}
              </div>
            </div>

            <div className="grid gap-4">
              <HeroAnnouncementsSlider announcements={announcements} />
              <div className="grid grid-cols-2 gap-4">
                <div className="rounded-2xl bg-[#eefbf5] p-5">
                  <p className="text-primary-700 text-3xl font-black">
                    <AnimatedCounter target={stats.totalTeachers} />+
                  </p>
                  <p className="text-foreground/55 mt-1 text-sm font-bold">
                    مدرس متاح
                  </p>
                </div>
                <div className="rounded-2xl bg-[#fff8df] p-5">
                  <p className="text-accent-700 text-3xl font-black">
                    <AnimatedCounter target={stats.totalCourses} />+
                  </p>
                  <p className="text-foreground/55 mt-1 text-sm font-bold">
                    كورس منشور
                  </p>
                </div>
              </div>
            </div>
          </div>
        </section>

        {showAssistant && <AssistantShowcase role={session?.profile.role} />}

        <section id="teachers" className="container-page py-20">
          <SectionTitle
            eyebrow="المدرسين"
            title="اختار مدرسك وابدأ"
            href="/teachers"
          />
          {teachers.length > 0 ? (
            <TeachersMarquee teachers={teachers} />
          ) : (
            <EmptyState
              title="لسه مفيش مدرسين ظاهرين"
              description="بعد إضافة المدرسين وتفعيلهم، هيظهروا هنا تلقائيًا."
            />
          )}
        </section>

        <section className="bg-white/40 py-20 backdrop-blur-sm">
          <div className="container-page">
            <SectionTitle eyebrow="الكورسات" title="أحدث الكورسات المنشورة" />
            {courses.length > 0 ? (
              <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
                {courses.map((course, i) => (
                  <ScrollReveal key={course.id} delay={i * 0.06}>
                    <CourseCard
                      course={course}
                      isEnrolled={enrolledCourseIds.has(course.id)}
                    />
                  </ScrollReveal>
                ))}
              </div>
            ) : (
              <EmptyState
                title="لسه مفيش كورسات منشورة"
                description="أول ما المدرسين ينشروا كورساتهم، هتظهر هنا."
              />
            )}
          </div>
        </section>

        <section id="reviews" className="container-page py-20">
          <SectionTitle
            eyebrow="التقييمات"
            title="آراء الطلاب"
            showLink={false}
          />
          {reviews.length > 0 ? (
            <ReviewsMarquee reviews={reviews} />
          ) : (
            <EmptyState
              title="لسه مفيش تقييمات"
              description="بعد اشتراك الطلاب وكتابة تقييماتهم، هنستعرض أحدث الآراء هنا."
            />
          )}
        </section>

        <section className="container-page py-14">
          <div className="grid gap-4 sm:grid-cols-3">
            {[
              ["500+", "طالب مستهدف"],
              ["50+", "حصة تعليمية"],
              ["24/7", "وصول للمحتوى"],
            ].map(([value, label]) => (
              <ScrollReveal key={label}>
                <div className="group hover:bg-primary-50 relative overflow-hidden rounded-2xl bg-white/50 p-6 text-center backdrop-blur-sm transition-all duration-300 hover:-translate-y-1 hover:shadow-[var(--shadow-card-hover)]">
                  <div className="bg-primary-500 absolute inset-x-6 top-0 h-1 origin-center scale-x-0 rounded-b-full transition-transform duration-300 group-hover:scale-x-100" />
                  <p className="text-primary-900 text-3xl font-black">
                    {value}
                  </p>
                  <p className="text-foreground/55 group-hover:text-primary-700 mt-2 text-sm font-semibold transition-colors duration-300">
                    {label}
                  </p>
                </div>
              </ScrollReveal>
            ))}
          </div>
        </section>

        <section className="relative overflow-hidden py-16 sm:py-20 lg:py-24">
          <div className="pointer-events-none absolute inset-0">
            <div className="bg-primary-500/8 dark:bg-primary-400/8 absolute -top-32 right-[8%] h-80 w-80 rounded-full blur-3xl" />
            <div className="bg-accent-500/8 dark:bg-accent-400/7 absolute -bottom-40 left-[10%] h-96 w-96 rounded-full blur-3xl" />
            <div className="absolute inset-0 [background-image:radial-gradient(circle_at_center,rgb(22_138_117_/_0.16)_1px,transparent_1px)] [background-size:32px_32px] opacity-40 dark:opacity-25" />
          </div>

          <div className="container-page relative">
            <ScrollReveal>
              <div className="mx-auto mb-10 max-w-3xl text-center">
                <div className="bg-primary-50/80 text-primary-700 dark:border-primary-400/20 dark:bg-primary-500/10 dark:text-primary-500 mb-4 inline-flex items-center gap-2 rounded-full border px-3 py-1.5 text-xs font-black">
                  <span className="bg-accent-400 h-1.5 w-1.5 rounded-full" />
                  <span>المواد الدراسية</span>
                </div>
                <h2 className="heading-gradient text-3xl font-black sm:text-4xl">
                  طريقك يبدأ من المادة المناسبة
                </h2>
                <p className="text-foreground/55 mt-3 leading-7">
                  اختار المادة، واستكشف الكورسات والمدرسين اللي هيساعدوك تبدأ
                  بثقة.
                </p>
              </div>
            </ScrollReveal>

            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
              {subjects.map((subject, index) => (
                <ScrollReveal key={subject.title} delay={index * 0.05}>
                  <Link
                    href={`/courses?subject=${encodeURIComponent(subject.title)}`}
                    aria-label={`استكشف كورسات ${subject.title}`}
                    className="group border-primary-100/70 dark:border-primary-300/15 relative flex min-h-44 overflow-hidden rounded-[1.5rem] border bg-white/70 p-5 shadow-[var(--shadow-card)] backdrop-blur-xl transition-all duration-500 hover:-translate-y-2 hover:shadow-[var(--shadow-card-hover)] dark:bg-white/[0.035]"
                  >
                    <div
                      className="absolute -top-14 -left-12 h-36 w-36 rounded-full opacity-20 blur-3xl transition-opacity duration-500 group-hover:opacity-45"
                      style={{ backgroundColor: subject.accent }}
                    />
                    <div
                      className="absolute right-5 bottom-0 left-5 h-px opacity-60"
                      style={{
                        background: `linear-gradient(90deg, transparent, ${subject.accent}, transparent)`,
                      }}
                    />

                    <div className="relative flex w-full flex-col justify-between gap-9">
                      <div className="flex items-center justify-between">
                        <span className="text-foreground/35 text-[11px] font-black tracking-[0.24em]">
                          {(index + 1).toString().padStart(2, "0")}
                        </span>
                        <span
                          className="flex h-12 min-w-12 items-center justify-center rounded-2xl border text-xs font-black shadow-sm transition duration-500 group-hover:scale-110 group-hover:rotate-6"
                          style={{
                            backgroundColor: `${subject.accent}14`,
                            borderColor: `${subject.accent}42`,
                            color: subject.accent,
                          }}
                        >
                          <SubjectIcon name={subject.icon} />
                        </span>
                      </div>

                      <div className="flex items-end justify-between gap-3">
                        <div>
                          <h3 className="text-foreground text-xl font-black">
                            {subject.title}
                          </h3>
                          <p className="text-foreground/45 mt-1 text-xs font-semibold">
                            {subject.descriptor}
                          </p>
                        </div>
                        <span className="text-foreground/30 group-hover:text-primary-500 shrink-0 transition-all duration-300 group-hover:-translate-x-1">
                          <svg
                            width="20"
                            height="20"
                            viewBox="0 0 24 24"
                            fill="none"
                            stroke="currentColor"
                            strokeWidth="2"
                            strokeLinecap="round"
                            strokeLinejoin="round"
                            aria-hidden="true"
                          >
                            <path d="M19 12H5M12 19l-7-7 7-7" />
                          </svg>
                        </span>
                      </div>
                    </div>
                  </Link>
                </ScrollReveal>
              ))}
            </div>

            <ScrollReveal delay={0.25}>
              <div className="mt-10 flex justify-center">
                <Link href="/courses" className="btn-primary gap-2 px-5 py-3">
                  استعرض كل الكورسات
                  <svg
                    width="17"
                    height="17"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2.5"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    aria-hidden="true"
                  >
                    <path d="M19 12H5M12 19l-7-7 7-7" />
                  </svg>
                </Link>
              </div>
            </ScrollReveal>
          </div>
        </section>

        <section className="bg-white/40 py-20 backdrop-blur-sm">
          <div className="container-page">
            <ScrollReveal>
              <div className="mb-10 text-center">
                <p className="eyebrow">لماذا تمكين؟</p>
                <h2 className="text-primary-950 mt-2 text-3xl font-black">
                  كل ما تحتاجه في مكان واحد
                </h2>
              </div>
            </ScrollReveal>
            <div className="grid items-stretch gap-5 md:grid-cols-2 lg:grid-cols-4">
              {features.map((feature, index) => (
                <ScrollReveal key={feature.title} delay={index * 0.06}>
                  <article className="group flex h-full flex-col rounded-2xl bg-white/80 p-6 shadow-[var(--shadow-card)] backdrop-blur-sm transition-all duration-300 hover:-translate-y-1 hover:shadow-[var(--shadow-card-hover)]">
                    <div className="bg-primary-50 text-primary-700 mb-5 flex h-12 w-12 items-center justify-center rounded-2xl text-xl transition-transform duration-300 group-hover:scale-110 group-hover:-rotate-3">
                      {feature.icon}
                    </div>
                    <h3 className="group-hover:text-primary-700 text-lg font-black transition-colors duration-300">
                      {feature.title}
                    </h3>
                    <p className="text-foreground/55 mt-3 text-sm leading-7">
                      {feature.text}
                    </p>
                  </article>
                </ScrollReveal>
              ))}
            </div>
          </div>
        </section>

        <section className="container-page py-20">
          <ScrollReveal>
            <div className="mb-12 text-center">
              <p className="eyebrow">كيف تبدأ؟</p>
              <h2 className="text-primary-950 mt-2 text-3xl font-black">
                ثلاث خطوات فقط
              </h2>
            </div>
          </ScrollReveal>
          <div className="relative grid gap-6 md:grid-cols-3">
            <div className="from-primary-900/10 via-primary-900/35 to-primary-900/10 absolute top-15 right-[16.5%] left-[16.5%] hidden h-px bg-gradient-to-l md:block" />
            {steps.map(([number, title, text], index) => (
              <ScrollReveal key={number} delay={index * 0.08}>
                <div className="group hover:bg-primary-50/60 rounded-2xl p-5 text-center transition-all duration-300 hover:-translate-y-1 hover:shadow-[var(--shadow-card)]">
                  <div className="bg-primary-900 relative z-10 mx-auto flex h-20 w-20 items-center justify-center rounded-full text-2xl font-black text-white shadow-[var(--shadow-card)] ring-8 ring-white transition-transform duration-300 group-hover:scale-110">
                    {number}
                  </div>
                  <h3 className="group-hover:text-primary-700 mt-5 text-xl font-black transition-colors duration-300">
                    {title}
                  </h3>
                  <p className="text-foreground/55 mt-3 leading-7">{text}</p>
                </div>
              </ScrollReveal>
            ))}
          </div>
        </section>

        <section className="bg-primary-900 relative min-h-[520px] overflow-hidden py-24 text-white">
          <div className="absolute inset-0 bg-[radial-gradient(circle_at_20%_20%,rgb(245_197_24/0.18),transparent_28%),radial-gradient(circle_at_80%_70%,rgb(22_138_117/0.28),transparent_26%)]" />
          <div className="absolute inset-0 [background-image:radial-gradient(circle,rgb(255_255_255/0.5)_1px,transparent_1px)] [background-size:28px_28px] opacity-20" />
          <div className="pointer-events-none absolute inset-x-0 top-8 overflow-hidden">
            <TamkeenTextLoop className="text-white/8" />
          </div>
          <div className="pointer-events-none absolute inset-x-0 bottom-10 overflow-hidden">
            <TamkeenTextLoop className="text-white/6 [animation-direction:reverse]" />
          </div>
          <div className="container-page relative text-center">
            <ScrollReveal>
              <div className="relative z-10 mx-auto mt-20 max-w-3xl">
                <div className="mx-auto mb-6 inline-flex rounded-full border border-white/20 bg-white/10 px-4 py-2 text-sm font-black text-white/90 backdrop-blur">
                  ابدأ رحلتك التعليمية دلوقتي
                </div>
                <h2 className="text-4xl leading-tight font-black sm:text-5xl">
                  جاهز تختار كورسك وتبدأ؟
                </h2>
                <p className="mt-5 text-lg leading-8 text-white/75">
                  أنشئ حساب طالب أو تصفح الكورسات المتاحة، وكل حاجة هتفضل قدامك
                  حتى وأنت في آخر الصفحة.
                </p>
                <div className="mt-8 flex flex-wrap justify-center gap-3">
                  {dashboardHref ? (
                    <>
                      <Link
                        href={dashboardHref}
                        className="bg-accent-500 text-accent-foreground hover:bg-accent-400 inline-flex items-center justify-center rounded-xl px-7 py-3.5 text-sm font-black shadow-[var(--shadow-card)] transition-all duration-500 ease-out hover:-translate-y-1"
                      >
                        الدخول للوحة
                      </Link>
                      <Link
                        href="/profile"
                        className="inline-flex items-center justify-center rounded-xl border border-white/25 bg-white/10 px-7 py-3.5 text-sm font-black text-white backdrop-blur transition-all duration-500 ease-out hover:-translate-y-1 hover:bg-white/15"
                      >
                        الملف الشخصي
                      </Link>
                    </>
                  ) : (
                    <>
                      <Link
                        href="/signup"
                        className="bg-accent-500 text-accent-foreground hover:bg-accent-400 inline-flex items-center justify-center rounded-xl px-7 py-3.5 text-sm font-black shadow-[var(--shadow-card)] transition-all duration-500 ease-out hover:-translate-y-1"
                      >
                        إنشاء حساب طالب
                      </Link>
                      <Link
                        href="/login"
                        className="inline-flex items-center justify-center rounded-xl border border-white/20 px-7 py-3.5 text-sm font-black text-white/90 transition-all duration-500 ease-out hover:-translate-y-1 hover:bg-white/10"
                      >
                        تسجيل الدخول
                      </Link>
                    </>
                  )}
                  <Link
                    href="/courses"
                    className="inline-flex items-center justify-center rounded-xl border border-white/25 bg-white/10 px-7 py-3.5 text-sm font-black text-white backdrop-blur transition-all duration-500 ease-out hover:-translate-y-1 hover:bg-white/15"
                  >
                    تصفح الكورسات
                  </Link>
                </div>
              </div>
            </ScrollReveal>
          </div>
        </section>
      </main>
      <SiteFooter />
    </>
  );
}

function ReviewsMarquee({ reviews }: { reviews: ReviewSummary[] }) {
  const shouldAnimate = reviews.length > 1;
  const reviewGroups = shouldAnimate ? [reviews, reviews] : [reviews];

  return (
    <div className="relative overflow-hidden py-5" dir="ltr">
      {shouldAnimate ? (
        <>
          <div className="from-background pointer-events-none absolute inset-y-0 right-0 z-10 w-24 bg-gradient-to-l to-transparent" />
          <div className="from-background pointer-events-none absolute inset-y-0 left-0 z-10 w-24 bg-gradient-to-r to-transparent" />
        </>
      ) : null}
      <div
        className={
          shouldAnimate
            ? "tamkeen-teachers-marquee-track hover:[animation-play-state:paused]"
            : "flex flex-wrap justify-center gap-6"
        }
      >
        {reviewGroups.map((group, groupIndex) => (
          <div
            key={groupIndex}
            aria-hidden={groupIndex > 0}
            className={
              shouldAnimate
                ? "tamkeen-teachers-marquee-group"
                : "flex flex-wrap justify-center gap-6"
            }
          >
            {group.map((review) => (
              <div
                key={`${groupIndex}-${review.id}`}
                tabIndex={groupIndex > 0 ? -1 : undefined}
                dir="rtl"
                className="w-[min(82vw,23rem)] shrink-0"
              >
                <ReviewCard review={review} />
              </div>
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}

function TeachersMarquee({ teachers }: { teachers: TeacherSummary[] }) {
  const shouldAnimate = teachers.length > 1;
  const teacherGroups = shouldAnimate ? [teachers, teachers] : [teachers];

  return (
    <div className="relative overflow-hidden py-5" dir="ltr">
      {shouldAnimate ? (
        <>
          <div className="from-background pointer-events-none absolute inset-y-0 right-0 z-10 w-24 bg-gradient-to-l to-transparent" />
          <div className="from-background pointer-events-none absolute inset-y-0 left-0 z-10 w-24 bg-gradient-to-r to-transparent" />
        </>
      ) : null}
      <div
        className={`${
          shouldAnimate
            ? "tamkeen-teachers-marquee-track hover:[animation-play-state:paused]"
            : "flex flex-wrap justify-center gap-6"
        }`}
      >
        {teacherGroups.map((group, groupIndex) => (
          <div
            key={groupIndex}
            aria-hidden={groupIndex > 0}
            className={
              shouldAnimate
                ? "tamkeen-teachers-marquee-group"
                : "flex flex-wrap justify-center gap-6"
            }
          >
            {group.map((teacher) => {
              const name = teacher.profile?.full_name ?? "مدرس تمكين";
              const avatar = teacher.avatar_url ?? teacher.profile?.avatar_url;

              return (
                <Link
                  key={teacher.id}
                  href={`/teachers/${teacher.slug}`}
                  tabIndex={groupIndex > 0 ? -1 : undefined}
                  dir="rtl"
                  className="group relative flex w-56 shrink-0 flex-col items-center px-4 py-5 text-center transition-all duration-300 hover:-translate-y-1"
                >
                  <span className="bg-primary-600 absolute top-0 z-10 rounded-full px-4 py-1.5 text-xs font-black text-white shadow-[var(--shadow-card)] transition-transform duration-300 group-hover:-translate-y-1">
                    {teacher.subject}
                  </span>
                  <div className="bg-primary-50 relative mt-5 h-40 w-40 overflow-hidden rounded-full border-4 border-white shadow-[var(--shadow-card)] transition-transform duration-300 group-hover:scale-110">
                    {avatar ? (
                      <Image
                        src={avatar}
                        alt={name}
                        fill
                        sizes="160px"
                        className="object-cover"
                      />
                    ) : (
                      <div className="bg-primary-600 flex h-full items-center justify-center text-3xl font-black text-white">
                        {name.slice(0, 1)}
                      </div>
                    )}
                  </div>
                  <h3 className="text-foreground group-hover:text-primary-700 mt-5 line-clamp-2 min-h-14 text-lg leading-7 font-black transition-colors duration-300">
                    {name}
                  </h3>
                </Link>
              );
            })}
          </div>
        ))}
      </div>
    </div>
  );
}

function SectionTitle({
  eyebrow,
  title,
  href = "/courses",
  showLink = true,
}: {
  eyebrow: string;
  title: string;
  href?: string;
  showLink?: boolean;
}) {
  return (
    <ScrollReveal>
      <div className="mb-9 flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="eyebrow">{eyebrow}</p>
          <h2 className="text-primary-950 mt-2 text-3xl font-black">{title}</h2>
        </div>
        {showLink && (
          <Link href={href} className="btn-secondary px-4 py-2 text-xs">
            تصفح الكل
          </Link>
        )}
      </div>
    </ScrollReveal>
  );
}

function TamkeenTextLoop({ className }: { className: string }) {
  const words = Array.from({ length: 18 });

  return (
    <div className={`tamkeen-loop flex w-max ${className}`}>
      {[0, 1].map((group) => (
        <div key={group} className="flex shrink-0 gap-10 px-5">
          {words.map((_, index) => (
            <span key={`${group}-${index}`} className="text-4xl font-black">
              تمكين
            </span>
          ))}
        </div>
      ))}
    </div>
  );
}
