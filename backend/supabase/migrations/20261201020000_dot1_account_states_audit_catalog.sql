-- Đợt 1: trạng thái tài khoản, lịch sử xử lý, ảnh hồ sơ, nhóm sở thích, cấu hình hệ thống.
--   M16 / State-TaiKhoan / SEQ-12: tài khoản mới ở CHO_XAC_THUC, chuyển HOAT_DONG khi
--        auth.users.email_confirmed_at có giá trị.
--   C4, C3, Constraint-07: bảng lich_su_xu_ly chỉ thêm, không sửa/xóa.
--   M5: bảng anh_ho_so. M11: nhom_so_thich, cau_hinh_he_thong. M15: profiles.lop, so_dien_thoai.
--   C8 / SEQ-12: trigger đăng ký đọc tuổi tối thiểu và miền email từ cau_hinh_he_thong.
--   M18 / Constraint-07: xóa sinh viên không được kéo theo báo cáo và lịch sử xử lý.
-- Yêu cầu chạy sau 20261201010000_dot1_schema_alignment.sql (enum AccountStatus đã có
-- CHO_XAC_THUC, NGUNG_SU_DUNG và đã được commit).

begin;
set local lock_timeout = '5s';

-- 1. Enum mới ----------------------------------------------------------------------------
do $$
begin
  if not exists (select 1 from pg_type where typname = 'LoaiDoiTuongXuLy'
                 and typnamespace = 'public'::regnamespace) then
    create type public."LoaiDoiTuongXuLy" as enum (
      'TAI_KHOAN', 'HO_SO', 'PHAN_QUYEN', 'XAC_THUC', 'BAO_CAO',
      'ANH_HO_SO', 'NOI_DUNG', 'CAU_HINH', 'SO_THICH', 'NHOM_SO_THICH'
    );
  end if;
  if not exists (select 1 from pg_type where typname = 'HanhDongXuLy'
                 and typnamespace = 'public'::regnamespace) then
    create type public."HanhDongXuLy" as enum (
      'DOI_QUYEN', 'DUYET_XAC_THUC', 'TU_CHOI_XAC_THUC', 'XU_LY_BAO_CAO',
      'DOI_TRANG_THAI_TAI_KHOAN', 'DOI_TRANG_THAI_HO_SO', 'KIEM_DUYET_NOI_DUNG',
      'CAP_NHAT_CAU_HINH', 'CAP_NHAT_DANH_MUC'
    );
  end if;
  if not exists (select 1 from pg_type where typname = 'TrangThaiDuyet'
                 and typnamespace = 'public'::regnamespace) then
    create type public."TrangThaiDuyet" as enum ('CHO_DUYET', 'DA_DUYET', 'TU_CHOI', 'BI_AN');
  end if;
end;
$$;

-- 2. Trạng thái tài khoản (M16) -----------------------------------------------------------
alter table public.students alter column account_status set default 'CHO_XAC_THUC';

-- Tài khoản đang HOAT_DONG nhưng chưa xác nhận email được đưa về CHO_XAC_THUC.
update public.students s
set account_status = 'CHO_XAC_THUC', updated_at = now()
from auth.users u
where u.id = s.id
  and u.email_confirmed_at is null
  and s.account_status = 'HOAT_DONG';

