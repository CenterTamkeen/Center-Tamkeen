create or replace function public.delete_unused_lesson_qr_code(batch_uuid uuid, code_position integer)
returns text
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.is_admin() then
    raise exception 'Admin role required' using errcode = '42501';
  end if;

  delete from public.lesson_qr_codes qr
  where qr.batch_id = batch_uuid
    and qr.position = code_position
    and qr.used_at is null;

  if found then
    return 'deleted';
  end if;

  if exists (
    select 1
    from public.lesson_qr_codes qr
    where qr.batch_id = batch_uuid and qr.position = code_position
      and qr.used_at is not null
  ) then
    return 'used';
  end if;

  return 'missing';
end;
$$;

revoke execute on function public.delete_unused_lesson_qr_code(uuid, integer)
  from public, anon;
grant execute on function public.delete_unused_lesson_qr_code(uuid, integer)
  to authenticated;
