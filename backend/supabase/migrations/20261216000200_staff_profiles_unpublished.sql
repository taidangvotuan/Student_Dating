-- Moderators and admins oversee the pilot; they do not take part in it.
-- A staff account's profile is never published, so it never appears in
-- discovery, cannot be liked and cannot be matched, even if the account also
-- holds a linked student identity from before its promotion.
create or replace function student_private.is_profile_published(student_id uuid)
returns boolean language sql stable security definer set search_path='' as $$
 select exists(select 1 from public.profiles p join public.students s on s.id=p.student_id
   join student_private.profile_settings ps on ps.student_id=p.student_id
   join student_private.profile_revisions r on r.id=ps.approved_revision_id and r.student_id=p.student_id
   join student_private.student_identities i on i.student_id=p.student_id
   where p.student_id=is_profile_published.student_id and s.account_status='HOAT_DONG'
     and p.visibility='CON_HOAT_DONG' and not ps.moderation_hidden and r.status='APPROVED'
     and student_private.is_pilot_member(p.student_id)
     and not exists(select 1 from public.user_roles ur
       where ur.user_id=p.student_id and ur.role::text in ('ADMIN','MODERATOR')));
$$;
revoke all on function student_private.is_profile_published(uuid) from public, anon, authenticated;
