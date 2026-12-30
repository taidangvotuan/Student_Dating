begin;
set local plpgsql.check_asserts = on;
do $$
declare student uuid := gen_random_uuid();
begin
  assert student_private.faculty_key('  cNtT  ') = student_private.faculty_key('Công   nghệ thông tin');
  assert student_private.faculty_key('Khoa học máy tính') = student_private.faculty_key('KHMT');
  assert student_private.faculty_key('Software Engineering') = student_private.faculty_key('Kỹ thuật phần mềm');
  assert student_private.faculty_key('Công nghệ thông tin') <> student_private.faculty_key('Hệ thống thông tin');
  assert student_private.faculty_key('Ngôn ngữ Anh') <> student_private.faculty_key('Ngôn ngữ');
  assert student_private.faculty_key(null) is null;
  assert student_private.cohort_key('Khóa 2022') = student_private.cohort_key('K2022');
  assert student_private.cohort_key('k 17') = student_private.cohort_key('17');
  assert student_private.cohort_key('K17') <> student_private.cohort_key('2017');
  assert student_private.cohort_key('K2023A') <> student_private.cohort_key('K2023B');
  assert not has_function_privilege('anon', 'student_private.school_domain(uuid)', 'EXECUTE');
  assert not has_function_privilege('authenticated', 'student_private.school_domain(uuid)', 'EXECUTE');
  insert into auth.users(id,email,raw_user_meta_data) values
    (student,student::text||'@sv.example.edu.vn',
      '{"terms_accepted":true,"terms_version":"2026-12-29","fullname":"School test","birthday":"2000-02-03"}');
  assert student_private.school_domain(student) is null;
  update auth.users set email_confirmed_at=now() where id=student;
  assert student_private.school_domain(student)='sv.example.edu.vn';
  assert student_private.public_profile(student)->>'schoolDomain' is null;
  update student_private.profile_settings set privacy=privacy||'{"school":true}'::jsonb where student_id=student;
  assert student_private.public_profile(student)->>'schoolDomain'='sv.example.edu.vn';
  assert not student_private.public_profile(student)::text like '%@%';
end
$$;
rollback;
