create table public.assistant_conversations (
  id uuid primary key default gen_random_uuid(),
  profile_id uuid not null references public.profiles(id) on delete cascade,
  mode text not null check (mode in ('support', 'curriculum')),
  title text not null default 'محادثة جديدة' check (char_length(title) between 1 and 120),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index assistant_conversations_owner_mode_updated_idx
  on public.assistant_conversations (profile_id, mode, updated_at desc);

create table public.assistant_conversation_messages (
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references public.assistant_conversations(id) on delete cascade,
  question text not null check (char_length(question) between 1 and 1200),
  reply jsonb not null check (jsonb_typeof(reply) = 'object'),
  created_at timestamptz not null default now()
);

create index assistant_conversation_messages_conversation_created_idx
  on public.assistant_conversation_messages (conversation_id, created_at);

alter table public.assistant_conversations enable row level security;
alter table public.assistant_conversation_messages enable row level security;

revoke all on public.assistant_conversations, public.assistant_conversation_messages
  from public, anon;
grant select, insert, update, delete on public.assistant_conversations to authenticated;
grant select, insert, delete on public.assistant_conversation_messages to authenticated;

create policy "Students manage their own assistant conversations"
  on public.assistant_conversations
  for all to authenticated
  using (profile_id = (select auth.uid()))
  with check (profile_id = (select auth.uid()));

create policy "Students read their own assistant messages"
  on public.assistant_conversation_messages
  for select to authenticated
  using (exists (
    select 1 from public.assistant_conversations conversation
    where conversation.id = conversation_id
      and conversation.profile_id = (select auth.uid())
  ));

create policy "Students add messages to their own conversations"
  on public.assistant_conversation_messages
  for insert to authenticated
  with check (exists (
    select 1 from public.assistant_conversations conversation
    where conversation.id = conversation_id
      and conversation.profile_id = (select auth.uid())
  ));

create policy "Students delete messages from their own conversations"
  on public.assistant_conversation_messages
  for delete to authenticated
  using (exists (
    select 1 from public.assistant_conversations conversation
    where conversation.id = conversation_id
      and conversation.profile_id = (select auth.uid())
  ));
