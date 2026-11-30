-- Đợt 1 / C9 (Constraint-06, SEQ-16, SEQ-17, SEQ-18):
-- Client không được ghi thẳng vào CSDL qua Supabase Data API. Mọi thao tác ghi hồ sơ,
-- sở thích, tiêu chí và trạng thái thông báo phải đi qua backend để áp dụng kiểm tra
-- nghiệp vụ (khóa định danh, 18+, lọc nội dung, quyền...).
--
-- Migration này chạy TRƯỚC 20261201010000 vì việc đổi kiểu cột visibility sang enum
-- không thực hiện được khi còn policy profiles_update_self tham chiếu cột đó.

begin;
set local lock_timeout = '5s';

-- 1. Xóa policy ghi của client.
drop policy if exists profiles_insert_self on public.profiles;
drop policy if exists profiles_update_self on public.profiles;
drop policy if exists profile_interests_insert_self on public.profile_interests;
drop policy if exists profile_interests_update_self on public.profile_interests;
drop policy if exists profile_interests_delete_self on public.profile_interests;
drop policy if exists search_preferences_insert_self on public.search_preferences;
drop policy if exists search_preferences_update_self on public.search_preferences;
drop policy if exists search_preferences_delete_self on public.search_preferences;
-- Mở rộng C9: client có thể sửa notification_id của biên nhận của mình để đọc thông báo
-- khác; đánh dấu đã đọc đã có API PUT /api/notifications/:id/read.
drop policy if exists notification_recipients_update_own on public.notification_recipients;

-- 2. Thu hồi mọi quyền rồi chỉ cấp lại SELECT.
revoke all on public.profiles, public.profile_interests, public.search_preferences,
  public.notifications, public.notification_recipients
  from public, anon, authenticated;

-- profiles: cấp SELECT theo từng cột. Các cột thêm sau (lop, so_dien_thoai,
-- cau_hinh_hien_thi...) mặc định KHÔNG lộ qua Data API (Constraint-06).
grant select (
  student_id, full_name, birth_date, gender, bio, faculty, cohort,
  connection_goal, visibility, created_at, updated_at
) on public.profiles to authenticated;

grant select on public.profile_interests, public.search_preferences,
  public.notifications, public.notification_recipients to authenticated;

commit;