-- 3. Cấu hình hệ thống (M11, C8, m5) -------------------------------------------------------
create table if not exists public.cau_hinh_he_thong (
  khoa text primary key check (khoa in (
    'mien_email_cho_phep', 'tuoi_toi_thieu', 'tu_khoa_cam', 'ten_mien_cam', 'trong_so_xep_hang'
  )),
  gia_tri jsonb not null,
  mo_ta text check (mo_ta is null or char_length(mo_ta) <= 500),
  nguoi_cap_nhat_id uuid references public.students(id) on delete restrict,
  updated_at timestamptz not null default now(),
  -- CASE bảo đảm thứ tự kiểm tra (không ép kiểu khi gia_tri sai loại).
  constraint cau_hinh_he_thong_gia_tri_check check (
    case
      when khoa = 'tuoi_toi_thieu' then
        case when jsonb_typeof(gia_tri) <> 'number' then false
             else (gia_tri #>> '{}')::numeric between 18 and 100
                  and (gia_tri #>> '{}')::numeric = trunc((gia_tri #>> '{}')::numeric)
        end
      when khoa = 'mien_email_cho_phep' then
        jsonb_typeof(gia_tri) = 'array'
        and jsonb_array_length(gia_tri) > 0
        and not jsonb_path_exists(gia_tri, '$[*] ? (@.type() != "string")')
      when khoa in ('tu_khoa_cam', 'ten_mien_cam') then
        jsonb_typeof(gia_tri) = 'array'
        and not jsonb_path_exists(gia_tri, '$[*] ? (@.type() != "string")')
      when khoa = 'trong_so_xep_hang' then
        jsonb_typeof(gia_tri) = 'object'
        and not jsonb_path_exists(gia_tri, '$.* ? (@.type() != "number" || @ < 0)')
      else false
    end
  )
);

insert into public.cau_hinh_he_thong (khoa, gia_tri, mo_ta) values
  ('mien_email_cho_phep', '["uit.edu.vn"]'::jsonb,
   'Miền email trường được phép đăng ký; chấp nhận cả miền con (vd. gm.uit.edu.vn).'),
  ('tuoi_toi_thieu', '18'::jsonb, 'Tuổi tối thiểu khi đăng ký và cập nhật ngày sinh.'),
  ('tu_khoa_cam', '[]'::jsonb, 'Từ khóa bị chặn trong tin nhắn, giới thiệu, mục tiêu kết nối.'),
  ('ten_mien_cam', '[]'::jsonb, 'Tên miền liên kết bị chặn trong nội dung người dùng.'),
  ('trong_so_xep_hang',
   '{"interests":0.3,"distance":0.2,"faculty":0.15,"age":0.15,"gender":0.1,"newUser":0.1}'::jsonb,
   'Trọng số xếp hạng đề xuất (SEQ-19).')
on conflict (khoa) do nothing;

-- Khóa cấu hình là cố định: chỉ được sửa giá trị, không được xóa (trigger đăng ký phụ thuộc).
create or replace function public.cau_hinh_he_thong_prevent_delete()
returns trigger
language plpgsql
as $$
begin
  raise exception 'System configuration keys cannot be deleted; update the value instead.'
    using errcode = 'restrict_violation';
end;
$$;

drop trigger if exists cau_hinh_he_thong_no_delete on public.cau_hinh_he_thong;
create trigger cau_hinh_he_thong_no_delete
  before delete on public.cau_hinh_he_thong
  for each row execute function public.cau_hinh_he_thong_prevent_delete();

-- 4. Lịch sử xử lý (Constraint-07) ---------------------------------------------------------
create table if not exists public.lich_su_xu_ly (
  id uuid primary key default gen_random_uuid(),
  -- NULL = hệ thống thực hiện (vd. job mở khóa TAM_KHOA hết hạn ở Đợt 2).
  nguoi_thuc_hien_id uuid references public.students(id) on delete restrict,
  loai_doi_tuong public."LoaiDoiTuongXuLy" not null,
  doi_tuong_id text not null
    check (nullif(btrim(doi_tuong_id), '') is not null and char_length(doi_tuong_id) <= 200),
  sinh_vien_lien_quan_id uuid references public.students(id) on delete restrict,
  hanh_dong public."HanhDongXuLy" not null,
  gia_tri_cu jsonb,
  gia_tri_moi jsonb,
  ly_do text check (ly_do is null or (btrim(ly_do) <> '' and char_length(ly_do) <= 2000)),
  thoi_diem timestamptz not null default now(),
  constraint lich_su_xu_ly_ly_do_bat_buoc_check check (
    hanh_dong not in ('DOI_QUYEN', 'TU_CHOI_XAC_THUC', 'DOI_TRANG_THAI_TAI_KHOAN')
    or ly_do is not null
  )
);

create index if not exists lich_su_xu_ly_sinh_vien_thoi_diem_idx
  on public.lich_su_xu_ly (sinh_vien_lien_quan_id, thoi_diem desc);
create index if not exists lich_su_xu_ly_nguoi_thuc_hien_thoi_diem_idx
  on public.lich_su_xu_ly (nguoi_thuc_hien_id, thoi_diem desc);
create index if not exists lich_su_xu_ly_doi_tuong_idx
  on public.lich_su_xu_ly (loai_doi_tuong, doi_tuong_id);
create index if not exists lich_su_xu_ly_hanh_dong_thoi_diem_idx
  on public.lich_su_xu_ly (hanh_dong, thoi_diem desc);

-- Chỉ thêm: chặn UPDATE/DELETE/TRUNCATE kể cả với owner (Prisma kết nối bằng owner).
create or replace function public.lich_su_xu_ly_append_only()
returns trigger
language plpgsql
as $$
begin
  raise exception 'lich_su_xu_ly is append-only; % is not allowed.', tg_op
    using errcode = 'restrict_violation';
end;
$$;

drop trigger if exists lich_su_xu_ly_no_update_delete on public.lich_su_xu_ly;
create trigger lich_su_xu_ly_no_update_delete
  before update or delete on public.lich_su_xu_ly
  for each row execute function public.lich_su_xu_ly_append_only();
drop trigger if exists lich_su_xu_ly_no_truncate on public.lich_su_xu_ly;
create trigger lich_su_xu_ly_no_truncate
  before truncate on public.lich_su_xu_ly
  for each statement execute function public.lich_su_xu_ly_append_only();

-- 5. Nhóm sở thích (M11) -----------------------------------------------------------------
create table if not exists public.nhom_so_thich (
  id uuid primary key default gen_random_uuid(),
  ten text not null unique
    check (nullif(btrim(ten), '') is not null and char_length(ten) <= 100),
  mo_ta text check (mo_ta is null or char_length(mo_ta) <= 500),
  dang_hoat_dong boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index if not exists nhom_so_thich_ten_ci_uq
  on public.nhom_so_thich (lower(btrim(ten)));

alter table public.interests
  add column if not exists nhom_so_thich_id uuid
    references public.nhom_so_thich(id) on delete restrict;
create index if not exists interests_nhom_so_thich_id_idx on public.interests (nhom_so_thich_id);

-- 6. Hồ sơ: lớp, SĐT (M15) ---------------------------------------------------------------
alter table public.profiles
  add column if not exists lop text
    check (lop is null or (nullif(btrim(lop), '') is not null and char_length(lop) <= 50)),
  add column if not exists so_dien_thoai text
    check (so_dien_thoai is null or so_dien_thoai ~ '^(0|\+84)[35789][0-9]{8}$');

-- 7. Ảnh hồ sơ (M5) ----------------------------------------------------------------------
create table if not exists public.anh_ho_so (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references public.profiles(student_id) on delete cascade,
  -- Đường dẫn trong storage phải nằm trong thư mục của chính sinh viên (M17).
  duong_dan text not null unique
    check (char_length(duong_dan) <= 512 and duong_dan ~ '^[0-9a-f-]{36}/[^/]+$'),
  thu_tu smallint not null check (thu_tu between 0 and 5),
  la_anh_dai_dien boolean not null default false,
  trang_thai_duyet public."TrangThaiDuyet" not null default 'CHO_DUYET',
  nguoi_duyet_id uuid references public.students(id) on delete restrict,
  ly_do_duyet text check (ly_do_duyet is null or char_length(ly_do_duyet) <= 2000),
  thoi_diem_duyet timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint anh_ho_so_thu_tu_uq unique (student_id, thu_tu),
  constraint anh_ho_so_duong_dan_chu_so_huu_check
    check (left(duong_dan, 37) = student_id::text || '/'),
  constraint anh_ho_so_duyet_check check (
    trang_thai_duyet = 'CHO_DUYET' or (nguoi_duyet_id is not null and thoi_diem_duyet is not null)
  ),
  constraint anh_ho_so_ly_do_check check (
    trang_thai_duyet not in ('TU_CHOI', 'BI_AN')
    or (ly_do_duyet is not null and btrim(ly_do_duyet) <> '')
  )
);
create unique index if not exists anh_ho_so_mot_anh_dai_dien_uq
  on public.anh_ho_so (student_id) where la_anh_dai_dien;
create index if not exists anh_ho_so_trang_thai_created_idx
  on public.anh_ho_so (trang_thai_duyet, created_at);

-- 8. Bảng mới chỉ backend truy cập ----------------------------------------------------------
alter table public.cau_hinh_he_thong enable row level security;
alter table public.lich_su_xu_ly enable row level security;
alter table public.nhom_so_thich enable row level security;
alter table public.anh_ho_so enable row level security;
revoke all on public.cau_hinh_he_thong, public.lich_su_xu_ly, public.nhom_so_thich,
  public.anh_ho_so from public, anon, authenticated;

-- 9. Báo cáo: ON DELETE RESTRICT (M18) -----------------------------------------------------
alter table public.reports drop constraint if exists reports_reporter_id_fkey;
alter table public.reports drop constraint if exists reports_reported_student_id_fkey;
alter table public.reports
  add constraint reports_reporter_id_fkey foreign key (reporter_id)
    references public.students(id) on delete restrict,
  add constraint reports_reported_student_id_fkey foreign key (reported_student_id)
    references public.students(id) on delete restrict;
alter table public.report_histories drop constraint if exists report_histories_report_id_fkey;
alter table public.report_histories
  add constraint report_histories_report_id_fkey foreign key (report_id)
    references public.reports(id) on delete restrict;

-- 10. Trigger đăng ký (SEQ-12, C8, m5) -----------------------------------------------------
create or replace function public.validate_auth_user_signup()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_full_name text;
  v_birth_date_text text;
  v_birth_date date;
  v_email_domain text;
  v_allowed_domains jsonb;
  v_min_age integer;
begin
  select gia_tri into v_allowed_domains
  from public.cau_hinh_he_thong where khoa = 'mien_email_cho_phep';
  select (gia_tri #>> '{}')::integer into v_min_age
  from public.cau_hinh_he_thong where khoa = 'tuoi_toi_thieu';
  if v_allowed_domains is null or v_min_age is null then
    raise exception 'System configuration for signup is missing.'
      using errcode = 'invalid_parameter_value';
  end if;

  -- 10.1 Miền email lấy từ cấu hình; chấp nhận miền con.
  v_email_domain := lower(substring(NEW.email from '@([^@]+)$'));
  if v_email_domain is null or not exists (
    select 1
    from jsonb_array_elements_text(v_allowed_domains) as allowed(domain)
    where v_email_domain = lower(btrim(allowed.domain))
       or right(v_email_domain, length(btrim(allowed.domain)) + 1) = '.' || lower(btrim(allowed.domain))
  ) then
    raise exception 'Only university email addresses from an allowed domain are accepted.'
      using errcode = 'check_violation';
  end if;

  -- 10.2 Họ tên.
  v_full_name := btrim(coalesce(
    NEW.raw_user_meta_data->>'fullname',
    NEW.raw_user_meta_data->>'full_name',
    ''
  ));
  if v_full_name = '' then
    raise exception 'Full name is required and cannot be empty.'
      using errcode = 'check_violation';
  end if;

  -- 10.3 Ngày sinh hợp lệ và đủ tuổi tối thiểu.
  v_birth_date_text := btrim(coalesce(
    NEW.raw_user_meta_data->>'birthdate',
    NEW.raw_user_meta_data->>'birthday',
    NEW.raw_user_meta_data->>'birth_date',
    ''
  ));
  if v_birth_date_text = '' then
    raise exception 'Birth date is required and cannot be empty.'
      using errcode = 'check_violation';
  end if;
  if v_birth_date_text !~ '^\d{4}-\d{2}-\d{2}$' then
    raise exception 'Birth date must be in YYYY-MM-DD format.'
      using errcode = 'check_violation';
  end if;
  begin
    v_birth_date := v_birth_date_text::date;
  exception when others then
    raise exception 'Birth date is not a valid calendar date.'
      using errcode = 'check_violation';
  end;
  if v_birth_date > (current_date - make_interval(years => v_min_age))::date then
    raise exception 'You must be at least % years old to register.', v_min_age
      using errcode = 'check_violation';
  end if;

  return NEW;
end;
$$;

create or replace function public.handle_new_auth_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_full_name text;
  v_birth_date_text text;
  v_birth_date date;
  v_gender text;
  v_faculty text;
  v_cohort text;
  v_class text;
  v_student_number text;
begin
  v_full_name := btrim(coalesce(
    NEW.raw_user_meta_data->>'fullname',
    NEW.raw_user_meta_data->>'full_name',
    ''
  ));
  if v_full_name = '' then
    raise exception 'Full name is required and cannot be empty.'
      using errcode = 'check_violation';
  end if;

  v_birth_date_text := btrim(coalesce(
    NEW.raw_user_meta_data->>'birthdate',
    NEW.raw_user_meta_data->>'birthday',
    NEW.raw_user_meta_data->>'birth_date',
    ''
  ));
  if v_birth_date_text = '' or v_birth_date_text !~ '^\d{4}-\d{2}-\d{2}$' then
    raise exception 'Birth date is required and must be in YYYY-MM-DD format.'
      using errcode = 'check_violation';
  end if;
  begin
    v_birth_date := v_birth_date_text::date;
  exception when others then
    raise exception 'Birth date is not a valid calendar date.'
      using errcode = 'check_violation';
  end;

  v_gender  := nullif(btrim(NEW.raw_user_meta_data->>'gender'), '');
  v_faculty := nullif(btrim(NEW.raw_user_meta_data->>'faculty'), '');
  v_cohort  := nullif(btrim(NEW.raw_user_meta_data->>'cohort'), '');
  v_class   := nullif(btrim(coalesce(
    NEW.raw_user_meta_data->>'lop',
    NEW.raw_user_meta_data->>'class_name'
  )), '');

  -- MSSV = 8 ký tự đầu phần trước @ (vd. 24521234@gm.uit.edu.vn).
  v_student_number := substring(split_part(NEW.email, '@', 1) from 1 for 8);

  -- M16 / State-TaiKhoan: chỉ HOAT_DONG khi email đã xác nhận (vd. admin.createUser
  -- với email_confirm = true); ngược lại chờ OTP.
  insert into public.students (id, account_status)
  values (
    NEW.id,
    case when NEW.email_confirmed_at is not null
      then 'HOAT_DONG'::public."AccountStatus"
      else 'CHO_XAC_THUC'::public."AccountStatus"
    end
  )
  on conflict (id) do nothing;

  insert into public.profiles (
    student_id, full_name, birth_date, gender, faculty, cohort, lop, visibility
  )
  values (
    NEW.id, v_full_name, v_birth_date, v_gender, v_faculty, v_cohort, v_class, 'BI_AN'
  )
  on conflict (student_id) do update set
    full_name  = excluded.full_name,
    birth_date = excluded.birth_date,
    gender     = coalesce(excluded.gender, profiles.gender),
    faculty    = coalesce(excluded.faculty, profiles.faculty),
    cohort     = coalesce(excluded.cohort, profiles.cohort),
    lop        = coalesce(excluded.lop, profiles.lop);

  if v_student_number is not null and btrim(v_student_number) <> '' then
    insert into public.verifications (student_id, student_number, university_name, status)
    values (NEW.id, v_student_number, 'UIT', 'CHUA_XAC_THUC')
    on conflict (student_id) do update set
      student_number = coalesce(excluded.student_number, verifications.student_number);
  end if;

  return NEW;
end;
$$;

-- 11. Kích hoạt khi xác nhận email (M16) ----------------------------------------------------
create or replace function public.activate_student_on_email_confirmed()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  update public.students
  set account_status = 'HOAT_DONG', updated_at = now()
  where id = NEW.id and account_status = 'CHO_XAC_THUC';
  return NEW;
end;
$$;

revoke all on function public.activate_student_on_email_confirmed() from public, anon, authenticated;

drop trigger if exists on_auth_user_email_confirmed on auth.users;
create trigger on_auth_user_email_confirmed
  after update of email_confirmed_at on auth.users
  for each row
  when (OLD.email_confirmed_at is null and NEW.email_confirmed_at is not null)
  execute function public.activate_student_on_email_confirmed();

commit;
