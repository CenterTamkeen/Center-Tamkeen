export function getLessonCompletion(
  lessonCount: number,
  completedLessons: number,
) {
  return {
    lessonCount,
    completedLessons,
    progressPercent:
      lessonCount > 0 ? Math.round((completedLessons / lessonCount) * 100) : 0,
  };
}
