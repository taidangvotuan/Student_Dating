-- Consent belongs to the signup, independent of subsequently editable Auth metadata.
-- Existing accounts are intentionally left without a fabricated acceptance record.
create table student_private.signup_consents (
  user_id uuid primary key references auth.users(id) on delete cascade,
  terms_version text not null,
  accepted_at timestamptz not null default now()
);

create function student_private.capture_signup_consent()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  current_version constant text := '2026-12-29';
begin
  if new.raw_user_meta_data -> 'terms_accepted' is distinct from 'true'::jsonb
     or new.raw_user_meta_data ->> 'terms_version' is distinct from current_version then
    raise exception 'Please accept the current terms of use.' using errcode = '23514';
  end if;
  insert into student_private.signup_consents(user_id, terms_version)
    values (new.id, current_version);
  return new;
end;
$$;
revoke all on function student_private.capture_signup_consent() from public, anon, authenticated;
create trigger record_signup_consent after insert on auth.users
  for each row execute function student_private.capture_signup_consent();

-- A request is a private conversation with an administrator. Neither submission
-- nor an administrator's response grants access, lifts a ban, or deletes data.
create table student_private.account_requests (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references public.students(id) on delete cascade,
  kind text not null check (kind in ('APPEAL', 'DELETION')),
  message text,
  created_at timestamptz not null default now(),
  response text,
  reviewed_by uuid references public.students(id),
  closed_at timestamptz,
  check ((kind = 'APPEAL' and message is not null and length(btrim(message)) between 1 and 1000)
      or (kind = 'DELETION' and message is null)),
  check ((closed_at is null and reviewed_by is null and response is null)
      or (closed_at is not null and reviewed_by is not null and reviewed_by <> student_id
          and response is not null and length(btrim(response)) between 1 and 1000))
);
create unique index account_requests_one_pending on student_private.account_requests(student_id, kind)
  where closed_at is null;
create index account_requests_queue on student_private.account_requests(created_at, id)
  where closed_at is null;
create index account_requests_owner on student_private.account_requests(student_id, kind, created_at desc);

alter table student_private.signup_consents enable row level security;
alter table student_private.account_requests enable row level security;
revoke all on student_private.signup_consents, student_private.account_requests
  from public, anon, authenticated;
