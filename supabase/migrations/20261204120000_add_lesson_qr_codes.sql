create table public.lesson_qr_batches (
  id uuid primary key default gen_random_uuid(),
  lesson_id uuid not null references public.lessons(id) on delete cascade,
  created_by_profile_id uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  unique (id, lesson_id)
);

create index lesson_qr_batches_lesson_idx
on public.lesson_qr_batches(lesson_id, created_at desc);

create table public.lesson_qr_codes (
  token uuid primary key default gen_random_uuid(),
  batch_id uuid not null,
  lesson_id uuid not null,
  position integer not null check (position between 1 and 200),
  used_at timestamptz,
  used_by_student_id uuid references public.students(id) on delete set null,
  foreign key (batch_id, lesson_id) references public.lesson_qr_batches(id, lesson_id) on delete cascade,
  unique (batch_id, position),
  unique (used_by_student_id, lesson_id),
  check (used_by_student_id is null or used_at is not null)
);

alter table public.lesson_qr_batches enable row level security;
alter table public.lesson_qr_codes enable row level security;
revoke all on public.lesson_qr_batches, public.lesson_qr_codes from public, anon, authenticated;
grant select on public.lesson_qr_batches, public.lesson_qr_codes to service_role;

create function public.can_access_lesson(
  lesson_uuid uuid,
  student_uuid uuid default public.current_student_id()
)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select (
    auth.role() = 'service_role'
    or public.is_admin()
    or student_uuid = public.current_student_id()
  ) and exists (
    select 1
    from public.lessons l
    join public.courses c on c.id = l.course_id
    join public.teachers t on t.id = c.teacher_id
    where l.id = lesson_uuid
      and c.is_published
      and t.is_active
      and (
        public.can_access_course(c.id, student_uuid)
        or (
          exists (
            select 1 from public.lesson_qr_codes qr
            where qr.lesson_id = l.id and qr.used_by_student_id = student_uuid
          )
          and not exists (
            select 1 from public.student_blocks sb
            where sb.student_id = student_uuid
              and (sb.teacher_id is null or sb.teacher_id = c.teacher_id)
          )
        )
      )
  );
$$;

revoke execute on function public.can_access_lesson(uuid, uuid) from public, anon;
grant execute on function public.can_access_lesson(uuid, uuid) to authenticated, service_role;

create policy "Students read individually activated lessons"
on public.lessons for select to authenticated
using (public.can_access_lesson(id));

create policy "Students read individually activated lesson attachments"
on public.lesson_attachments for select to authenticated
using (public.can_access_lesson(lesson_id));

create policy "Students read individually activated completed lesson quizzes"
on public.lesson_quiz_questions for select to authenticated
using (
  public.can_access_lesson(lesson_id)
  and exists (
    select 1 from public.lesson_progress lp
    where lp.lesson_id = lesson_quiz_questions.lesson_id
      and lp.student_id = public.current_student_id()
      and lp.status = 'completed'
  )
);

create function public.generate_lesson_qr_batch(lesson_uuid uuid, code_count integer)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  new_batch_id uuid;
begin
  if not public.is_admin() then
    raise exception 'Admin role required' using errcode = '42501';
  end if;

  if code_count is null or code_count not between 1 and 200 then
    raise exception 'Invalid QR count' using errcode = '22023';
  end if;

  insert into public.lesson_qr_batches (lesson_id, created_by_profile_id)
  select l.id, auth.uid()
  from public.lessons l
  where l.id = lesson_uuid
    and not l.is_free_preview
    and (l.bunny_video_id is not null or l.youtube_video_id is not null)
  returning id into new_batch_id;

  if not found then
    raise exception 'Lesson is unavailable for QR generation' using errcode = '22023';
  end if;

  insert into public.lesson_qr_codes (batch_id, lesson_id, position)
  select new_batch_id, lesson_uuid, n from generate_series(1, code_count) as n;

  return new_batch_id;
end;
$$;

revoke execute on function public.generate_lesson_qr_batch(uuid, integer) from public, anon;
grant execute on function public.generate_lesson_qr_batch(uuid, integer) to authenticated;

create function public.redeem_lesson_qr_code(qr_token uuid)
returns table (course_id uuid, lesson_id uuid, teacher_slug text)
language plpgsql
security definer
set search_path = public
as $$
declare
  student_uuid uuid := public.current_student_id();
  code_row public.lesson_qr_codes%rowtype;
  target record;
