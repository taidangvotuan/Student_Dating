-- Run on a test database after applying all migrations. Fixtures are rolled back.
begin;
set local plpgsql.check_asserts = on;

do $$
declare
  api_role text;
  relation_name text;
  operation text;
  first_id uuid := gen_random_uuid();
  second_id uuid := gen_random_uuid();
  first_email text := first_id::text || '@uit.edu.vn';
  second_email text := second_id::text || '@uit.edu.vn';
  details jsonb := jsonb_build_object(
    'terms_accepted', true, 'terms_version', '2026-12-29',
    'fullname', 'Synthetic Pilot',
    'birthdate', (current_date - interval '25 years')::date
  );
  claims jsonb;
begin
  foreach relation_name in array array[
    'student_private.pilot_settings',
    'student_private.pilot_invitations',
    'student_private.match_work',
    'student_private.pilot_account_audit',
    'public.students',
    'public.user_roles',
    'public.matches',
    'public.conversations',
    'public.messages',
    'public.report_histories'
  ] loop
    assert (select relrowsecurity from pg_class where oid = to_regclass(relation_name)),
      format('%s must have RLS enabled', relation_name);
    foreach api_role in array array['anon', 'authenticated'] loop
      foreach operation in array array['SELECT', 'INSERT', 'UPDATE', 'DELETE'] loop
        assert not has_table_privilege(api_role, relation_name, operation),
          format('%s may not %s %s directly', api_role, operation, relation_name);
      end loop;
    end loop;
  end loop;

  assert has_function_privilege('supabase_auth_admin', 'public.custom_access_token_hook(jsonb)', 'EXECUTE'),
    'Supabase Auth must be able to invoke the role hook.';
  foreach api_role in array array['anon', 'authenticated'] loop
    assert not has_function_privilege(api_role, 'public.custom_access_token_hook(jsonb)', 'EXECUTE'),
      format('%s may not invoke the role hook', api_role);
  end loop;

  update student_private.pilot_settings set signups_open = true where singleton;
  insert into student_private.pilot_invitations(email) values (first_email), (second_email);
  insert into student_private.student_roster(student_number,email,full_name,birth_date,faculty,class_name,cohort)
    values('OPS_TEST_ONE',first_email,'Synthetic Pilot',(current_date-interval '25 years')::date,'FIT','SE01','2022'),
      ('OPS_TEST_TWO',second_email,'Synthetic Pilot',(current_date-interval '25 years')::date,'FIT','SE02','2022');
  insert into auth.users (id, email, raw_user_meta_data, email_confirmed_at)
  values (first_id, first_email, details, now()), (second_id, second_email, details, now());
  insert into student_private.student_identities(student_id,student_number) values(first_id,'OPS_TEST_ONE');
  assert student_private.is_pilot_member(first_id), 'Operations actor must have a confirmed roster identity.';
  -- Keep the second fixture unenrolled to verify retention even before enrollment.

  assert (select visibility = 'BI_AN' from public.profiles where student_id = first_id),
    'New profiles must stay hidden until the student opts in.';
  update public.user_roles set role = 'MODERATOR' where user_id = first_id;

  claims := public.custom_access_token_hook(
    jsonb_build_object('user_id', first_id, 'claims', '{"app_metadata":{"provider":"email"}}'::jsonb)
  );
  assert claims #>> '{claims,app_metadata,user_role}' = 'MODERATOR',
    'Role claims must reflect the database assignment.';
  assert claims #>> '{claims,app_metadata,provider}' = 'email',
    'The hook must preserve other app metadata.';
  claims := public.custom_access_token_hook(
    jsonb_build_object('user_id', second_id, 'claims', '{}'::jsonb)
  );
  assert claims #>> '{claims,app_metadata,user_role}' = 'USER',
    'A regular student must receive the USER claim.';

  insert into student_private.match_work (actor_id, target_id) values (first_id, second_id);
  insert into student_private.match_work (actor_id, target_id) values (first_id, second_id)
    on conflict (actor_id, target_id) do nothing;
  assert (
    select count(*) = 1 from student_private.match_work
    where actor_id = first_id and target_id = second_id and attempts = 0 and available_at <= now()
  ), 'The same queued pair stays unique and a new job is immediately available.';

  begin
    delete from student_private.match_work where actor_id = first_id and target_id = second_id;
    raise exception using errcode = 'P9001', message = 'Synthetic failed processing transaction';
  exception when sqlstate 'P9001' then
    null;
  end;
  assert exists (
    select 1 from student_private.match_work where actor_id = first_id and target_id = second_id
  ), 'A failed processing transaction must restore the claimed job.';

  update student_private.match_work set attempts = attempts + 1, available_at = now() + interval '1 minute'
  where actor_id = first_id and target_id = second_id;
  assert exists (
    select 1 from student_private.match_work
    where actor_id = first_id and target_id = second_id and attempts = 1 and available_at > now()
  ), 'Retry state must persist and delay further processing.';

  begin
    insert into student_private.match_work (actor_id, target_id) values (first_id, first_id);
    raise exception 'Self matching must be rejected.';
  exception when check_violation then
    null;
  end;

  begin
    update student_private.match_work set attempts = -1 where actor_id = first_id and target_id = second_id;
    raise exception 'The attempt counter must reject negative values.';
  exception when check_violation then
    null;
  end;

  begin
    insert into student_private.pilot_account_audit (actor_id, student_id, reason)
    values (first_id, second_id, '   ');
    raise exception 'An account restore audit entry must have a reason.';
  exception when check_violation then
    null;
  end;

  insert into student_private.pilot_account_audit (actor_id, student_id, reason)
  values (first_id, second_id, 'Synthetic review completed');
  assert exists (
    select 1 from student_private.pilot_account_audit
    where actor_id = first_id and student_id = second_id and reason = 'Synthetic review completed'
  ), 'The restoring actor and reason must be retained in the private audit trail.';

  begin
    delete from auth.users where id = second_id;
    raise exception 'Hard deletion must not erase activity history.';
  exception when foreign_key_violation then null; end;
  assert exists(select 1 from auth.users where id=second_id), 'A rejected hard deletion must preserve the account.';
  assert exists (
    select 1 from student_private.match_work where actor_id = first_id and target_id = second_id
  ), 'A rejected hard deletion must preserve queued matching work.';
end;
$$;

select 'Pilot operations, role and privacy checks passed' as result;
rollback;
