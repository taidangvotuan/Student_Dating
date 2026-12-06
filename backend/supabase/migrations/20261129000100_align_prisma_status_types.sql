-- Prisma uses native PostgreSQL enums for these fields. Preserve existing values
-- and any constraints that encode rules beyond the allowed enum values.
create type public."AccountStatus" as enum ('HOAT_DONG', 'TAM_KHOA', 'KHOA_VINH_VIEN');
create type public."VerificationStatus" as enum ('CHUA_XAC_THUC', 'CHO_DUYET', 'DA_XAC_THUC', 'TU_CHOI');
create type public."ProfileVisibility" as enum ('CON_HOAT_DONG', 'BI_AN', 'BI_KHOA', 'NGUNG_SU_DUNG');
create type public."InteractionKind" as enum ('THICH', 'BO_QUA');
create type public."MatchStatus" as enum ('DA_GHEP_DOI', 'DANG_HOAT_DONG', 'DA_HUY');
create type public."ConversationStatus" as enum ('HOAT_DONG', 'KHONG_HOAT_DONG');
create type public."MessageStatus" as enum ('DA_GUI', 'DA_XOA');

drop policy profiles_read on public.profiles;
drop policy profiles_insert_self on public.profiles;
drop policy profiles_update_self on public.profiles;
drop index public.matches_active_a_idx;
drop index public.matches_active_b_idx;

alter table public.students
  drop constraint students_account_status_check,
  alter column account_status drop default,
  alter column account_status type public."AccountStatus" using account_status::text::public."AccountStatus",
  alter column account_status set default 'HOAT_DONG';

alter table public.verifications
  drop constraint verifications_status_check,
  drop constraint verifications_check,
  drop constraint verifications_check1,
  drop constraint verifications_check2,
  alter column status drop default,
  alter column status type public."VerificationStatus" using status::text::public."VerificationStatus",
  alter column status set default 'CHUA_XAC_THUC',
  add constraint verifications_submission_check check (
    status = 'CHUA_XAC_THUC' or
    (student_number is not null and university_name is not null and card_storage_path is not null and submitted_at is not null)
  ),
  add constraint verifications_review_check check (
    status not in ('DA_XAC_THUC', 'TU_CHOI') or
    (reviewer_id is not null and reviewed_at is not null)
  ),
  add constraint verifications_rejection_check check (
    status <> 'TU_CHOI' or (rejection_reason is not null and btrim(rejection_reason) <> '')
  );

alter table public.profiles
  drop constraint profiles_visibility_check,
  alter column visibility drop default,
  alter column visibility type public."ProfileVisibility" using visibility::text::public."ProfileVisibility",
  alter column visibility set default 'BI_AN';

alter table public.interactions
  drop constraint interactions_kind_check,
  alter column kind type public."InteractionKind" using kind::text::public."InteractionKind";

alter table public.matches
  drop constraint matches_status_check,
  alter column status drop default,
  alter column status type public."MatchStatus" using status::text::public."MatchStatus",
  alter column status set default 'DA_GHEP_DOI';

alter table public.conversations
  drop constraint conversations_status_check,
  alter column status drop default,
  alter column status type public."ConversationStatus" using status::text::public."ConversationStatus",
  alter column status set default 'HOAT_DONG';

alter table public.messages
  drop constraint messages_status_check,
  drop constraint messages_check,
  alter column status drop default,
  alter column status type public."MessageStatus" using status::text::public."MessageStatus",
  alter column status set default 'DA_GUI',
  add constraint messages_body_status_check check (
    (status = 'DA_GUI' and body is not null and btrim(body) <> '' and char_length(body) <= 5000 and deleted_at is null)
    or (status = 'DA_XOA' and body is null and deleted_at is not null)
  );

create index matches_active_a_idx on public.matches (student_a_id, created_at desc)
  where status <> 'DA_HUY';
create index matches_active_b_idx on public.matches (student_b_id, created_at desc)
  where status <> 'DA_HUY';

create policy profiles_read on public.profiles for select to authenticated
  using (student_id = (select auth.uid()) or
    (visibility = 'CON_HOAT_DONG' and exists (
      select 1 from public.matches m
      where m.status <> 'DA_HUY'
        and ((m.student_a_id = student_id and m.student_b_id = (select auth.uid()))
          or (m.student_b_id = student_id and m.student_a_id = (select auth.uid())))
    )));
create policy profiles_insert_self on public.profiles for insert to authenticated
  with check (student_id = (select auth.uid()) and visibility = 'BI_AN');
create policy profiles_update_self on public.profiles for update to authenticated
  using (student_id = (select auth.uid()) and visibility in ('CON_HOAT_DONG', 'BI_AN'))
  with check (student_id = (select auth.uid()) and visibility in ('CON_HOAT_DONG', 'BI_AN'));
