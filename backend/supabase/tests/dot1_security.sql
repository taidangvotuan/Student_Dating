-- Đợt 1: kiểm tra schema, quyền và trigger sau khi chạy toàn bộ migration.
-- Chạy trên DB thử nghiệm; mọi thay đổi được rollback.
begin;
set local plpgsql.check_asserts = on;

-- M1: enum khớp Prisma, PostGIS đã bật.
do $$
declare
  item record;
begin
  for item in
    select * from (values
      ('students', 'account_status', 'AccountStatus'),
      ('verifications', 'status', 'VerificationStatus'),
      ('profiles', 'visibility', 'ProfileVisibility'),
      ('interactions', 'kind', 'InteractionKind'),
      ('matches', 'status', 'MatchStatus'),
      ('conversations', 'status', 'ConversationStatus'),
      ('messages', 'status', 'MessageStatus')
    ) as expected(table_name, column_name, udt_name)
  loop
    assert exists (
      select 1 from information_schema.columns c
      where c.table_schema = 'public' and c.table_name = item.table_name
        and c.column_name = item.column_name and c.udt_name = item.udt_name
    ), format('public.%s.%s must use enum %s', item.table_name, item.column_name, item.udt_name);
  end loop;

  assert exists (select 1 from pg_extension where extname = 'postgis'),
    'PostGIS must be installed for discovery distance queries';
  assert exists (
    select 1 from pg_enum e join pg_type t on t.oid = e.enumtypid
    where t.typname = 'AccountStatus' and e.enumlabel = 'CHO_XAC_THUC'
  ), 'AccountStatus must contain CHO_XAC_THUC';
  assert exists (
    select 1 from pg_enum e join pg_type t on t.oid = e.enumtypid
    where t.typname = 'AccountStatus' and e.enumlabel = 'NGUNG_SU_DUNG'
  ), 'AccountStatus must contain NGUNG_SU_DUNG';
end;
$$;

-- C9 + bảng mới: client không ghi được, không đọc được bảng nội bộ hay cột riêng tư.
do $$
declare
  api_role text;
  operation text;
  table_name text;
begin
  foreach api_role in array array['anon', 'authenticated'] loop
    foreach table_name in array array[
      'public.profiles', 'public.profile_interests', 'public.search_preferences',
      'public.notifications', 'public.notification_recipients'
    ] loop
      foreach operation in array array['INSERT', 'UPDATE', 'DELETE', 'TRUNCATE'] loop
        assert not has_table_privilege(api_role, table_name, operation),
          format('%s must not have %s on %s', api_role, operation, table_name);
      end loop;
    end loop;

    foreach table_name in array array[
      'public.lich_su_xu_ly', 'public.anh_ho_so', 'public.nhom_so_thich', 'public.cau_hinh_he_thong'
    ] loop
      foreach operation in array array['SELECT', 'INSERT', 'UPDATE', 'DELETE'] loop
        assert not has_table_privilege(api_role, table_name, operation),
          format('%s must not have %s on %s', api_role, operation, table_name);
      end loop;
      assert (select relrowsecurity from pg_class where oid = table_name::regclass),
        format('%s must have RLS enabled', table_name);
    end loop;
  end loop;

  assert not has_column_privilege('authenticated', 'public.profiles', 'so_dien_thoai', 'SELECT'),
    'Phone numbers must not be readable through the Data API';
  assert not has_column_privilege('authenticated', 'public.profiles', 'lop', 'SELECT'),
    'Class names must not be readable through the Data API until field privacy exists';
  assert not exists (
    select 1 from pg_policies
    where schemaname = 'public'
      and policyname in (
        'profiles_insert_self', 'profiles_update_self',
        'profile_interests_insert_self', 'profile_interests_update_self',
        'profile_interests_delete_self', 'search_preferences_insert_self',
        'search_preferences_update_self', 'search_preferences_delete_self',
        'notification_recipients_update_own'
      )
  ), 'Client write policies must be removed';
end;
$$;

-- M18: báo cáo và lịch sử không bị xóa dây chuyền.
do $$
begin
  assert (select confdeltype from pg_constraint where conname = 'reports_reporter_id_fkey') = 'r',
    'reports.reporter_id must be ON DELETE RESTRICT';
  assert (select confdeltype from pg_constraint where conname = 'reports_reported_student_id_fkey') = 'r',
    'reports.reported_student_id must be ON DELETE RESTRICT';
  assert (select confdeltype from pg_constraint where conname = 'report_histories_report_id_fkey') = 'r',
    'report_histories.report_id must be ON DELETE RESTRICT';
