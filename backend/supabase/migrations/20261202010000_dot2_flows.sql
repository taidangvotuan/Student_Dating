-- Đợt 2: dữ liệu cho các luồng SEQ còn thiếu.
--   C3, M6, M7, M8 / SEQ-26: biện pháp xử lý, phân công, ảnh chụp nội dung bị báo cáo.
--   M3 / SEQ-22: ẩn hội thoại phía người dùng.
--   M5 / SEQ-27: hàng đợi kiểm duyệt phần giới thiệu.
--   M13 / SEQ-18: tiêu chí khóa học, lớp, sở thích.
--   M15 / Constraint-06: cấu hình hiển thị từng trường; client không đọc thẳng hồ sơ.
--   M17 / SEQ-13, SEQ-25: bằng chứng và ảnh thẻ là đường dẫn trong kho riêng tư.
--   M11 / SEQ-29: tên sở thích duy nhất không phân biệt hoa thường.

begin;
set local lock_timeout = '5s';

-- 1. Tạm khóa có thời hạn (State-TaiKhoan) ------------------------------------------------
alter table public.students add column if not exists khoa_den timestamptz;

-- Tài khoản TAM_KHOA cũ (nếu có) chưa có hạn: đặt hạn 7 ngày để thỏa ràng buộc mới.
update public.students
set khoa_den = now() + interval '7 days', updated_at = now()
where account_status = 'TAM_KHOA' and khoa_den is null;
update public.students
set khoa_den = null
where account_status <> 'TAM_KHOA' and khoa_den is not null;

alter table public.students drop constraint if exists students_khoa_den_check;
alter table public.students add constraint students_khoa_den_check
  check ((account_status = 'TAM_KHOA') = (khoa_den is not null));
create index if not exists students_tam_khoa_khoa_den_idx
  on public.students (khoa_den) where account_status = 'TAM_KHOA';

-- 2. Biện pháp xử lý (C3, M6) ----------------------------------------------------------
create table if not exists public.bien_phap_xu_ly (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references public.students(id) on delete restrict,
  report_id uuid references public.reports(id) on delete restrict,
  bien_phap public."BienPhapXuLy" not null,
  khoa_den timestamptz,
  -- Nội dung bị ẩn khi bien_phap = AN_NOI_DUNG, vd. {"type":"MESSAGE","id":"..."}.
  noi_dung_bi_an jsonb check (noi_dung_bi_an is null or jsonb_typeof(noi_dung_bi_an) = 'object'),
  ly_do text not null check (btrim(ly_do) <> '' and char_length(ly_do) <= 2000),
  nguoi_thuc_hien_id uuid not null references public.students(id) on delete restrict,
  created_at timestamptz not null default now(),
  constraint bien_phap_xu_ly_khoa_den_check check ((bien_phap = 'TAM_KHOA') = (khoa_den is not null)),
  constraint bien_phap_xu_ly_an_noi_dung_check
    check ((bien_phap = 'AN_NOI_DUNG') = (noi_dung_bi_an is not null))
);
create index if not exists bien_phap_xu_ly_student_created_idx
  on public.bien_phap_xu_ly (student_id, created_at desc);
create index if not exists bien_phap_xu_ly_bien_phap_created_idx
  on public.bien_phap_xu_ly (bien_phap, created_at desc);
create index if not exists bien_phap_xu_ly_report_idx on public.bien_phap_xu_ly (report_id);

-- 3. Báo cáo: phân công, ảnh chụp nội dung, bằng chứng trong kho riêng (M6, M7, M17) ------
alter table public.reports
  add column if not exists assignee_id uuid references public.students(id) on delete restrict,
  add column if not exists noi_dung_chup jsonb
    check (noi_dung_chup is null or jsonb_typeof(noi_dung_chup) = 'object');
create index if not exists reports_assignee_status_idx on public.reports (assignee_id, status);

alter table public.report_evidences add column if not exists duong_dan text;
alter table public.report_evidences alter column url drop not null;
alter table public.report_evidences drop constraint if exists report_evidences_url_check;
alter table public.report_evidences drop constraint if exists report_evidences_url_https_check;
alter table public.report_evidences add constraint report_evidences_url_https_check
  check (url is null or url ~ '^https://[^[:space:]]+$');
alter table public.report_evidences drop constraint if exists report_evidences_duong_dan_check;
alter table public.report_evidences add constraint report_evidences_duong_dan_check
  check (duong_dan is null or duong_dan ~ '^[0-9a-f-]{36}/bang-chung/[^/]+$');
alter table public.report_evidences drop constraint if exists report_evidences_source_check;
alter table public.report_evidences add constraint report_evidences_source_check
  check (num_nonnulls(url, duong_dan) = 1);

-- 4. Ẩn hội thoại phía người dùng (M3) --------------------------------------------------
alter table public.conversation_reads
  add column if not exists hidden_at timestamptz,
  add column if not exists history_cleared_at timestamptz;

