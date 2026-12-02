create table public.assistant_student_daily_limits (
  profile_id uuid primary key references public.profiles(id) on delete cascade,
  quota_date date not null,
  messages integer not null check (messages between 1 and 5)
);

alter table public.assistant_student_daily_limits enable row level security;

revoke all on public.assistant_student_daily_limits from public, anon, authenticated;

create function public.assistant_consume_student_daily_message(request_profile_id uuid)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.assistant_student_daily_limits as usage (profile_id, quota_date, messages)
  values (request_profile_id, (statement_timestamp() at time zone 'UTC')::date, 1)
  on conflict (profile_id) do update
  set quota_date = excluded.quota_date,
    messages = case when usage.quota_date < excluded.quota_date
      then 1 else usage.messages + 1 end
  where usage.quota_date < excluded.quota_date
    or (usage.quota_date = excluded.quota_date and usage.messages < 5);
  return found;
end;
$$;

revoke execute on function public.assistant_consume_student_daily_message(uuid)
  from public, anon, authenticated;
grant execute on function public.assistant_consume_student_daily_message(uuid) to service_role;
