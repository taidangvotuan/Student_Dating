-- Trusted identity, editorial publication, and private media invariants; all fixtures roll back.
begin;
set local plpgsql.check_asserts = on;
do $$
declare
  student uuid := gen_random_uuid();
  other_student uuid := gen_random_uuid();
  student_email text := student::text || '@uit.edu.vn';
  other_email text := other_student::text || '@uit.edu.vn';
  approved uuid;
  pending uuid;
  image_id uuid := gen_random_uuid();
  shown_image uuid := gen_random_uuid();
  replacement_image uuid := gen_random_uuid();
  projection jsonb;
  relation_name text;
  role_name text;
begin
  foreach relation_name in array array['account_controls','media_assets','profile_settings','profile_revisions'] loop
    assert (select relrowsecurity from pg_class where oid=to_regclass('student_private.'||relation_name)), relation_name||' needs RLS';
    foreach role_name in array array['anon','authenticated'] loop
      assert not has_table_privilege(role_name,'student_private.'||relation_name,'SELECT, INSERT, UPDATE, DELETE'), relation_name||' must be private';
    end loop;
  end loop;
  assert exists(select 1 from storage.buckets where id='media-content' and not public and file_size_limit=5242880), 'Storage must be private and capped';
  insert into auth.users(id,email,email_confirmed_at,raw_user_meta_data)
    values(student,student_email,null,jsonb_build_object('terms_accepted',true,'terms_version','2026-12-29','fullname','Signup name','birthdate','2000-01-01')),
      (other_student,other_email,now(),jsonb_build_object('terms_accepted',true,'terms_version','2026-12-29','fullname','Other signup','birthdate','2000-01-01'));
  assert not student_private.is_pilot_member(student), 'An unconfirmed email is not a verified student';
  update auth.users set email_confirmed_at=now() where id=student;
  assert student_private.is_pilot_member(student), 'A confirmed 18+ *.edu.vn email is admitted without any roster';
  assert exists(select 1 from student_private.profile_settings where student_id=student)
    and exists(select 1 from student_private.account_controls where student_id=student), 'Signup provisions private settings';
  update student_private.profile_settings set phone='0900000000' where student_id=student;
  update public.profiles set visibility='CON_HOAT_DONG' where student_id=student;
  insert into student_private.profile_revisions(student_id,display_name,bio,version) values(student,'Public nickname','Pending bio',1) returning id into approved;
  assert not student_private.is_profile_published(student), 'Pending content is not published';
  projection:=student_private.public_profile(student);
  assert projection->>'fullName'='Sinh viên', 'Pending nickname must not leak';
  assert projection->>'bio' is null and not projection ? 'phone' and not projection ? 'studentNumber', 'Private identity and draft must not leak';
  begin
    update student_private.profile_settings set approved_revision_id=approved where student_id=student;
    raise exception 'Pending revision must not be assigned as approved';
  exception when check_violation then null; end;
  update student_private.profile_revisions set status='APPROVED',reviewed_at=now() where id=approved;
  update student_private.profile_settings set approved_revision_id=approved where student_id=student;
  assert student_private.is_profile_published(student), 'Approved active profile must publish';
  assert student_private.public_profile(student)->>'fullName'='Public nickname', 'Approval must publish the reviewed nickname';
  insert into student_private.profile_revisions(student_id,display_name,bio,version) values(student,'Private draft name','Secret next draft',2) returning id into pending;
  assert student_private.public_profile(student)->>'fullName'='Public nickname', 'Next nickname must stay private';
  begin
    update student_private.profile_settings set display_name='Unreviewed nickname' where student_id=student;
    raise exception 'Direct nickname changes must not bypass review';
  exception when check_violation then null; end;
  begin
    update student_private.profile_revisions set display_name='Changed while assigned' where id=pending;
    raise exception 'The name under review must be immutable';
  exception when check_violation then null; end;
  assert student_private.public_profile(student)->>'bio'='Pending bio', 'A later draft must preserve last approved public bio';
  begin
    update student_private.profile_revisions set bio='Mutated after review' where id=approved;
    raise exception 'Approved content must be immutable';
  exception when check_violation then null; end;
  insert into student_private.media_assets(id,owner_id,object_path,content_type)
    values(image_id,other_student,other_student::text||'/test.png','image/png');
  begin
    insert into student_private.profile_revisions(student_id,display_name,avatar_asset_id,version) values(other_student,'Other',image_id,1);
    raise exception 'Unfinalized image must not enter moderation';
  exception when check_violation then null; end;
  update student_private.media_assets set finalized_at=now(),size_bytes=68 where id=image_id;
  begin
    update student_private.profile_revisions set status='REJECTED' where id=pending;
    insert into student_private.profile_revisions(student_id,display_name,avatar_asset_id,version) values(student,'Public nickname',image_id,3);
    raise exception 'A student cannot submit another owner image';
  exception when check_violation then null; end;
  update student_private.profile_settings set privacy='{"age":false,"gender":false,"faculty":false,"cohort":false,"interests":false,"connectionGoal":false}' where student_id=student;
  projection:=student_private.public_profile(student);
  assert projection->>'age' is null and projection->>'faculty' is null and projection->'interests'='[]'::jsonb, 'Privacy settings must redact public fields';
  update student_private.profile_settings set moderation_hidden=true where student_id=student;
  assert not student_private.is_profile_published(student) and student_private.public_profile(student)->>'bio' is null, 'Moderator hide must redact editorial content';
  update student_private.profile_settings set moderation_hidden=false where student_id=student;

  insert into student_private.media_assets(id,owner_id,object_path,content_type,finalized_at,size_bytes)
    values(shown_image,student,student::text||'/shown.png','image/png',now(),68),
      (replacement_image,student,student::text||'/replacement.png','image/png',now(),68);
  update student_private.profile_revisions set status='REJECTED' where id=pending;
  assert student_private.public_profile(student)->>'fullName'='Public nickname', 'Rejection must preserve the approved nickname';
  insert into student_private.profile_revisions(student_id,display_name,bio,avatar_asset_id,version)
    values(student,'Public nickname','Public bio with portrait',shown_image,3) returning id into approved;
  update student_private.profile_revisions set status='APPROVED' where id=approved;
  update student_private.profile_settings set approved_revision_id=approved where student_id=student;
  assert student_private.public_profile(student)->>'avatarAssetId'=shown_image::text, 'Approved portrait is public';

  update student_private.media_assets set moderation_hidden=true where id=shown_image;
  projection:=student_private.public_profile(student);
  assert student_private.is_profile_published(student) and projection->>'bio'='Public bio with portrait'
    and projection->>'avatarAssetId' is null, 'Image-only moderation must preserve profile and bio';

  insert into student_private.profile_revisions(student_id,display_name,bio,avatar_asset_id,version)
    values(student,'New nickname','Public bio with portrait',replacement_image,4) returning id into pending;
  assert student_private.public_profile(student)->>'avatarAssetId' is null, 'Replacement portrait must wait for manual approval';
  update student_private.profile_revisions set status='APPROVED' where id=pending;
  update student_private.profile_settings set approved_revision_id=pending where student_id=student;
  assert student_private.public_profile(student)->>'avatarAssetId'=replacement_image::text, 'Approved replacement is public';
  assert student_private.public_profile(student)->>'fullName'='New nickname', 'New name and image publish together';

  insert into student_private.account_controls(student_id,deactivated_at) values(student,now()) on conflict(student_id) do update set deactivated_at=excluded.deactivated_at;
  assert not student_private.is_pilot_member(student) and not student_private.is_profile_published(student), 'Self deactivation removes membership and publication';
  update student_private.account_controls set deactivated_at=null where student_id=student;
  update public.students set account_status='KHOA_VINH_VIEN' where id=student;
  assert not student_private.is_profile_published(student), 'Permanent bans remain unpublished';
end;
$$;
rollback;
