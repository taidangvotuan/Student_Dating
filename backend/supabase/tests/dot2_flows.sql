-- Đợt 2: kiểm tra schema, quyền và ràng buộc của các luồng SEQ mới. Mọi thay đổi được rollback.
begin;
set local plpgsql.check_asserts = on;

do $$
declare
  api_role text;
  operation text;
  table_name text;
begin
  foreach table_name in array array[
    'public.bien_phap_xu_ly', 'public.kiem_duyet_gioi_thieu', 'public.tieu_chi_so_thich'
  ] loop
    assert to_regclass(table_name) is not null, format('%s must exist', table_name);
    assert (select relrowsecurity from pg_class where oid = table_name::regclass),
      format('%s must have RLS enabled', table_name);
    foreach api_role in array array['anon', 'authenticated'] loop
      foreach operation in array array['SELECT', 'INSERT', 'UPDATE', 'DELETE'] loop
        assert not has_table_privilege(api_role, table_name, operation),
          format('%s must not have %s on %s', api_role, operation, table_name);
      end loop;
    end loop;
  end loop;

  -- M15 / Constraint-06: hồ sơ chỉ đọc qua backend để áp dụng cấu hình hiển thị.
  assert not has_column_privilege('authenticated', 'public.profiles', 'full_name', 'SELECT'),
    'Profiles must not be readable through the Data API';
  assert not has_table_privilege('authenticated', 'public.profile_interests', 'SELECT'),
    'Profile interests must not be readable through the Data API';

  assert exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'students' and column_name = 'khoa_den'
  ), 'students.khoa_den must exist';
  assert exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'reports' and column_name = 'assignee_id'
  ), 'reports.assignee_id must exist (M7)';
  assert exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'conversation_reads' and column_name = 'hidden_at'
  ), 'conversation_reads.hidden_at must exist (M3)';

  if to_regclass('storage.buckets') is not null then
    assert exists (select 1 from storage.buckets where id = 'private-documents' and not public),
      'private-documents bucket must exist and be private (M17)';
  end if;
end;
$$;

do $$
declare
  v_student uuid := gen_random_uuid();
  v_other uuid := gen_random_uuid();
  v_report uuid;
  rejected boolean;
begin
  insert into auth.users (id, email, raw_user_meta_data, email_confirmed_at) values
    (v_student, '24529981@gm.uit.edu.vn', jsonb_build_object('fullname', 'Dot2 A', 'birthdate', '2004-01-01'), now()),
    (v_other, '24529982@gm.uit.edu.vn', jsonb_build_object('fullname', 'Dot2 B', 'birthdate', '2004-01-01'), now());

  -- State-TaiKhoan: TAM_KHOA bắt buộc có khoa_den.
  rejected := false;
  begin
    update public.students set account_status = 'TAM_KHOA' where id = v_student;
  exception when check_violation then
    rejected := true;
  end;
  assert rejected, 'TAM_KHOA without khoa_den must be rejected';
  update public.students set account_status = 'TAM_KHOA', khoa_den = now() + interval '1 day'
  where id = v_student;
  update public.students set account_status = 'HOAT_DONG', khoa_den = null where id = v_student;

  -- C3: biện pháp TAM_KHOA phải có khoa_den; AN_NOI_DUNG phải có nội dung bị ẩn.
  rejected := false;
  begin
    insert into public.bien_phap_xu_ly (student_id, bien_phap, ly_do, nguoi_thuc_hien_id)
    values (v_student, 'TAM_KHOA', 'x', v_other);
  exception when check_violation then
    rejected := true;
  end;
  assert rejected, 'A TAM_KHOA sanction must carry khoa_den';

  rejected := false;
  begin
    insert into public.bien_phap_xu_ly (student_id, bien_phap, ly_do, nguoi_thuc_hien_id)
    values (v_student, 'AN_NOI_DUNG', 'x', v_other);
  exception when check_violation then
    rejected := true;
  end;
  assert rejected, 'An AN_NOI_DUNG sanction must name the hidden content';

  -- Constraint-07: hành động mới bắt buộc lý do.
  rejected := false;
  begin
    insert into public.lich_su_xu_ly (loai_doi_tuong, doi_tuong_id, hanh_dong)
    values ('TAI_KHOAN', v_student::text, 'AP_DUNG_BIEN_PHAP');
  exception when check_violation then
    rejected := true;
  end;
  assert rejected, 'AP_DUNG_BIEN_PHAP must record a reason';

  -- M17: bằng chứng là URL cũ hoặc đường dẫn trong thư mục bang-chung, không cả hai.
  insert into public.reports (reporter_id, reported_student_id, reason_category, context_fingerprint)
  values (v_other, v_student, 'SPAM', 'dot2-test') returning id into v_report;
  insert into public.report_evidences (report_id, duong_dan, position)
  values (v_report, v_other::text || '/bang-chung/shot.png', 0);
  rejected := false;
  begin
    insert into public.report_evidences (report_id, duong_dan, url, position)
    values (v_report, v_other::text || '/bang-chung/b.png', 'https://example.com/b.png', 1);
  exception when check_violation then
    rejected := true;
  end;
  assert rejected, 'Evidence must have exactly one source';
  rejected := false;
  begin
    insert into public.report_evidences (report_id, duong_dan, position)
    values (v_report, v_other::text || '/the-sinh-vien/card.png', 2);
  exception when check_violation then
    rejected := true;
  end;
  assert rejected, 'Evidence paths must be inside the bang-chung folder';

  -- M5: mỗi sinh viên tối đa một giới thiệu đang chờ duyệt.
  insert into public.kiem_duyet_gioi_thieu (student_id, noi_dung) values (v_student, 'Lần 1');
  rejected := false;
  begin
    insert into public.kiem_duyet_gioi_thieu (student_id, noi_dung) values (v_student, 'Lần 2');
  exception when unique_violation then
    rejected := true;
  end;
  assert rejected, 'Only one pending bio per student';

  -- M15: cấu hình hiển thị chỉ nhận giá trị boolean.
  rejected := false;
  begin
    update public.profiles set cau_hinh_hien_thi = '{"tuoi":"yes"}'::jsonb where student_id = v_student;
  exception when check_violation then
    rejected := true;
  end;
  assert rejected, 'Privacy flags must be booleans';

  -- M11: tên sở thích không trùng khi khác hoa thường.
  insert into public.interests (name) values ('Dot2 Cờ Vua');
  rejected := false;
  begin
    insert into public.interests (name) values ('  dot2 cờ vua ');
  exception when unique_violation then
    rejected := true;
  end;
  assert rejected, 'Interest names must be unique case-insensitively';
end;
$$;

select 'Đợt 2 schema, privilege and constraint checks passed' as result;
rollback;
