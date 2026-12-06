create table student_private.discovery_preferences (
  student_id uuid primary key references public.profiles(student_id) on delete cascade,
  preferred_cohort text,
  interest_ids uuid[] not null default '{}',
  check (cardinality(interest_ids) <= 20)
);
create table student_private.conversation_preferences (
  student_id uuid not null references public.students(id) on delete cascade,
  conversation_id uuid not null references public.conversations(id) on delete cascade,
  hidden_at timestamptz not null default now(),
  primary key (student_id, conversation_id)
);
alter table student_private.discovery_preferences enable row level security;
alter table student_private.conversation_preferences enable row level security;
revoke all on student_private.discovery_preferences, student_private.conversation_preferences from public, anon, authenticated;

create function student_private.reveal_conversation_on_activity()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if tg_table_name = 'messages' then
    delete from student_private.conversation_preferences where conversation_id = new.conversation_id;
  elsif new.status = 'HOAT_DONG' and old.status <> new.status then
    delete from student_private.conversation_preferences where conversation_id = new.id;
  end if;
  return new;
end;
$$;
revoke all on function student_private.reveal_conversation_on_activity() from public, anon, authenticated;
create trigger reveal_conversation_after_message after insert on public.messages
for each row execute function student_private.reveal_conversation_on_activity();
create trigger reveal_conversation_after_rematch after update of status on public.conversations
for each row execute function student_private.reveal_conversation_on_activity();
