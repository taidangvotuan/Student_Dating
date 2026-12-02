-- C3 / C4 / C5 / SEQ-26 / SEQ-28 / Constraint-07: notify accounts affected by demo moderation.
alter type public.notification_type add value if not exists 'TAI_KHOAN_BI_KHOA';
alter type public.notification_type add value if not exists 'QUYEN_DA_THAY_DOI';
alter type public.notification_type add value if not exists 'HO_SO_BI_KIEM_DUYET';