end;
$$;

-- SEQ-12, C8, M16: trigger đăng ký và xác nhận email.
do $$
declare
  pending_id uuid := gen_random_uuid();
  confirmed_id uuid := gen_random_uuid();
  rejected boolean;
begin
  rejected := false;
  begin
    insert into auth.users (id, email, raw_user_meta_data)
    values (gen_random_uuid(), '24529990@gm.uit.edu.vn',
      jsonb_build_object('fullname', 'Underage Student',
        'birthdate', to_char(current_date - interval '17 years', 'YYYY-MM-DD')));
  exception when check_violation then
    rejected := true;
  end;
  assert rejected, 'Signup under the configured minimum age must be rejected';

  rejected := false;
  begin
    insert into auth.users (id, email, raw_user_meta_data)
    values (gen_random_uuid(), '24529991@gmail.com',
      jsonb_build_object('fullname', 'Outside Student', 'birthdate', '2004-01-01'));
  exception when check_violation then
    rejected := true;
  end;
  assert rejected, 'Signup from a domain outside cau_hinh_he_thong must be rejected';

  insert into auth.users (id, email, raw_user_meta_data)
  values (pending_id, '24529992@gm.uit.edu.vn',
    jsonb_build_object('fullname', 'Pending Student', 'birthdate', '2004-01-01', 'lop', 'KHMT2024'));
  assert (select account_status from public.students where id = pending_id) = 'CHO_XAC_THUC',
    'A new unconfirmed account must wait for email confirmation';
  assert (select lop from public.profiles where student_id = pending_id) = 'KHMT2024',
    'Signup metadata must populate the class name';

  update auth.users set email_confirmed_at = now() where id = pending_id;
  assert (select account_status from public.students where id = pending_id) = 'HOAT_DONG',
    'Confirming the email must activate the account';

  insert into auth.users (id, email, raw_user_meta_data, email_confirmed_at)
  values (confirmed_id, '24529993@gm.uit.edu.vn',
    jsonb_build_object('fullname', 'Confirmed Student', 'birthdate', '2004-01-01'), now());
  assert (select account_status from public.students where id = confirmed_id) = 'HOAT_DONG',
    'An account created with a confirmed email must be active immediately';

  -- Constraint-07: lich_su_xu_ly chỉ thêm.
  insert into public.lich_su_xu_ly (
    nguoi_thuc_hien_id, loai_doi_tuong, doi_tuong_id, sinh_vien_lien_quan_id,
    hanh_dong, gia_tri_cu, gia_tri_moi, ly_do
  ) values (
    confirmed_id, 'PHAN_QUYEN', pending_id::text, pending_id,
    'DOI_QUYEN', '{"role":"USER"}', '{"role":"MODERATOR"}', 'Test role change'
  );

  rejected := false;
  begin
    update public.lich_su_xu_ly set ly_do = 'tampered' where sinh_vien_lien_quan_id = pending_id;
  exception when restrict_violation then
    rejected := true;
  end;
  assert rejected, 'lich_su_xu_ly rows must not be updated';

  rejected := false;
  begin
    delete from public.lich_su_xu_ly where sinh_vien_lien_quan_id = pending_id;
  exception when restrict_violation then
    rejected := true;
  end;
  assert rejected, 'lich_su_xu_ly rows must not be deleted';

  rejected := false;
  begin
    insert into public.lich_su_xu_ly (
      nguoi_thuc_hien_id, loai_doi_tuong, doi_tuong_id, sinh_vien_lien_quan_id, hanh_dong
    ) values (confirmed_id, 'PHAN_QUYEN', pending_id::text, pending_id, 'DOI_QUYEN');
  exception when check_violation then
    rejected := true;
  end;
  assert rejected, 'A role change must record a reason';

  rejected := false;
  begin
    delete from public.cau_hinh_he_thong where khoa = 'tuoi_toi_thieu';
  exception when restrict_violation then
    rejected := true;
  end;
  assert rejected, 'Required configuration keys must not be deleted';

  rejected := false;
  begin
    update public.cau_hinh_he_thong set gia_tri = '16'::jsonb where khoa = 'tuoi_toi_thieu';
  exception when check_violation then
    rejected := true;
  end;
  assert rejected, 'The minimum age must not be configured below 18';
end;
$$;

select 'Đợt 1 schema, privilege and trigger checks passed' as result;
rollback;
