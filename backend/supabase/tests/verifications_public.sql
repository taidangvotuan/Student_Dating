-- Run after all migrations on a test database; no application data is changed.
begin;
set local plpgsql.check_asserts = on;

do $$
declare
  api_role text;
  operation text;
begin
  assert to_regclass('public.verifications') is not null,
    'Verification records must be in public for Prisma and the signup trigger';
  assert to_regclass('student_private.verifications') is null,
    'The old verification table must not remain in student_private';
  assert to_regclass('public.students') is not null,
    'Student accounts must remain in public';
  -- M1: profile_locations chuyển sang public cho khớp Prisma; vẫn không lộ qua Data API.
  assert to_regclass('public.profile_locations') is not null,
    'Profile locations must be in public for Prisma and discovery queries';
  assert to_regclass('student_private.profile_locations') is null,
    'The old profile location table must not remain in student_private';
  assert (select relrowsecurity from pg_class where oid = 'public.profile_locations'::regclass),
    'Profile location RLS must remain enabled';
  assert (select relrowsecurity from pg_class where oid = 'public.verifications'::regclass),
    'Verification RLS must remain enabled';
  assert exists (
    select 1 from pg_constraint
    where conrelid = 'public.verifications'::regclass
      and confrelid = 'public.students'::regclass and contype = 'f'
  ), 'Verification records must still reference student accounts';

  foreach api_role in array array['anon', 'authenticated'] loop
    foreach operation in array array['SELECT', 'INSERT', 'UPDATE', 'DELETE'] loop
      assert not has_table_privilege(api_role, 'public.verifications', operation),
        'Verification data must remain accessible only through the backend';
      assert not has_table_privilege(api_role, 'public.profile_locations', operation),
        'Exact profile locations must remain accessible only through the backend';
    end loop;
  end loop;
end;
$$;

select 'Verification schema and access checks passed' as result;
rollback;
