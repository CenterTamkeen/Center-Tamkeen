create or replace function public.assistant_search_lesson(
  target_course_id uuid,
  target_lesson_id uuid,
  requesting_student_id uuid,
  question_embedding extensions.vector(1024)
)
returns table (lesson_id uuid, lesson_title text, content text)
language sql
stable
security definer
set search_path = ''
as $$
  select lesson.id, lesson.title, chunk.content
  from public.assistant_lesson_sources source
  join public.lessons lesson on lesson.id = source.lesson_id and lesson.course_id = source.course_id
  join public.assistant_lesson_chunks chunk on chunk.lesson_id = source.lesson_id
  where source.course_id = target_course_id
    and lesson.id = target_lesson_id
    and public.can_access_lesson(lesson.id, requesting_student_id)
    and (chunk.embedding operator(extensions.<=>) question_embedding) <= 0.58
  order by chunk.embedding operator(extensions.<=>) question_embedding,
    chunk.chunk_index
  limit 5;
$$;

revoke execute on function public.assistant_search_lesson(uuid, uuid, uuid, extensions.vector)
  from public, anon, authenticated;
grant execute on function public.assistant_search_lesson(uuid, uuid, uuid, extensions.vector)
  to service_role;
