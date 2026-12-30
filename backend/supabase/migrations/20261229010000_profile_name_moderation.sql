-- Snapshot the name together with the bio and image. Existing published profiles
-- keep their public name. Unpublished names stay available as drafts only.
alter table student_private.profile_revisions
  add column display_name text not null default 'Sinh viên'
    check (char_length(btrim(display_name)) between 2 and 80);

update student_private.profile_revisions r
set display_name = ps.display_name
from student_private.profile_settings ps
where ps.student_id = r.student_id
  and (ps.approved_revision_id = r.id or r.status = 'PENDING')
  and ps.display_name <> 'Sinh viên';

insert into student_private.profile_revisions(student_id, display_name, version)
select ps.student_id, ps.display_name, coalesce(max(r.version), 0) + 1
from student_private.profile_settings ps
left join student_private.profile_revisions r on r.student_id = ps.student_id
where ps.approved_revision_id is null and ps.display_name <> 'Sinh viên'
group by ps.student_id, ps.display_name
having count(*) filter (where r.status = 'PENDING') = 0;

update student_private.profile_settings
set display_name = 'Sinh viên'
where approved_revision_id is null and display_name <> 'Sinh viên';

create or replace function student_private.preserve_revision_content()
returns trigger language plpgsql set search_path='' as $$
begin
  if row(new.student_id,new.display_name,new.bio,new.avatar_asset_id,new.version,new.created_at)
    is distinct from row(old.student_id,old.display_name,old.bio,old.avatar_asset_id,old.version,old.created_at)
  then raise exception 'Revision content is immutable; submit a new revision.' using errcode='check_violation'; end if;
  if old.status <> 'PENDING' and new.status <> old.status
  then raise exception 'A reviewed revision cannot change its decision.' using errcode='check_violation'; end if;
  return new;
end; $$;

-- Human and AI approval both move this pointer. Publish the reviewed snapshot
-- atomically and reject attempts to change only the cached public name.
create or replace function student_private.validate_approved_revision()
returns trigger language plpgsql set search_path='' as $$
declare
  approved_name text := 'Sinh viên';
begin
  if new.approved_revision_id is not null then
    select display_name into approved_name from student_private.profile_revisions
    where id = new.approved_revision_id and student_id = new.student_id and status = 'APPROVED';
    if not found then
      raise exception 'Public content must reference an approved revision owned by this student.' using errcode='check_violation';
    end if;
  end if;
  if new.display_name is distinct from approved_name and
    ((tg_op = 'UPDATE' and new.approved_revision_id is not distinct from old.approved_revision_id)
      or (tg_op = 'INSERT' and new.approved_revision_id is null))
  then raise exception 'Display names must be approved before publication.' using errcode='check_violation'; end if;
  new.display_name := approved_name;
  return new;
end; $$;

drop trigger validate_approved_revision on student_private.profile_settings;
create trigger validate_approved_revision
  before insert or update of approved_revision_id, student_id, display_name
  on student_private.profile_settings
  for each row execute function student_private.validate_approved_revision();

-- Restrict the admin account query to the small set of restorable images.
create index media_assets_hidden_by_owner on student_private.media_assets(owner_id, created_at desc)
  where moderation_hidden and finalized_at is not null;
