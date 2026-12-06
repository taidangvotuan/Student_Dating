create function student_private.is_uit_email(email text)
returns boolean
language sql
immutable
strict
set search_path = ''
as $$
  select lower(email) ~ '^[^@[:space:]]+@([a-z0-9]([a-z0-9-]*[a-z0-9])?\.)*uit\.edu\.vn$';
$$;

create table student_private.pilot_settings (
  singleton boolean primary key default true check (singleton),
  signups_open boolean not null default false
);
insert into student_private.pilot_settings default values;

create table student_private.pilot_invitations (
  email text primary key check (email = lower(btrim(email)) and student_private.is_uit_email(email))
);

alter table student_private.pilot_settings enable row level security;
alter table student_private.pilot_invitations enable row level security;
revoke all on student_private.pilot_settings, student_private.pilot_invitations
  from public, anon, authenticated;
revoke all on function student_private.is_uit_email(text) from public, anon, authenticated;

-- The backend checks this alongside its account status and authorization rules.
-- Pausing signup only prevents new accounts. Removing an invite revokes membership.
create function student_private.is_pilot_member(student_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from auth.users as auth_user
    join public.profiles as profile on profile.student_id = auth_user.id
    join student_private.pilot_invitations as invitation
      on invitation.email = lower(btrim(auth_user.email))
    where auth_user.id = is_pilot_member.student_id
      and auth_user.email_confirmed_at is not null
      and student_private.is_uit_email(auth_user.email)
      and profile.birth_date <= (
        (now() at time zone 'Asia/Ho_Chi_Minh')::date - interval '18 years'
      )::date
  );
$$;
revoke all on function student_private.is_pilot_member(uuid) from public, anon, authenticated;

create or replace function public.validate_auth_user_signup()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  normalized_email text := lower(btrim(new.email));
  full_name text := btrim(coalesce(
    new.raw_user_meta_data->>'fullname',
    new.raw_user_meta_data->>'full_name',
    ''
  ));
  birthday_input text := btrim(coalesce(
    new.raw_user_meta_data->>'birthdate',
    new.raw_user_meta_data->>'birthday',
    new.raw_user_meta_data->>'birth_date',
    ''
  ));
  birthday date;
begin
  if student_private.is_uit_email(normalized_email) is distinct from true or not exists (
    select 1
    from student_private.pilot_settings
    join student_private.pilot_invitations on email = normalized_email
    where singleton and signups_open
  ) then
    raise exception 'Signup requires an invited UIT email address.'
      using errcode = 'check_violation';
  end if;

  if char_length(full_name) not between 2 and 80 then
    raise exception 'Full name must contain 2 to 80 characters.'
      using errcode = 'check_violation';
  end if;

  if birthday_input !~ '^\d{4}-\d{2}-\d{2}$' then
    raise exception 'Birth date must be in YYYY-MM-DD format.'
      using errcode = 'check_violation';
  end if;

  begin
    birthday := birthday_input::date;
  exception when invalid_datetime_format or datetime_field_overflow then
    raise exception 'Birth date is not a valid calendar date.'
      using errcode = 'check_violation';
  end;

  if birthday > ((now() at time zone 'Asia/Ho_Chi_Minh')::date - interval '18 years')::date then
    raise exception 'Student Dating requires an age of at least 18.'
      using errcode = 'check_violation';
  end if;

  return new;
end;
$$;
revoke all on function public.validate_auth_user_signup() from public, anon, authenticated;

-- Email local parts are not verified student numbers. The admission trigger
-- already validated the metadata used to provision this fresh account.
create or replace function public.handle_new_auth_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.students (id) values (new.id);

  insert into public.profiles (student_id, full_name, birth_date, gender, faculty, cohort)
  values (
    new.id,
    btrim(coalesce(new.raw_user_meta_data->>'fullname', new.raw_user_meta_data->>'full_name')),
    btrim(coalesce(
      new.raw_user_meta_data->>'birthdate',
      new.raw_user_meta_data->>'birthday',
      new.raw_user_meta_data->>'birth_date'
    ))::date,
    new.raw_user_meta_data->>'gender',
    new.raw_user_meta_data->>'faculty',
    new.raw_user_meta_data->>'cohort'
  );

  insert into public.verifications (student_id, university_name) values (new.id, 'UIT');
  return new;
end;
$$;
revoke all on function public.handle_new_auth_user() from public, anon, authenticated;

-- Supabase Auth data remains exposed through its own service. App-table
-- access goes through the backend to apply membership, moderation and privacy.
revoke all on public.students, public.profiles, public.interests, public.profile_interests,
  public.search_preferences, public.interactions, public.blocks, public.matches,
  public.conversations, public.messages, public.conversation_reads,
  public.notifications, public.notification_recipients from public, anon, authenticated;
revoke update (full_name, birth_date, gender, bio, faculty, cohort, connection_goal, visibility)
  on public.profiles from public, anon, authenticated;
