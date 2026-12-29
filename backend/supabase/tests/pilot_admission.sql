-- Use synthetic users and roll back all test data and settings.
begin;
set local plpgsql.check_asserts = on;

do $$
declare
  first_user uuid := gen_random_uuid();
  second_user uuid := gen_random_uuid();
  threshold date := ((now() at time zone 'Asia/Ho_Chi_Minh')::date - interval '18 years')::date;
  threshold_metadata jsonb := jsonb_build_object('terms_accepted',true,'terms_version','2026-12-29','fullname', 'Pilot Test', 'birthdate', threshold);
  first_email text := 'pilot-test-one@gm.uit.edu.vn';
  second_email text := 'pilot-test-two@hcmut.edu.vn';
  invalid_metadata jsonb;
begin
  foreach invalid_metadata in array array[
    threshold_metadata - 'terms_accepted',
    threshold_metadata - 'terms_version',
    threshold_metadata || '{"terms_accepted":false}',
    threshold_metadata || '{"terms_accepted":"true"}',
    threshold_metadata || '{"terms_version":"obsolete"}'
  ] loop
    begin
      insert into auth.users (id, email, raw_user_meta_data)
      values (first_user, first_email, invalid_metadata);
      raise exception 'Signup without explicit consent to the current terms should be rejected.';
    exception when check_violation then
      null;
    end;
  end loop;
  -- Signup is open to every *.edu.vn address; nobody imports or invites students.
  begin
    insert into auth.users (id, email, raw_user_meta_data)
    values (first_user, 'pilot-test@gmail.com', threshold_metadata);
    raise exception 'A non-student email should be rejected.';
  exception when check_violation then
    null;
  end;

  begin
    insert into auth.users (id, email, raw_user_meta_data)
    values (first_user, 'pilot-test@fakeedu.vn', threshold_metadata);
    raise exception 'A domain that only ends in "edu.vn" should be rejected.';
  exception when check_violation then
    null;
  end;

  begin
    insert into auth.users (id, email, raw_user_meta_data)
    values (first_user, 'pilot-test@edu.vn', threshold_metadata);
    raise exception 'The bare edu.vn domain is not a school.';
  exception when check_violation then
    null;
  end;

  begin
    insert into auth.users (id, email, raw_user_meta_data)
    values (
      first_user, first_email,
      threshold_metadata || jsonb_build_object('birthdate', threshold + 1)
    );
    raise exception 'A user one day below the age threshold should be rejected.';
  exception when check_violation then
    null;
  end;

  insert into auth.users (id, email, raw_user_meta_data)
  values
    (first_user, first_email, threshold_metadata),
    (second_user, second_email, threshold_metadata);

  update auth.users set raw_user_meta_data = raw_user_meta_data - 'terms_version' where id = first_user;
  assert (select terms_version = '2026-12-29' and accepted_at = now()
          from student_private.signup_consents where user_id = first_user),
    'Server-side consent evidence should survive changes to user-editable metadata.';
  assert not has_table_privilege('authenticated', 'student_private.signup_consents', 'UPDATE'),
    'A client may not change consent records.';
  assert not has_table_privilege('anon', 'student_private.account_requests', 'SELECT')
     and not has_table_privilege('authenticated', 'student_private.account_requests', 'INSERT'),
    'Private account requests must go through the server.';

  assert not student_private.is_pilot_member(first_user),
    'An unconfirmed user cannot access the pilot.';
  assert (select role = 'USER' from public.user_roles where user_id = first_user),
    'A fresh signup must receive the default role.';
  assert (select full_name = 'Pilot Test' and birth_date = threshold from public.profiles where student_id = first_user),
    'Signup must provision a profile from validated metadata.';

  update auth.users set email_confirmed_at = now() where id in (first_user, second_user);
  assert student_private.is_pilot_member(first_user),
    'A confirmed UIT address at the 18-year boundary is allowed.';
  assert student_private.is_pilot_member(second_user),
    'A confirmed address from another *.edu.vn school is allowed.';

  update student_private.account_controls set deactivated_at = now() where student_id = first_user;
  assert not student_private.is_pilot_member(first_user),
    'Deactivation must remove pilot access.';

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
