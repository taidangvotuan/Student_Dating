-- Run after applying all migrations.
begin;
set local plpgsql.check_asserts = on;

do $$
declare
  api_role text;
  relation_name text;
  operation text;
begin
  assert to_regclass('public.verifications') is null,
    'Legacy card verification table must be removed';
  assert to_regclass('student_private.verifications') is null,
    'Legacy card verification table must not exist in the private schema';
  assert to_regtype('public."VerificationStatus"') is null,
    'Legacy card verification enum must be removed';
  assert to_regclass('student_private.profile_locations') is null,
    'GPS location table must be removed';
  assert not exists (
    select 1 from pg_attribute
    where attrelid = 'public.search_preferences'::regclass
      and attname = 'max_distance_km' and not attisdropped
  ), 'Search preferences must not store a distance limit';

  foreach api_role in array array['anon', 'authenticated'] loop
    assert not has_schema_privilege(api_role, 'student_private', 'USAGE'),
      format('%s may not use the private schema', api_role);
    assert not has_function_privilege(api_role, 'public.handle_new_auth_user()', 'EXECUTE'),
      format('%s may not invoke the signup trigger function', api_role);
  end loop;

  foreach relation_name in array array['student_private.student_roster', 'student_private.student_identities'] loop
    assert (select relrowsecurity from pg_class where oid = to_regclass(relation_name)),
      format('%s must exist and have RLS enabled', relation_name);
    foreach api_role in array array['anon', 'authenticated'] loop
      foreach operation in array array['SELECT', 'INSERT', 'UPDATE', 'DELETE', 'TRUNCATE', 'REFERENCES', 'TRIGGER'] loop
        assert not has_table_privilege(api_role, relation_name, operation),
          format('%s may not %s %s directly', api_role, operation, relation_name);
      end loop;
      foreach operation in array array['SELECT', 'INSERT', 'UPDATE', 'REFERENCES'] loop
        assert not has_any_column_privilege(api_role, relation_name, operation),
          format('%s may not %s any column of %s directly', api_role, operation, relation_name);
      end loop;
    end loop;
  end loop;
end;
$$;

select 'Roster verification schema and access checks passed' as result;
rollback;
