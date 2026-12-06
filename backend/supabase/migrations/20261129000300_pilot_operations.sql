create table student_private.match_work (
  actor_id uuid not null references public.students(id) on delete cascade,
  target_id uuid not null references public.students(id) on delete cascade,
  available_at timestamptz not null default now(),
  attempts integer not null default 0 check (attempts >= 0),
  primary key (actor_id, target_id),
  check (actor_id <> target_id)
);
create index match_work_available_at_idx on student_private.match_work (available_at);

create table student_private.pilot_account_audit (
  id uuid primary key default gen_random_uuid(),
  actor_id uuid not null,
  student_id uuid not null,
  reason text not null check (char_length(btrim(reason)) between 1 and 2000),
  created_at timestamptz not null default now()
);

alter table student_private.match_work enable row level security;
alter table student_private.pilot_account_audit enable row level security;
revoke all on student_private.match_work, student_private.pilot_account_audit
  from public, anon, authenticated;
