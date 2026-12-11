-- Trusted identity, editorial publication, and private media invariants; all fixtures roll back.
begin;
set local plpgsql.check_asserts = on;
do $$
declare
  student uuid := gen_random_uuid();
  other_student uuid := gen_random_uuid();
  student_number text := substr(replace(student::text,'-',''),1,20);
  other_number text := substr(replace(other_student::text,'-',''),1,20);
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
  foreach relation_name in array array['student_roster','student_identities','account_controls','media_assets','profile_settings','profile_revisions','identity_requests'] loop
    assert (select relrowsecurity from pg_class where oid=to_regclass('student_private.'||relation_name)), relation_name||' needs RLS';
    foreach role_name in array array['anon','authenticated'] loop
      assert not has_table_privilege(role_name,'student_private.'||relation_name,'SELECT, INSERT, UPDATE, DELETE'), relation_name||' must be private';
    end loop;
  end loop;
  assert exists(select 1 from storage.buckets where id='media-content' and not public and file_size_limit=5242880), 'Storage must be private and capped';
  update student_private.pilot_settings set signups_open=true where singleton;
  insert into student_private.student_roster(student_number,email,full_name,birth_date,faculty,class_name,cohort)
    values(student_number,student_email,'Trusted identity',(current_date-interval '25 years')::date,'FIT','SE01','2022'),
      (other_number,other_email,'Other identity',(current_date-interval '25 years')::date,'FIT','SE02','2022');
  insert into auth.users(id,email,email_confirmed_at,raw_user_meta_data)
    values(student,student_email,now(),jsonb_build_object('fullname','Untrusted signup','birthdate','2000-01-01')),
      (other_student,other_email,now(),jsonb_build_object('fullname','Other signup','birthdate','2000-01-01'));
  assert not student_private.is_pilot_member(student), 'Signup alone is not verified enrollment';
  insert into student_private.student_identities(student_id,student_number) values(student,student_number);
  assert student_private.is_pilot_member(student), 'Matched confirmed roster identity must be admitted';
  begin
    insert into student_private.student_identities(student_id,student_number) values(other_student,student_number);
    raise exception 'One roster identity cannot belong to two accounts';
  exception when unique_violation then null; end;
  insert into student_private.profile_settings(student_id,display_name,phone)
    values(student,'Public nickname','0900000000') on conflict(student_id) do update set display_name=excluded.display_name,phone=excluded.phone;
  update public.profiles set visibility='CON_HOAT_DONG' where student_id=student;
  insert into student_private.profile_revisions(student_id,bio,version) values(student,'Pending bio',1) returning id into approved;
  assert not student_private.is_profile_published(student), 'Pending content is not published';
  projection:=student_private.public_profile(student);
  assert projection->>'fullName'='Public nickname', 'Projection must use nickname';
  assert projection->>'bio' is null and not projection ? 'phone' and not projection ? 'studentNumber', 'Private identity and draft must not leak';
  begin
    update student_private.profile_settings set approved_revision_id=approved where student_id=student;
    raise exception 'Pending revision must not be assigned as approved';
  exception when check_violation then null; end;
  update student_private.profile_revisions set status='APPROVED',reviewed_at=now() where id=approved;
  update student_private.profile_settings set approved_revision_id=approved where student_id=student;
  assert student_private.is_profile_published(student), 'Approved active profile must publish';
  insert into student_private.profile_revisions(student_id,bio,version) values(student,'Secret next draft',2) returning id into pending;
  assert student_private.public_profile(student)->>'bio'='Pending bio', 'A later draft must preserve last approved public bio';
  begin
    update student_private.profile_revisions set bio='Mutated after review' where id=approved;
    raise exception 'Approved content must be immutable';
  exception when check_violation then null; end;
  insert into student_private.media_assets(id,owner_id,object_path,content_type)
    values(image_id,other_student,other_student::text||'/test.png','image/png');
  begin
    insert into student_private.profile_revisions(student_id,avatar_asset_id,version) values(other_student,image_id,1);
    raise exception 'Unfinalized image must not enter moderation';
  exception when check_violation then null; end;
  update student_private.media_assets set finalized_at=now(),size_bytes=68 where id=image_id;
  begin
    update student_private.profile_revisions set status='REJECTED' where id=pending;
    insert into student_private.profile_revisions(student_id,avatar_asset_id,version) values(student,image_id,3);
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
  insert into student_private.profile_revisions(student_id,bio,avatar_asset_id,version)
    values(student,'Public bio with portrait',shown_image,3) returning id into approved;
  update student_private.profile_revisions set status='APPROVED' where id=approved;
  update student_private.profile_settings set approved_revision_id=approved where student_id=student;
  assert student_private.public_profile(student)->>'avatarAssetId'=shown_image::text, 'Approved portrait is public';

  update student_private.media_assets set moderation_hidden=true where id=shown_image;
  projection:=student_private.public_profile(student);
  assert student_private.is_profile_published(student) and projection->>'bio'='Public bio with portrait'
    and projection->>'avatarAssetId' is null, 'Image-only moderation must preserve profile and bio';

  insert into student_private.profile_revisions(student_id,bio,avatar_asset_id,version)
    values(student,'Public bio with portrait',replacement_image,4) returning id into pending;
  assert student_private.public_profile(student)->>'avatarAssetId' is null, 'Replacement portrait must wait for manual approval';
  update student_private.profile_revisions set status='APPROVED' where id=pending;
  update student_private.profile_settings set approved_revision_id=pending where student_id=student;
  assert student_private.public_profile(student)->>'avatarAssetId'=replacement_image::text, 'Approved replacement is public';

  insert into student_private.account_controls(student_id,deactivated_at) values(student,now()) on conflict(student_id) do update set deactivated_at=excluded.deactivated_at;
  assert not student_private.is_pilot_member(student) and not student_private.is_profile_published(student), 'Self deactivation removes membership and publication';
  update student_private.account_controls set deactivated_at=null where student_id=student;
  update public.students set account_status='KHOA_VINH_VIEN' where id=student;
  assert not student_private.is_profile_published(student), 'Permanent bans remain unpublished';
end;
$$;
rollback;
