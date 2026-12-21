-- Open signup to every confirmed *.edu.vn student and stop staff from learning
-- who takes part or who connects with whom.
--
-- Before: admins imported a roster (student number, name, birth date, class)
-- and a student joined only after matching it, so staff held the participant
-- list. The analytics log also stored "liker:target" pairs and shared match and
-- conversation ids, which linked students to each other.
--
-- After: any student with a confirmed *.edu.vn email who is 18 or older can
-- join. Email confirmation (six-digit OTP) is the verification. Analytics keep
-- per-student counts but no value that links two students.
--
-- The roster, identity and invitation tables are no longer read or written.
-- They stay in place so this migration deletes no data; drop them separately
-- once the pilot data has been reviewed.

create function student_private.is_edu_email(email text)
returns boolean
language sql
immutable
strict
set search_path = ''
as $$
  select lower(btrim(email)) ~ '^[^@[:space:]]+@([a-z0-9]([a-z0-9-]*[a-z0-9])?\.)+edu\.vn$';
$$;
revoke all on function student_private.is_edu_email(text) from public, anon, authenticated;

-- Signup: a *.edu.vn email, a name and an 18+ birth date. No roster, no
-- invitation and no admin-controlled open/closed switch.
create or replace function public.validate_auth_user_signup()
returns trigger language plpgsql security definer set search_path='' as $$
declare normalized_email text:=lower(btrim(new.email)); full_name text:=btrim(coalesce(new.raw_user_meta_data->>'fullname',new.raw_user_meta_data->>'full_name',''));
 birthday_input text:=btrim(coalesce(new.raw_user_meta_data->>'birthdate',new.raw_user_meta_data->>'birthday',new.raw_user_meta_data->>'birth_date','')); birthday date;
begin
 if student_private.is_edu_email(normalized_email) is distinct from true
 then raise exception 'Signup requires a student email ending in .edu.vn.' using errcode='check_violation'; end if;
 if char_length(full_name) not between 2 and 80 or birthday_input !~ '^\d{4}-\d{2}-\d{2}$'
 then raise exception 'Invalid signup identity fields.' using errcode='check_violation'; end if;
 begin birthday:=birthday_input::date; exception when invalid_datetime_format or datetime_field_overflow then
 raise exception 'Invalid calendar birth date.' using errcode='check_violation'; end;
 if birthday > ((now() at time zone 'Asia/Ho_Chi_Minh')::date - interval '18 years')::date then
 raise exception 'Student Dating requires an age of at least 18.' using errcode='check_violation'; end if;
 return new;
end; $$;
revoke all on function public.validate_auth_user_signup() from public, anon, authenticated;

-- The configurable domain list only allowed UIT addresses.
drop trigger if exists check_configured_domain on auth.users;
drop function if exists student_private.check_admission_domain();

-- Membership: confirmed *.edu.vn email, account not deactivated, and either an
-- 18+ birth date or a staff role granted by an administrator.
create or replace function student_private.is_pilot_member(student_id uuid)
returns boolean language sql stable security definer set search_path='' as $$
  select exists (
    select 1 from auth.users a join public.students s on s.id=a.id
    left join public.profiles p on p.student_id=s.id
    left join student_private.account_controls c on c.student_id=s.id
    where s.id=is_pilot_member.student_id and a.email_confirmed_at is not null
      and student_private.is_edu_email(a.email) and c.deactivated_at is null
      and (
        p.birth_date <= ((now() at time zone 'Asia/Ho_Chi_Minh')::date - interval '18 years')::date
        or exists(select 1 from public.user_roles ur
          where ur.user_id=s.id and ur.role::text in ('ADMIN','MODERATOR'))
      )
  );
$$;
revoke all on function student_private.is_pilot_member(uuid) from public, anon, authenticated;

create or replace function student_private.is_profile_published(student_id uuid)
returns boolean language sql stable security definer set search_path='' as $$
 select exists(select 1 from public.profiles p join public.students s on s.id=p.student_id
   join student_private.profile_settings ps on ps.student_id=p.student_id
   join student_private.profile_revisions r on r.id=ps.approved_revision_id and r.student_id=p.student_id
   where p.student_id=is_profile_published.student_id and s.account_status='HOAT_DONG'
     and p.visibility='CON_HOAT_DONG' and not ps.moderation_hidden and r.status='APPROVED'
     and student_private.is_pilot_member(p.student_id)
     and not exists(select 1 from public.user_roles ur
       where ur.user_id=p.student_id and ur.role::text in ('ADMIN','MODERATOR')));