-- 5. Kiểm duyệt phần giới thiệu (M5 / SEQ-27) -------------------------------------------
create table if not exists public.kiem_duyet_gioi_thieu (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references public.profiles(student_id) on delete cascade,
  noi_dung text not null check (btrim(noi_dung) <> '' and char_length(noi_dung) <= 2000),
  trang_thai public."TrangThaiDuyet" not null default 'CHO_DUYET',
  nguoi_duyet_id uuid references public.students(id) on delete restrict,
  ly_do_duyet text check (ly_do_duyet is null or char_length(ly_do_duyet) <= 2000),
  thoi_diem_duyet timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint kiem_duyet_gioi_thieu_duyet_check check (
    trang_thai = 'CHO_DUYET' or (nguoi_duyet_id is not null and thoi_diem_duyet is not null)
  ),
  constraint kiem_duyet_gioi_thieu_ly_do_check check (
    trang_thai not in ('TU_CHOI', 'BI_AN')
    or (ly_do_duyet is not null and btrim(ly_do_duyet) <> '')
  )
);
create unique index if not exists kiem_duyet_gioi_thieu_mot_cho_duyet_uq
  on public.kiem_duyet_gioi_thieu (student_id) where trang_thai = 'CHO_DUYET';
create index if not exists kiem_duyet_gioi_thieu_trang_thai_created_idx
  on public.kiem_duyet_gioi_thieu (trang_thai, created_at);

-- 6. Quyền riêng tư từng trường (M15 / Constraint-06) -----------------------------------
alter table public.profiles
  add column if not exists cau_hinh_hien_thi jsonb not null default
    '{"tuoi":true,"gioiTinh":true,"khoa":true,"khoaHoc":true,"lop":false,"gioiThieu":true,"mucTieuKetNoi":true,"soThich":true,"khoangCach":true}'::jsonb;
alter table public.profiles drop constraint if exists profiles_cau_hinh_hien_thi_check;
alter table public.profiles add constraint profiles_cau_hinh_hien_thi_check check (
  jsonb_typeof(cau_hinh_hien_thi) = 'object'
  and not jsonb_path_exists(cau_hinh_hien_thi, '$.* ? (@.type() != "boolean")')
);

-- Hồ sơ chỉ đọc qua backend để áp dụng cấu hình hiển thị (RLS không lọc được theo cột).
revoke select on public.profiles, public.profile_interests from authenticated;

-- 7. Tiêu chí mở rộng (M13 / SEQ-18) ----------------------------------------------------
alter table public.search_preferences
  add column if not exists preferred_cohort text
    check (preferred_cohort is null or (btrim(preferred_cohort) <> '' and char_length(preferred_cohort) <= 50)),
  add column if not exists preferred_lop text
    check (preferred_lop is null or (btrim(preferred_lop) <> '' and char_length(preferred_lop) <= 50));

create table if not exists public.tieu_chi_so_thich (
  student_id uuid not null references public.profiles(student_id) on delete cascade,
  interest_id uuid not null references public.interests(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (student_id, interest_id)
);
create index if not exists tieu_chi_so_thich_interest_id_idx on public.tieu_chi_so_thich (interest_id);

-- 8. Danh mục: tên sở thích không trùng (M11) -------------------------------------------
create unique index if not exists interests_name_ci_uq on public.interests (lower(btrim(name)));

-- 9. Lịch sử xử lý: lý do bắt buộc cho các hành động mới (Constraint-07) ------------------
alter table public.lich_su_xu_ly drop constraint if exists lich_su_xu_ly_ly_do_bat_buoc_check;
alter table public.lich_su_xu_ly add constraint lich_su_xu_ly_ly_do_bat_buoc_check check (
  hanh_dong not in (
    'DOI_QUYEN', 'TU_CHOI_XAC_THUC', 'DOI_TRANG_THAI_TAI_KHOAN',
    'AP_DUNG_BIEN_PHAP', 'MO_KHOA_TAI_KHOAN'
  )
  or ly_do is not null
);

-- 10. Bảng mới chỉ backend truy cập ------------------------------------------------------
alter table public.bien_phap_xu_ly enable row level security;
alter table public.kiem_duyet_gioi_thieu enable row level security;
alter table public.tieu_chi_so_thich enable row level security;
revoke all on public.bien_phap_xu_ly, public.kiem_duyet_gioi_thieu, public.tieu_chi_so_thich
  from public, anon, authenticated;

-- 11. Kho file (M17) ---------------------------------------------------------------------
-- private-documents: ảnh thẻ SV và bằng chứng báo cáo, chỉ xem qua signed URL ngắn hạn.
-- media-content: ảnh hồ sơ (đã có trên môi trường thật; tạo nếu thiếu).
do $$
begin
  if to_regclass('storage.buckets') is not null then
    insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
    values ('private-documents', 'private-documents', false, 5242880,
            array['image/jpeg', 'image/png', 'image/webp'])
    on conflict (id) do update set public = false;

    -- Không đổi cấu hình media-content nếu bucket đã tồn tại trên môi trường thật.
    insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
    values ('media-content', 'media-content', false, 5242880,
            array['image/jpeg', 'image/png', 'image/webp'])
    on conflict (id) do nothing;
  end if;
end;
$$;

commit;
