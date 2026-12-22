-- Run this once in the Supabase SQL Editor to set up the database.

create table public.conversations (
  id uuid default gen_random_uuid() primary key,
  phone text unique not null,
  name text,
  mode text not null default 'agent' check (mode in ('agent', 'human')),
  last_read_at timestamp with time zone not null default now(),
  updated_at timestamp with time zone not null default now(),
  created_at timestamp with time zone not null default now()
);

create table public.messages (
  id uuid default gen_random_uuid() primary key,
  conversation_id uuid references public.conversations(id) on delete cascade not null,
  role text not null check (role in ('user', 'assistant')),
  -- Who wrote an assistant message: the AI, or a person using the dashboard.
  sent_by text check (sent_by in ('ai', 'human')),
  content text not null,
  whatsapp_msg_id text unique,
  created_at timestamp with time zone not null default now(),
  check ((role = 'assistant') = (sent_by is not null))
);

create index idx_messages_conversation on public.messages(conversation_id, created_at desc);
create index idx_conversations_updated on public.conversations(updated_at desc);

-- People allowed to use the dashboard. Having a login is not enough: Supabase
-- allows public sign-ups by default, so access is an explicit list.
create table public.operators (
  user_id uuid primary key references auth.users(id) on delete cascade,
  created_at timestamp with time zone not null default now()
);

-- updated_at means "time of latest message"; the sidebar sorts by it.
create function public.touch_conversation() returns trigger
language plpgsql set search_path = '' as $$
begin
  update public.conversations set updated_at = new.created_at where id = new.conversation_id;
  return new;
end $$;

create trigger messages_touch_conversation
after insert on public.messages
for each row execute function public.touch_conversation();

-- Operators can read. All writes go through the server with the secret key.
alter table public.conversations enable row level security;
alter table public.messages enable row level security;
alter table public.operators enable row level security;

create policy "Operators see themselves" on public.operators
  for select to authenticated using (user_id = (select auth.uid()));
create policy "Operators read conversations" on public.conversations
  for select to authenticated
  using (exists (select 1 from public.operators o where o.user_id = (select auth.uid())));
create policy "Operators read messages" on public.messages
  for select to authenticated
  using (exists (select 1 from public.operators o where o.user_id = (select auth.uid())));

create view public.conversation_list with (security_invoker = true) as
select
  c.id, c.phone, c.name, c.mode, c.updated_at,
  last.content as last_message,
  last.role as last_message_role,
  (select count(*)::int from public.messages m
    where m.conversation_id = c.id and m.role = 'user' and m.created_at > c.last_read_at) as unread,
  (select max(m.created_at) from public.messages m
    where m.conversation_id = c.id and m.role = 'user') as last_user_message_at
from public.conversations c
left join lateral (
  select m.content, m.role from public.messages m
  where m.conversation_id = c.id order by m.created_at desc limit 1
) last on true;

revoke all on public.conversations, public.messages, public.operators, public.conversation_list from anon, authenticated;
grant select on public.conversations, public.messages, public.operators, public.conversation_list to authenticated;
grant all on public.conversations, public.messages, public.operators, public.conversation_list to service_role;

alter publication supabase_realtime add table public.conversations, public.messages;
