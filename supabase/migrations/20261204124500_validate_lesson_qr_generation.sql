create or replace function public.generate_lesson_qr_batch(lesson_uuid uuid, code_count integer)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  target record;
  new_batch_id uuid;
begin
  if not public.is_admin() then
    raise exception 'Admin role required' using errcode = '42501';
  end if;

  if code_count is null or code_count not between 1 and 200 then
    raise exception 'Invalid QR count' using errcode = '22023';
  end if;

  select c.is_published, t.is_active, l.is_free_preview,
    (nullif(l.bunny_video_id, '') is not null or nullif(l.youtube_video_id, '') is not null) as has_video
  into target
  from public.lessons l
  join public.courses c on c.id = l.course_id
  join public.teachers t on t.id = c.teacher_id
  where l.id = lesson_uuid
  for share of l, c, t;

  if not found then
    raise exception 'lesson_qr_missing_lesson' using errcode = '22023';
  end if;
  if not target.is_published then
    raise exception 'lesson_qr_unpublished_course' using errcode = '22023';
  end if;
  if not target.is_active then
    raise exception 'lesson_qr_inactive_teacher' using errcode = '22023';
  end if;
  if not target.has_video then
    raise exception 'lesson_qr_missing_video' using errcode = '22023';
  end if;
  if target.is_free_preview then
    raise exception 'lesson_qr_free_preview' using errcode = '22023';
  end if;

  insert into public.lesson_qr_batches (lesson_id, created_by_profile_id)
  values (lesson_uuid, auth.uid())
  returning id into new_batch_id;

  insert into public.lesson_qr_codes (batch_id, lesson_id, position)
  select new_batch_id, lesson_uuid, n from generate_series(1, code_count) as n;

  return new_batch_id;
end;
$$;
