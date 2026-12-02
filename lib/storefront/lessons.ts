export function hasPlayableVideo(lesson: {
  bunny_video_id: string | null;
  youtube_video_id: string | null;
}) {
  return Boolean(lesson.bunny_video_id || lesson.youtube_video_id);
}
