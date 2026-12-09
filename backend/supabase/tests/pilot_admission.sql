-- Use synthetic users and roll back all test data and settings.
begin;
set local plpgsql.check_asserts = on;

do $$
declare
  invited_user uuid := gen_random_uuid();
  second_user uuid := gen_random_uuid();
  threshold date := ((now() at time zone 'Asia/Ho_Chi_Minh')::date - interval '18 years')::date;
  threshold_metadata jsonb := jsonb_build_object('fullname', 'Pilot Test', 'birthdate', threshold);
  pilot_email text := 'pilot-test-one@gm.uit.edu.vn';
  second_email text := 'pilot-test-two@uit.edu.vn';
begin
  update student_private.pilot_settings set signups_open = false where singleton;
  insert into student_private.pilot_invitations(email) values (pilot_email), (second_email);
  insert into student_private.student_roster(student_number,email,full_name,birth_date,faculty,class_name,cohort)
    values('PILOT_TEST_ONE',pilot_email,'Pilot Test',threshold,'FIT','SE01','2022'),
      ('PILOT_TEST_TWO',second_email,'Pilot Test',threshold,'FIT','SE02','2022');
  begin
    insert into auth.users (id, email, raw_user_meta_data)
    values (invited_user, pilot_email, threshold_metadata);
    raise exception 'Paused signup should reject an invited email.';
  exception when check_violation then
    null;
  end;

  update student_private.pilot_settings set signups_open = true where singleton;
  begin
    insert into auth.users (id, email, raw_user_meta_data)
    values (invited_user, 'pilot-uninvited@gm.uit.edu.vn', threshold_metadata);
    raise exception 'An uninvited UIT email should be rejected.';
  exception when check_violation then
    null;
  end;

  begin
    insert into auth.users (id, email, raw_user_meta_data)
    values (invited_user, 'pilot-test-one@notuit.edu.vn', threshold_metadata);
    raise exception 'A different domain should be rejected.';
  exception when check_violation then
    null;
  end;

  begin
    insert into auth.users (id, email, raw_user_meta_data)
    values (
      invited_user, pilot_email,
      threshold_metadata || jsonb_build_object('birthdate', threshold + 1)
    );
    raise exception 'A user one day below the age threshold should be rejected.';
  exception when check_violation then
    null;
  end;

  insert into auth.users (id, email, raw_user_meta_data)
  values
    (invited_user, pilot_email, threshold_metadata),
    (second_user, second_email, threshold_metadata);

  assert not student_private.is_pilot_member(invited_user),
    'An unconfirmed user cannot access the pilot.';
  assert (select role = 'USER' from public.user_roles where user_id = invited_user),
    'A fresh signup must receive the default role.';
  assert (select full_name = 'Pilot Test' and birth_date = threshold from public.profiles where student_id = invited_user),
    'Signup must provision a profile from validated metadata.';
  assert not exists (select 1 from student_private.student_identities where student_id in (invited_user, second_user)),
    'Signup must not create a verified roster identity.';

  update auth.users set email_confirmed_at = now() where id in (invited_user, second_user);
  assert not student_private.is_pilot_member(invited_user),
    'A confirmed account must still complete trusted roster enrollment.';
  assert not exists (select 1 from student_private.student_identities where student_id in (invited_user, second_user)),
    'Email confirmation must not create a verified roster identity.';
  insert into student_private.student_identities(student_id,student_number)
    values(invited_user,'PILOT_TEST_ONE'),(second_user,'PILOT_TEST_TWO');
  assert student_private.is_pilot_member(invited_user),
    'A confirmed subdomain email at the 18-year boundary is allowed.';
  assert student_private.is_pilot_member(second_user),
    'A confirmed root domain address is allowed.';

  update student_private.pilot_settings set signups_open = false where singleton;
  assert student_private.is_pilot_member(invited_user),
    'Pausing signups must preserve existing allowed accounts.';
  delete from student_private.pilot_invitations where email = pilot_email;
  assert student_private.is_pilot_member(invited_user),
    'A verified roster member no longer depends on an invitation.';
  update student_private.student_roster set active=false where email=pilot_email;
  assert not student_private.is_pilot_member(invited_user),
    'Withdrawing roster admission must remove pilot access.';

  assert not has_schema_privilege('authenticated', 'student_private', 'USAGE'),
    'Authenticated clients must not be able to access the private schema.';
  assert not has_function_privilege('authenticated', 'student_private.is_pilot_member(uuid)', 'EXECUTE'),
    'Membership checks must only be callable from the backend.';
  assert not has_column_privilege('authenticated', 'public.profiles', 'birth_date', 'UPDATE'),
    'Authenticated clients cannot modify the date of birth directly.';
  assert not has_table_privilege('authenticated', 'public.messages', 'SELECT'),
    'Clients must access messages through the server authorization gate.';
end;
$$;

select 'Pilot admission and privacy checks passed' as result;
rollback;