begin
  if public.current_user_role() is distinct from 'student'::public.app_role
    or student_uuid is null then
    return;
  end if;

  select qr.* into code_row
  from public.lesson_qr_codes qr
  where qr.token = qr_token
  for update;

  if not found or (
    code_row.used_at is not null and code_row.used_by_student_id is distinct from student_uuid
  ) then
    return;
  end if;

  select c.id as course_id, l.id as lesson_id, t.slug as teacher_slug
  into target
  from public.lessons l
  join public.courses c on c.id = l.course_id
  join public.teachers t on t.id = c.teacher_id
  where l.id = code_row.lesson_id
    and c.is_published
    and t.is_active
    and (l.bunny_video_id is not null or l.youtube_video_id is not null)
    and not exists (
      select 1 from public.student_blocks sb
      where sb.student_id = student_uuid
        and (sb.teacher_id is null or sb.teacher_id = c.teacher_id)
    );

  if not found then
    return;
  end if;

  if not public.can_access_lesson(target.lesson_id, student_uuid)
    and not exists (
      select 1 from public.lessons l where l.id = target.lesson_id and l.is_free_preview
    ) then
    begin
      update public.lesson_qr_codes qr
      set used_at = now(), used_by_student_id = student_uuid
      where qr.token = qr_token;
    exception when unique_violation then
      -- Another code for this lesson was redeemed by the same student.
      null;
    end;
  end if;

  return query select target.course_id, target.lesson_id, target.teacher_slug;
end;
$$;

revoke execute on function public.redeem_lesson_qr_code(uuid) from public, anon;
grant execute on function public.redeem_lesson_qr_code(uuid) to authenticated;

create function public.get_student_qr_lessons()
returns table (lesson_id uuid, lesson_title text, course_id uuid, course_title text, teacher_slug text)
language sql
stable
security definer
set search_path = public
as $$
  select l.id, l.title, c.id, c.title, t.slug
  from public.lesson_qr_codes qr
  join public.lessons l on l.id = qr.lesson_id
  join public.courses c on c.id = l.course_id
  join public.teachers t on t.id = c.teacher_id
  where qr.used_by_student_id = public.current_student_id()
    and public.can_access_lesson(l.id)
  order by qr.used_at desc;
$$;

revoke execute on function public.get_student_qr_lessons() from public, anon;
grant execute on function public.get_student_qr_lessons() to authenticated;

create or replace function public.record_lesson_playback(
  student_uuid uuid,
  course_uuid uuid,
  lesson_uuid uuid
)
returns table (
  allowed boolean,
  playback_count integer,
  playback_limit integer
)
language plpgsql
security definer
set search_path = public
as $$
declare
  next_count integer;
  course_playback_limit integer;
begin
  if not (auth.role() = 'service_role' or public.is_admin()) then
    raise exception 'record_lesson_playback is service-only';
  end if;

  select c.video_playback_limit
  into course_playback_limit
  from public.courses c
  join public.lessons l on l.course_id = c.id
  where c.id = course_uuid
    and l.id = lesson_uuid;

  if not found then
    return query select false, 0, null::integer;
    return;
  end if;

  if not public.can_access_lesson(lesson_uuid, student_uuid) then
    return query select false, 0, course_playback_limit;
    return;
  end if;

  insert into public.lesson_progress (
    student_id,
    course_id,
    lesson_id,
    status,
    watched_seconds,
    playback_count,
    last_playback_started_at,
    last_watched_at
  )
  values (
    student_uuid,
    course_uuid,
    lesson_uuid,
    'in_progress',
    0,
    1,
    now(),
    now()
  )
  on conflict (student_id, lesson_id)
  do update set
    playback_count = public.lesson_progress.playback_count + 1,
    last_playback_started_at = now(),
    last_watched_at = now()
  where course_playback_limit is null
    or public.lesson_progress.playback_count < course_playback_limit
  returning public.lesson_progress.playback_count into next_count;

  if next_count is null then
    select lp.playback_count
    into next_count
    from public.lesson_progress lp
    where lp.student_id = student_uuid
      and lp.lesson_id = lesson_uuid;

    return query select false, coalesce(next_count, 0), course_playback_limit;
    return;
  end if;

  return query select true, next_count, course_playback_limit;
end;
$$;

revoke execute on function public.record_lesson_playback(uuid, uuid, uuid)
from public, anon, authenticated;

grant execute on function public.record_lesson_playback(uuid, uuid, uuid) to service_role;
