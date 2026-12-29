-- Compare existing and new free-form values without changing original profile labels.
create function student_private.study_text(value text)
returns text language sql immutable strict parallel safe set search_path='' as $$
  select btrim(regexp_replace(
    lower(translate(regexp_replace(normalize(value, NFD), U&'[\0300-\036f]', '', 'g'), 'đĐ', 'dD')),
    '[[:space:]]+', ' ', 'g'));
$$;

create function student_private.faculty_key(value text)
returns text language sql immutable strict parallel safe set search_path='' as $$
  select case
    when label in ('cong nghe thong tin','information technology','it') then 'cntt'
    when label in ('khoa hoc may tinh','computer science') then 'khmt'
    when label in ('ky thuat phan mem','cong nghe phan mem','software engineering') then 'ktpm'
    when label in ('he thong thong tin','information systems') then 'httt'
    when label in ('ky thuat may tinh','computer engineering') then 'ktmt'
    when label in ('mang may tinh va truyen thong','computer networks & communications') then 'mmtt'
    when label in ('khoa hoc du lieu','data science') then 'khdl'
    when label in ('an toan thong tin','information security') then 'attt'
    when label in ('thuong mai dien tu','e-commerce') then 'tmdt'
    when label = 'economics' then 'kinh te'
    when label = 'communications' then 'truyen thong'
    when label = 'design' then 'thiet ke'
    when label = 'foreign languages' then 'ngoai ngu'
    else label end
  from (select student_private.study_text(value) as label) normalized;
$$;

-- K17 is not necessarily the 2017 intake. Only strip an explicit prefix on a numeric cohort.
create function student_private.cohort_key(value text)
returns text language sql immutable strict parallel safe set search_path='' as $$
  select regexp_replace(student_private.study_text(value), '^(khoa|k|class of|cohort) *([0-9]+)$', '\2');
$$;

-- A verified mailbox establishes its domain, not a university's legal name.
-- Never expose the address or the local part. Visibility on other profiles is opt-in.
create function student_private.school_domain(student_id uuid)
returns text language sql stable security definer set search_path='' as $$
  select lower(split_part(btrim(u.email),'@',2))
  from auth.users u
  where u.id=school_domain.student_id and u.email_confirmed_at is not null
    and student_private.is_edu_email(u.email);
$$;

revoke all on function student_private.study_text(text), student_private.faculty_key(text),
  student_private.cohort_key(text), student_private.school_domain(uuid)
  from public, anon, authenticated;

create or replace function student_private.public_profile(student_id uuid)
returns jsonb language sql stable security definer set search_path='' as $$
 select jsonb_build_object(
   'fullName',coalesce(ps.display_name,'Sinh viên'),
   'age',case when coalesce((ps.privacy->>'age')::boolean,false) then extract(year from age((now() at time zone 'Asia/Ho_Chi_Minh')::date,p.birth_date))::integer end,
   'gender',case when coalesce((ps.privacy->>'gender')::boolean,false) then p.gender end,
   'schoolDomain',case when ps.privacy->'school' = 'true'::jsonb then student_private.school_domain(p.student_id) end,
   'faculty',case when coalesce((ps.privacy->>'faculty')::boolean,false) then p.faculty end,
   'cohort',case when coalesce((ps.privacy->>'cohort')::boolean,false) then p.cohort end,
   'connectionGoal',case when coalesce((ps.privacy->>'connectionGoal')::boolean,false) then p.connection_goal end,
   'bio',case when not coalesce(ps.moderation_hidden,true) and r.status='APPROVED' then r.bio end,
   'avatarAssetId',case when not coalesce(ps.moderation_hidden,true) and r.status='APPROVED' then a.id end,
   'interests',case when coalesce((ps.privacy->>'interests')::boolean,false) then coalesce((
     select jsonb_agg(jsonb_build_object('id',it.id,'name',it.name) order by it.name)
     from public.profile_interests pi join public.interests it on it.id=pi.interest_id
     where pi.student_id=p.student_id and pi.is_visible and it.is_active),'[]'::jsonb) else '[]'::jsonb end
 ) from public.profiles p left join student_private.profile_settings ps on ps.student_id=p.student_id
 left join student_private.profile_revisions r on r.id=ps.approved_revision_id
 left join student_private.media_assets a on a.id=r.avatar_asset_id and not a.moderation_hidden
 where p.student_id=public_profile.student_id;
$$;
