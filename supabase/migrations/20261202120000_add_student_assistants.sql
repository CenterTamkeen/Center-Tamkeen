create extension if not exists vector with schema extensions;

create table public.assistant_lesson_sources (
  lesson_id uuid primary key references public.lessons(id) on delete cascade,
  course_id uuid not null references public.courses(id) on delete cascade,
  content text not null check (char_length(content) between 60 and 24000),
  updated_at timestamptz not null default now()
);

create table public.assistant_lesson_chunks (
  lesson_id uuid not null references public.assistant_lesson_sources(lesson_id) on delete cascade,
  chunk_index integer not null,
  content text not null check (char_length(content) between 1 and 1500),
  embedding extensions.vector(1024) not null,
  primary key (lesson_id, chunk_index)
);

create index assistant_lesson_sources_course_idx
  on public.assistant_lesson_sources (course_id);

create table public.assistant_request_limits (
  profile_id uuid primary key references public.profiles(id) on delete cascade,
  window_started_at timestamptz not null,
  requests integer not null
);

alter table public.assistant_lesson_sources enable row level security;
alter table public.assistant_lesson_chunks enable row level security;
alter table public.assistant_request_limits enable row level security;

revoke all on public.assistant_lesson_sources, public.assistant_lesson_chunks,
  public.assistant_request_limits from public, anon, authenticated;

create function public.assistant_consume_request(request_profile_id uuid)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.assistant_request_limits as usage (profile_id, window_started_at, requests)
  values (request_profile_id, now(), 1)
  on conflict (profile_id) do update
  set requests = case when usage.window_started_at <= now() - interval '1 minute'
      then 1 else usage.requests + 1 end,
    window_started_at = case when usage.window_started_at <= now() - interval '1 minute'
      then now() else usage.window_started_at end
  where usage.window_started_at <= now() - interval '1 minute' or usage.requests < 8;
  return found;
end;
$$;

create function public.assistant_get_lesson_source(target_course_id uuid, target_lesson_id uuid)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select source.content
  from public.assistant_lesson_sources source
  join public.lessons lesson on lesson.id = source.lesson_id and lesson.course_id = source.course_id
  where source.lesson_id = target_lesson_id
    and source.course_id = target_course_id
    and public.owns_course(target_course_id);
$$;

create function public.assistant_replace_lesson_source(
  target_course_id uuid, target_lesson_id uuid, source_content text, source_chunks jsonb
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.owns_course(target_course_id) then
    raise exception 'Course not owned by caller' using errcode = '42501';
  end if;

  perform 1 from public.lessons
  where id = target_lesson_id and course_id = target_course_id
  for update;
  if not found then
    raise exception 'Lesson is not in this course' using errcode = '42501';
  end if;

  if source_content is null then
    delete from public.assistant_lesson_sources where lesson_id = target_lesson_id;
    return;
  end if;

  if coalesce(jsonb_typeof(source_chunks), '') <> 'array'
    or jsonb_array_length(source_chunks) not between 1 and 40 then
    raise exception 'Invalid curriculum chunks' using errcode = '22023';
  end if;

  insert into public.assistant_lesson_sources (lesson_id, course_id, content)
  values (target_lesson_id, target_course_id, source_content)
  on conflict (lesson_id) do update
  set course_id = excluded.course_id, content = excluded.content, updated_at = now();

  delete from public.assistant_lesson_chunks where lesson_id = target_lesson_id;
  insert into public.assistant_lesson_chunks (lesson_id, chunk_index, content, embedding)
  select target_lesson_id, position::integer, chunk->>'content',
    (chunk->>'embedding')::extensions.vector(1024)
  from jsonb_array_elements(source_chunks) with ordinality as input(chunk, position);
end;
$$;

-- A transcript belongs to the course where it was added. Moving a lesson
-- invalidates that transcript so it can't appear in the destination course.
create function public.assistant_remove_moved_lesson_source()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  delete from public.assistant_lesson_sources where lesson_id = new.id;
  return new;
end;
$$;

create trigger assistant_remove_moved_lesson_source
after update of course_id on public.lessons
for each row when (old.course_id is distinct from new.course_id)
execute function public.assistant_remove_moved_lesson_source();

create function public.assistant_search_curriculum(
  target_course_id uuid, requesting_student_id uuid, question_embedding extensions.vector(1024)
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
    and public.can_access_course(target_course_id, requesting_student_id)
    and (chunk.embedding operator(extensions.<=>) question_embedding) <= 0.58
  order by chunk.embedding operator(extensions.<=>) question_embedding,
    chunk.lesson_id, chunk.chunk_index
  limit 5;
$$;

revoke execute on function public.assistant_consume_request(uuid),
  public.assistant_get_lesson_source(uuid, uuid),
  public.assistant_replace_lesson_source(uuid, uuid, text, jsonb),
  public.assistant_remove_moved_lesson_source(),
  public.assistant_search_curriculum(uuid, uuid, extensions.vector)
  from public, anon, authenticated, service_role;

grant execute on function public.assistant_get_lesson_source(uuid, uuid),
  public.assistant_replace_lesson_source(uuid, uuid, text, jsonb) to authenticated;
grant execute on function public.assistant_consume_request(uuid),
  public.assistant_search_curriculum(uuid, uuid, extensions.vector) to service_role;
