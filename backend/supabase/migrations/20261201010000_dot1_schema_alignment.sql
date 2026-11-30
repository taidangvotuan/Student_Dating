-- Đợt 1 / M1: đưa schema SQL về khớp backend/prisma/schema.prisma để migration chạy được
-- trên DB mới và Prisma đọc/ghi đúng kiểu.
--   1. Bật PostGIS (discovery.queries.ts dùng ST_Distance/ST_MakePoint).
--   2. Chuyển profile_locations từ student_private sang public (Prisma model ProfileLocation).
--   3. Đổi các cột text + CHECK sang enum Postgres trùng tên enum Prisma. Các enum đã có sẵn
--      với tên snake_case (notification_type, notification_status, report_reason_category,
--      report_status) được ánh xạ bằng @@map trong Prisma, không đổi ở đây.
-- Migration idempotent: cột nào đã là enum (DB từng chạy prisma db push) thì bỏ qua.

begin;
set local lock_timeout = '5s';

-- 1. PostGIS --------------------------------------------------------------------------
create schema if not exists extensions;
create extension if not exists postgis with schema extensions;

-- 2. profile_locations ------------------------------------------------------------------
do $$
begin
  if to_regclass('student_private.profile_locations') is not null
     and to_regclass('public.profile_locations') is not null then
    raise exception 'Both student_private.profile_locations and public.profile_locations exist. Reconcile their data before retrying.';
  elsif to_regclass('student_private.profile_locations') is not null then
    alter table student_private.profile_locations set schema public;
  elsif to_regclass('public.profile_locations') is null then
    raise exception 'profile_locations is missing from both schemas. Apply the initial migration first.';
  end if;
end;
$$;

-- Vị trí chính xác chỉ backend đọc được (Constraint-06).
alter table public.profile_locations enable row level security;
revoke all on public.profile_locations from public, anon, authenticated;

-- 3. Enum --------------------------------------------------------------------------------
create or replace function pg_temp.sd_ensure_enum(p_name text, p_values text[])
returns void
language plpgsql
as $$
declare
  v_value text;
begin
  if not exists (
    select 1
    from pg_type t
    join pg_namespace n on n.oid = t.typnamespace
    where n.nspname = 'public' and t.typname = p_name
  ) then
    execute format(
      'create type public.%I as enum (%s)',
      p_name,
      (select string_agg(quote_literal(value), ', ' order by position)
       from unnest(p_values) with ordinality as item(value, position))
    );
  else
    foreach v_value in array p_values loop
      execute format('alter type public.%I add value if not exists %L', p_name, v_value);
    end loop;
  end if;
end;
$$;

-- Đổi một cột text sang enum. Xóa mọi CHECK tham chiếu cột (CHECK lưu dạng
-- 'X'::text nên không tự chuyển được), đổi kiểu, đặt lại default. Trả về true nếu đã đổi.
create or replace function pg_temp.sd_text_column_to_enum(
  p_table text,
  p_column text,
  p_type text,
  p_default text
)
returns boolean
language plpgsql
as $$
declare
  v_udt text;
  v_constraints text[];
  v_constraint text;
begin
  select c.udt_name into v_udt
  from information_schema.columns c
  where c.table_schema = 'public' and c.table_name = p_table and c.column_name = p_column;

  if v_udt is null then
    raise exception 'Column public.%.% does not exist.', p_table, p_column;
  end if;
  if v_udt = p_type then
    return false;
  end if;
  if v_udt <> 'text' then
    raise exception 'Column public.%.% has unexpected type %.', p_table, p_column, v_udt;
  end if;

  select coalesce(array_agg(distinct con.conname), '{}') into v_constraints
  from pg_constraint con
  join pg_attribute att
    on att.attrelid = con.conrelid and att.attnum = any (con.conkey)
  where con.conrelid = format('public.%I', p_table)::regclass
    and con.contype = 'c'
    and att.attname = p_column;

  foreach v_constraint in array v_constraints loop
    execute format('alter table public.%I drop constraint %I', p_table, v_constraint);
  end loop;

  execute format('alter table public.%I alter column %I drop default', p_table, p_column);
  execute format(
    'alter table public.%I alter column %I type public.%I using %I::public.%I',
    p_table, p_column, p_type, p_column, p_type
  );
  if p_default is not null then
    execute format(
      'alter table public.%I alter column %I set default %L::public.%I',
      p_table, p_column, p_default, p_type
    );
  end if;
  return true;
end;
$$;

