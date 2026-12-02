export const assistantQuestionLimit = 1200;
export const curriculumTextLimit = 24000;

export type AssistantMode = "support" | "curriculum";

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
export type AssistantCourseOptions = Record<
  AssistantMode,
  AssistantCourseOption[]
>;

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

export type AssistantLink = { label: string; href: string };

export type AssistantReply = {
  answer: string;
  links?: AssistantLink[];
  accountStatus?: string;
};
