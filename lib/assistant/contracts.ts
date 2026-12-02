export const assistantQuestionLimit = 1200;
export const curriculumTextLimit = 24000;

export const assistantSections = ["support", "curriculum"] as const;
export type AssistantSection = (typeof assistantSections)[number];
export const assistantModes = ["auto", ...assistantSections] as const;
export type AssistantMode = (typeof assistantModes)[number];

export const assistantTasks = [
  "profile",
  "subscriptions",
  "progress",
  "resume",
  "status",
  "playback",
  "activation",
  "password",
  "contact",
  "curriculum",
  "support",
] as const;
export type AssistantTask = (typeof assistantTasks)[number];

export const assistantPages = [
  "home",
  "catalog",
  "course",
  "lesson",
  "activation",
  "profile",
  "dashboard",
  "other",
] as const;

export const assistantPlaybackStates = [
  "processing",
  "opening",
  "player_open",
  "limit_reached",
  "unavailable",
] as const;

export type AssistantPage = (typeof assistantPages)[number];
export type AssistantPlayback = (typeof assistantPlaybackStates)[number];

export type AssistantPageContext = {
  page: AssistantPage;
  playback?: AssistantPlayback;
};

export type AssistantCourseOption = { id: string; title: string };
export type AssistantCourseOptions = {
  support: AssistantCourseOption[];
  curriculum: AssistantCourseOption[];
};

export type AssistantWelcome = AssistantCourseOptions & { fullName: string };

export const assistantHref = "/dashboard/student/assistant";

export type AssistantCourseContext = {
  course: AssistantCourseOption;
  lesson?: AssistantCourseOption;
};

export const assistantPageLabels: Record<AssistantPage, string> = {
  home: "الصفحة الرئيسية",
  catalog: "تصفح الكورسات",
  course: "صفحة الكورس",
  lesson: "صفحة الحصة",
  activation: "تفعيل بالكود",
  profile: "الملف الشخصي",
  dashboard: "لوحة الطالب",
  other: "صفحة على تمكين",
};

export const assistantPlaybackLabels: Record<AssistantPlayback, string> = {
  processing: "الفيديو قيد المعالجة",
  opening: "جارٍ فتح المشغل",
  player_open: "مشغل الحصة مفتوح",
  limit_reached: "وصلت لحد مرات التشغيل",
  unavailable: "المشغل واجه مشكلة في فتح الفيديو",
};

export type AssistantLink = { label: string; href: string; source?: boolean };

export type AssistantPrompt = {
  label: string;
  question: string;
  task?: AssistantTask;
  courseId?: string;
};

export type AssistantProgress = {
  lessonCount: number;
  completedLessons: number;
  progressPercent: number;
};

export type AssistantCourseCard = {
  id: string;
  title: string;
  href: string;
  progress?: AssistantProgress;
  nextLesson?: { title: string; href: string };
};

export type AssistantReply = {
  answer: string;
  links?: AssistantLink[];
  accountStatus?: string;
  prompts?: AssistantPrompt[];
  courses?: AssistantCourseCard[];
  courseId?: string;
};
