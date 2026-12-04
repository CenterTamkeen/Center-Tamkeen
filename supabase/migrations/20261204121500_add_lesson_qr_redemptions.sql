create index if not exists lesson_qr_codes_redemptions_idx
on public.lesson_qr_codes(lesson_id, used_at desc)
where used_by_student_id is not null;

create or replace function public.get_lesson_qr_redemptions(lesson_uuid uuid)
returns table (student_id uuid, student_name text, redeemed_at timestamptz)
language sql
stable
security definer
set search_path = public
as $$
  select s.id, p.full_name, qr.used_at
  from public.lesson_qr_codes qr
  join public.lessons l on l.id = qr.lesson_id
  join public.students s on s.id = qr.used_by_student_id
  join public.profiles p on p.id = s.profile_id
  where qr.lesson_id = lesson_uuid
    and (
      public.is_admin()
      or (public.current_user_role() = 'teacher' and public.owns_course(l.course_id))
    )
  order by qr.used_at desc, s.id;
$$;

revoke execute on function public.get_lesson_qr_redemptions(uuid) from public, anon;
grant execute on function public.get_lesson_qr_redemptions(uuid) to authenticated;

-- A student who can already watch the lesson can still confirm their QR.
create or replace function public.redeem_lesson_qr_code(qr_token uuid)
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

  if code_row.used_at is null then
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
