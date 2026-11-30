-- Đợt 2: thêm giá trị enum trong migration riêng. PostgreSQL không cho dùng giá trị enum
-- vừa ADD VALUE trong cùng transaction, nên các CHECK/bảng dùng chúng nằm ở 20261202010000.

-- C3, M6 / SEQ-26: biện pháp xử lý vi phạm.
do $$
begin
  if not exists (select 1 from pg_type where typname = 'BienPhapXuLy'
                 and typnamespace = 'public'::regnamespace) then
    create type public."BienPhapXuLy" as enum ('CANH_CAO', 'AN_NOI_DUNG', 'TAM_KHOA', 'KHOA_VINH_VIEN');
  end if;
end;
$$;

-- Constraint-07: hành động mới trong lich_su_xu_ly.
alter type public."HanhDongXuLy" add value if not exists 'AP_DUNG_BIEN_PHAP';
alter type public."HanhDongXuLy" add value if not exists 'MO_KHOA_TAI_KHOAN';
alter type public."HanhDongXuLy" add value if not exists 'NHAN_XU_LY_BAO_CAO';

-- M8 / SEQ-26, SEQ-27, SEQ-28: thông báo cho người bị xử lý và cập nhật tài khoản/nội dung.
alter type public.notification_type add value if not exists 'XU_LY_VI_PHAM';
alter type public.notification_type add value if not exists 'KIEM_DUYET_NOI_DUNG';
alter type public.notification_type add value if not exists 'TAI_KHOAN_CAP_NHAT';
