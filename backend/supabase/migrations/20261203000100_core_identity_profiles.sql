-- SQL migrations own these private application records; they are not Data API resources.
create table student_private.student_roster (
  student_number text primary key check (student_number ~ '^[A-Za-z0-9_-]{3,30}$'),
  email text not null unique check (email = lower(btrim(email)) and student_private.is_uit_email(email)),
  full_name text not null check (char_length(full_name) between 2 and 200),
  birth_date date not null,
  faculty text not null,
  class_name text not null,
  cohort text not null,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create table student_private.student_identities (
  student_id uuid primary key references public.students(id) on delete restrict,
  student_number text not null unique references student_private.student_roster(student_number) on delete restrict,
  verified_at timestamptz not null default now()
);
create table student_private.account_controls (
  student_id uuid primary key references public.students(id) on delete cascade,
  deactivated_at timestamptz
);
create table student_private.media_assets (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.students(id) on delete restrict,
  object_path text not null unique,
  content_type text not null check (content_type in ('image/jpeg','image/png','image/webp')),
  size_bytes integer check (size_bytes > 0 and size_bytes <= 5242880),
  finalized_at timestamptz,
  created_at timestamptz not null default now()
);
create table student_private.profile_settings (
  student_id uuid primary key references public.students(id) on delete cascade,
  display_name text not null default 'Sinh viên UIT' check (char_length(display_name) between 2 and 80),
  phone text,
  privacy jsonb not null default '{"age":true,"gender":true,"faculty":true,"cohort":true,"interests":true,"connectionGoal":true}'::jsonb,
  moderation_hidden boolean not null default false,
  approved_revision_id uuid
);
create table student_private.profile_revisions (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references public.students(id) on delete cascade,
  bio text not null default '' check (char_length(bio) <= 2000),
  avatar_asset_id uuid references student_private.media_assets(id) on delete restrict,
  status text not null default 'PENDING' check (status in ('PENDING','APPROVED','REJECTED')),
  version integer not null check (version > 0),
  assigned_to uuid references public.students(id),
  reviewed_by uuid references public.students(id),
  reviewed_at timestamptz,
  reason text,
  created_at timestamptz not null default now(),
  unique(student_id,version),
  unique(student_id,id)
);
create unique index profile_revisions_one_pending on student_private.profile_revisions(student_id) where status = 'PENDING';
alter table student_private.profile_settings add constraint profile_settings_approved_revision_fk
  foreign key(student_id,approved_revision_id) references student_private.profile_revisions(student_id,id);
create table student_private.identity_requests (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references public.students(id),
  changes jsonb not null check (jsonb_typeof(changes) = 'object'),
  reason text not null check (char_length(reason) between 1 and 2000),
  status text not null default 'PENDING' check (status in ('PENDING','APPROVED','REJECTED')),
  assigned_to uuid references public.students(id),
  reviewed_by uuid references public.students(id),
  reviewed_at timestamptz,
  review_note text,
  created_at timestamptz not null default now()
);
create unique index identity_requests_one_pending on student_private.identity_requests(student_id) where status='PENDING';

-- Preserve legacy profile content as an unapproved draft, never silently certify it.
insert into student_private.profile_settings(student_id) select id from public.students;
insert into student_private.account_controls(student_id) select id from public.students;
insert into student_private.profile_revisions(student_id,bio,version)
  select student_id,coalesce(bio,''),1 from public.profiles;

create function student_private.validate_revision_asset() returns trigger language plpgsql set search_path='' as $$
begin
  if new.avatar_asset_id is not null and not exists (
    select 1 from student_private.media_assets where id=new.avatar_asset_id and owner_id=new.student_id and finalized_at is not null
  ) then raise exception 'Avatar must be a finalized image owned by this student.' using errcode='check_violation'; end if;
  return new;
end; $$;
create trigger validate_revision_asset before insert or update of avatar_asset_id,student_id on student_private.profile_revisions
  for each row execute function student_private.validate_revision_asset();

create function student_private.preserve_revision_content() returns trigger language plpgsql set search_path='' as $$
begin
  if row(new.student_id,new.bio,new.avatar_asset_id,new.version,new.created_at)
    is distinct from row(old.student_id,old.bio,old.avatar_asset_id,old.version,old.created_at)
  then raise exception 'Revision content is immutable; submit a new revision.' using errcode='check_violation'; end if;
  if old.status <> 'PENDING' and new.status <> old.status
  then raise exception 'A reviewed revision cannot change its decision.' using errcode='check_violation'; end if;
  return new;
end; $$;
create trigger preserve_revision_content before update on student_private.profile_revisions
  for each row execute function student_private.preserve_revision_content();

create function student_private.validate_approved_revision() returns trigger language plpgsql set search_path='' as $$
begin
  if new.approved_revision_id is not null and not exists (
    select 1 from student_private.profile_revisions where id=new.approved_revision_id and student_id=new.student_id and status='APPROVED'
  ) then raise exception 'Public content must reference an approved revision owned by this student.' using errcode='check_violation'; end if;
  return new;
end; $$;
create trigger validate_approved_revision before insert or update of approved_revision_id,student_id on student_private.profile_settings
  for each row execute function student_private.validate_approved_revision();

create or replace function student_private.is_pilot_member(student_id uuid)
returns boolean language sql stable security definer set search_path='' as $$
  select exists (
    select 1 from auth.users a join public.students s on s.id=a.id
    left join student_private.account_controls c on c.student_id=s.id
    where s.id=is_pilot_member.student_id and a.email_confirmed_at is not null
      and student_private.is_uit_email(a.email) and c.deactivated_at is null
      and (
        exists(select 1 from student_private.student_identities i join student_private.student_roster r using(student_number)
          where i.student_id=s.id and r.active and r.email=lower(btrim(a.email))
          and r.birth_date <= ((now() at time zone 'Asia/Ho_Chi_Minh')::date - interval '18 years')::date)
        or exists(select 1 from public.user_roles ur join student_private.pilot_invitations pi on pi.email=lower(btrim(a.email))
          where ur.user_id=s.id and ur.role::text in ('ADMIN','MODERATOR'))
      )
  );
$$;
create function student_private.is_profile_published(student_id uuid)
returns boolean language sql stable security definer set search_path='' as $$
 select exists(select 1 from public.profiles p join public.students s on s.id=p.student_id
   join student_private.profile_settings ps on ps.student_id=p.student_id
   join student_private.profile_revisions r on r.id=ps.approved_revision_id and r.student_id=p.student_id
   join student_private.student_identities i on i.student_id=p.student_id
   where p.student_id=is_profile_published.student_id and s.account_status='HOAT_DONG'
     and p.visibility='CON_HOAT_DONG' and not ps.moderation_hidden and r.status='APPROVED'
     and student_private.is_pilot_member(p.student_id));
$$;
create function student_private.public_profile(student_id uuid)
returns jsonb language sql stable security definer set search_path='' as $$
 select jsonb_build_object(
   'fullName',coalesce(ps.display_name,'Sinh viên UIT'),
   'age',case when coalesce((ps.privacy->>'age')::boolean,false) then extract(year from age((now() at time zone 'Asia/Ho_Chi_Minh')::date,p.birth_date))::integer end,
   'gender',case when coalesce((ps.privacy->>'gender')::boolean,false) then p.gender end,
   'faculty',case when coalesce((ps.privacy->>'faculty')::boolean,false) then p.faculty end,
   'cohort',case when coalesce((ps.privacy->>'cohort')::boolean,false) then p.cohort end,
   'connectionGoal',case when coalesce((ps.privacy->>'connectionGoal')::boolean,false) then p.connection_goal end,
   'bio',case when not coalesce(ps.moderation_hidden,true) and r.status='APPROVED' then r.bio end,
   'avatarAssetId',case when not coalesce(ps.moderation_hidden,true) and r.status='APPROVED' then r.avatar_asset_id end,
   'interests',case when coalesce((ps.privacy->>'interests')::boolean,false) then coalesce((
     select jsonb_agg(jsonb_build_object('id',it.id,'name',it.name) order by it.name)
     from public.profile_interests pi join public.interests it on it.id=pi.interest_id
     where pi.student_id=p.student_id and pi.is_visible and it.is_active),'[]'::jsonb) else '[]'::jsonb end
 ) from public.profiles p left join student_private.profile_settings ps on ps.student_id=p.student_id
 left join student_private.profile_revisions r on r.id=ps.approved_revision_id
 where p.student_id=public_profile.student_id;
$$;

create or replace function public.validate_auth_user_signup()
returns trigger language plpgsql security definer set search_path='' as $$
declare normalized_email text:=lower(btrim(new.email)); full_name text:=btrim(coalesce(new.raw_user_meta_data->>'fullname',new.raw_user_meta_data->>'full_name',''));
 birthday_input text:=btrim(coalesce(new.raw_user_meta_data->>'birthdate',new.raw_user_meta_data->>'birthday',new.raw_user_meta_data->>'birth_date','')); birthday date;
begin
 if student_private.is_uit_email(normalized_email) is distinct from true
   or not exists(select 1 from student_private.pilot_settings where singleton and signups_open)
   or not (exists(select 1 from student_private.student_roster where email=normalized_email and active)
      or exists(select 1 from student_private.pilot_invitations where email=normalized_email))
 then raise exception 'Signup requires an admitted UIT email address.' using errcode='check_violation'; end if;
 if char_length(full_name) not between 2 and 80 or birthday_input !~ '^\d{4}-\d{2}-\d{2}$'
 then raise exception 'Invalid signup identity fields.' using errcode='check_violation'; end if;
 begin birthday:=birthday_input::date; exception when invalid_datetime_format or datetime_field_overflow then
 raise exception 'Invalid calendar birth date.' using errcode='check_violation'; end;
 if birthday > ((now() at time zone 'Asia/Ho_Chi_Minh')::date - interval '18 years')::date then
 raise exception 'Student Dating requires an age of at least 18.' using errcode='check_violation'; end if;
 return new;
end; $$;

insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values('media-content','media-content',false,5242880,array['image/jpeg','image/png','image/webp'])
on conflict(id) do update set public=false,file_size_limit=excluded.file_size_limit,allowed_mime_types=excluded.allowed_mime_types;
-- No direct storage policies: uploads and reads use short-lived server-authorized URLs.

do $$ declare t text; begin
 foreach t in array array['student_roster','student_identities','account_controls','media_assets','profile_settings','profile_revisions','identity_requests'] loop
   execute format('alter table student_private.%I enable row level security',t);
   execute format('revoke all on student_private.%I from public, anon, authenticated',t);
 end loop;
end $$;
revoke all on function student_private.is_pilot_member(uuid),student_private.is_profile_published(uuid),student_private.public_profile(uuid),student_private.validate_revision_asset() from public,anon,authenticated;
revoke all on function student_private.preserve_revision_content(),student_private.validate_approved_revision() from public,anon,authenticated;