$$;
revoke all on function student_private.is_profile_published(uuid) from public, anon, authenticated;

-- New accounts get the private settings rows the roster enrollment used to create.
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
    nullif(btrim(new.raw_user_meta_data->>'faculty'), ''),
    nullif(btrim(new.raw_user_meta_data->>'cohort'), '')
  );

  insert into student_private.profile_settings(student_id) values (new.id) on conflict do nothing;
  insert into student_private.account_controls(student_id) values (new.id) on conflict do nothing;
  if new.email_confirmed_at is not null then
    perform student_private.record_activity(new.id, 'VERIFIED', new.id::text);
  end if;
  return new;
end;
$$;
revoke all on function public.handle_new_auth_user() from public, anon, authenticated;

-- Analytics: events that involve another student get a random id, so no two
-- rows can be joined into a pair. Counts per student and per period still work.
-- Registration runs before the profile row exists, so fall back to the
-- self-declared signup metadata for faculty and cohort.
create or replace function student_private.record_activity(p_student uuid,p_kind text,p_resource text) returns void
language sql security definer set search_path = '' as $$
 insert into student_private.activity_events(student_id,kind,resource_id,faculty,class_name,cohort,account_status,interests)
 select p_student,p_kind,
 case when p_kind in ('LIKE','FIRST_MATCH','REMATCH','CONVERSATION','MESSAGE') then gen_random_uuid()::text else p_resource end,
 coalesce(profile.faculty,nullif(btrim(auth_user.raw_user_meta_data->>'faculty'),'')),null,
 coalesce(profile.cohort,nullif(btrim(auth_user.raw_user_meta_data->>'cohort'),'')),
 case when controls.deactivated_at is not null then 'NGUNG_SU_DUNG' else student.account_status::text end,
 coalesce((select jsonb_agg(jsonb_build_object('id',interest.id,'name',interest.name,'group',groups.name))
   from public.profile_interests chosen join public.interests interest on interest.id=chosen.interest_id
   left join student_private.interest_classifications classification on classification.interest_id=interest.id
   left join student_private.interest_groups groups on groups.id=classification.group_id
   where chosen.student_id=p_student),'[]'::jsonb)
 from public.students student join auth.users auth_user on auth_user.id=student.id
 left join public.profiles profile on profile.student_id=student.id
 left join student_private.account_controls controls on controls.student_id=student.id
 where student.id=p_student;
$$;
revoke all on function student_private.record_activity(uuid,text,text) from public, anon, authenticated;

-- Verification is now the email confirmation itself.
drop trigger if exists activity_verification on student_private.student_identities;
create function student_private.capture_email_verification() returns trigger language plpgsql security definer set search_path = '' as $$
begin
 if old.email_confirmed_at is null and new.email_confirmed_at is not null
   and exists(select 1 from public.students where id=new.id) then
  perform student_private.record_activity(new.id,'VERIFIED',new.id::text);
 end if;
 return new;
end;
$$;
revoke all on function student_private.capture_email_verification() from public, anon, authenticated;
create trigger activity_email_verification after update of email_confirmed_at on auth.users
  for each row execute function student_private.capture_email_verification();

-- Remove the links already written. The log is append-only for the
-- application; this one-time rewrite runs as the migration owner.
alter table student_private.activity_events disable trigger immutable_activity;
update student_private.activity_events set resource_id=gen_random_uuid()::text
  where kind in ('LIKE','FIRST_MATCH','REMATCH','CONVERSATION','MESSAGE');
update student_private.activity_events set class_name=null where class_name is not null;
alter table student_private.activity_events enable trigger immutable_activity;

-- Students from any school join now, so the placeholder nickname is generic.
alter table student_private.profile_settings alter column display_name set default 'Sinh viên';
update student_private.profile_settings set display_name='Sinh viên' where display_name='Sinh viên UIT';
