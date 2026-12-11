alter table student_private.media_assets
  add column moderation_hidden boolean not null default false;

create or replace function student_private.public_profile(student_id uuid)
returns jsonb language sql stable security definer set search_path='' as $$
 select jsonb_build_object(
   'fullName',coalesce(ps.display_name,'Sinh viên UIT'),
   'age',case when coalesce((ps.privacy->>'age')::boolean,false) then extract(year from age((now() at time zone 'Asia/Ho_Chi_Minh')::date,p.birth_date))::integer end,
   'gender',case when coalesce((ps.privacy->>'gender')::boolean,false) then p.gender end,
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
