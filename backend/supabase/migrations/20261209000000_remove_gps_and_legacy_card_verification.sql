begin;

create or replace function public.handle_new_auth_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.students (id) values (new.id);

  insert into public.profiles (student_id, full_name, birth_date, gender, faculty, cohort)
  values (
    new.id,
    btrim(coalesce(new.raw_user_meta_data->>'fullname', new.raw_user_meta_data->>'full_name')),
    btrim(coalesce(
      new.raw_user_meta_data->>'birthdate',
      new.raw_user_meta_data->>'birthday',
      new.raw_user_meta_data->>'birth_date'
    ))::date,
    new.raw_user_meta_data->>'gender',
    new.raw_user_meta_data->>'faculty',
    new.raw_user_meta_data->>'cohort'
  );

  return new;
end;
$$;
revoke all on function public.handle_new_auth_user() from public, anon, authenticated;

drop table if exists public.verifications restrict;
drop type if exists public."VerificationStatus" restrict;
drop table if exists student_private.profile_locations restrict;
alter table if exists public.search_preferences
  drop column if exists max_distance_km restrict;

commit;