create or replace function pg_temp.sd_add_check(p_table text, p_name text, p_expression text)
returns void
language plpgsql
as $$
begin
  if not exists (
    select 1 from pg_constraint
    where conrelid = format('public.%I', p_table)::regclass and conname = p_name
  ) then
    execute format('alter table public.%I add constraint %I check (%s)', p_table, p_name, p_expression);
  end if;
end;
$$;

-- State-TaiKhoan: CHO_XAC_THUC và NGUNG_SU_DUNG được thêm ngay từ đầu (M16, M18).
select pg_temp.sd_ensure_enum('AccountStatus',
  array['CHO_XAC_THUC', 'HOAT_DONG', 'TAM_KHOA', 'KHOA_VINH_VIEN', 'NGUNG_SU_DUNG']);
select pg_temp.sd_ensure_enum('VerificationStatus',
  array['CHUA_XAC_THUC', 'CHO_DUYET', 'DA_XAC_THUC', 'TU_CHOI']);
select pg_temp.sd_ensure_enum('ProfileVisibility',
  array['CON_HOAT_DONG', 'BI_AN', 'BI_KHOA', 'NGUNG_SU_DUNG']);
select pg_temp.sd_ensure_enum('InteractionKind', array['THICH', 'BO_QUA']);
select pg_temp.sd_ensure_enum('MatchStatus', array['DA_GHEP_DOI', 'DANG_HOAT_DONG', 'DA_HUY']);
select pg_temp.sd_ensure_enum('ConversationStatus', array['HOAT_DONG', 'KHONG_HOAT_DONG']);
select pg_temp.sd_ensure_enum('MessageStatus', array['DA_GUI', 'DA_XOA']);

-- Policy và partial index tham chiếu cột cần đổi kiểu phải gỡ trước, tạo lại sau.
drop policy if exists profiles_read on public.profiles;
drop index if exists public.matches_active_a_idx;
drop index if exists public.matches_active_b_idx;

select pg_temp.sd_text_column_to_enum('students', 'account_status', 'AccountStatus', 'HOAT_DONG');
select pg_temp.sd_text_column_to_enum('verifications', 'status', 'VerificationStatus', 'CHUA_XAC_THUC');
select pg_temp.sd_text_column_to_enum('profiles', 'visibility', 'ProfileVisibility', 'BI_AN');
select pg_temp.sd_text_column_to_enum('interactions', 'kind', 'InteractionKind', null);
select pg_temp.sd_text_column_to_enum('matches', 'status', 'MatchStatus', 'DA_GHEP_DOI');
select pg_temp.sd_text_column_to_enum('conversations', 'status', 'ConversationStatus', 'HOAT_DONG');
select pg_temp.sd_text_column_to_enum('messages', 'status', 'MessageStatus', 'DA_GUI');

-- Tạo lại CHECK nhiều cột (cùng nội dung migration 20261031000000, có tên cố định).
select pg_temp.sd_add_check('verifications', 'verifications_submission_fields_check',
  $chk$status = 'CHUA_XAC_THUC' or (student_number is not null and university_name is not null
    and card_storage_path is not null and submitted_at is not null)$chk$);
select pg_temp.sd_add_check('verifications', 'verifications_review_fields_check',
  $chk$status not in ('DA_XAC_THUC', 'TU_CHOI') or (reviewer_id is not null and reviewed_at is not null)$chk$);
select pg_temp.sd_add_check('verifications', 'verifications_rejection_reason_check',
  $chk$status <> 'TU_CHOI' or (rejection_reason is not null and btrim(rejection_reason) <> '')$chk$);
select pg_temp.sd_add_check('messages', 'messages_body_status_check',
  $chk$(status = 'DA_GUI' and body is not null and btrim(body) <> '' and char_length(body) <= 5000
      and deleted_at is null)
    or (status = 'DA_XOA' and body is null and deleted_at is not null)$chk$);

create index if not exists matches_active_a_idx on public.matches (student_a_id, created_at desc)
  where status <> 'DA_HUY';
create index if not exists matches_active_b_idx on public.matches (student_b_id, created_at desc)
  where status <> 'DA_HUY';

create policy profiles_read on public.profiles for select to authenticated
  using (profiles.student_id = (select auth.uid()) or
    (profiles.visibility = 'CON_HOAT_DONG' and exists (
      select 1 from public.matches m
      where m.status <> 'DA_HUY'
        and ((m.student_a_id = profiles.student_id and m.student_b_id = (select auth.uid()))
          or (m.student_b_id = profiles.student_id and m.student_a_id = (select auth.uid())))
    )));

commit;
