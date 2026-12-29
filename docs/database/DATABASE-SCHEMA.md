# Student Dating · Lược đồ PostgreSQL

**40 bảng ứng dụng** gồm **17 bảng `public`** và **23 bảng `student_private`**. Mốc chốt là `20261218000100_open_edu_signup_privacy.sql`. Không tính bảng do Supabase quản lý như `auth.users` và `storage.buckets`.

[Danh mục](#danh-muc) · [Từ điển](#31-table-and-column-descriptions) · [RLS](#rls) · [Trigger](#triggers) · [ERD đầy đủ](../uml/04-erd/erd-full-40-tables.puml) · [ERD Slide 9](../uml/04-erd/erd-slide9-8-tables.mmd)

## 1. Căn cứ và phạm vi

Đã thực thi tuần tự 23 tệp SQL trên PostgreSQL nhúng (PGlite), mô phỏng các phụ thuộc Auth, Storage và vai trò Supabase. Các số liệu và ràng buộc dưới đây lấy từ catalog sau khi chạy. Trạng thái môi trường triển khai chưa xác minh. [Prisma](../../backend/prisma/schema.prisma#L89) ánh xạ 17 model `public`. Các bảng riêng tư được truy cập bằng SQL phía máy chủ, ví dụ [hàng đợi duyệt](../../backend/src/modules/admin/admin.moderation.ts#L26).

### Đăng ký và công khai hồ sơ

- Theo [migration cuối, dòng 1–47](../../backend/supabase/migrations/20261218000100_open_edu_signup_privacy.sql#L1), trước khi chèn vào `auth.users`, `on_auth_user_before_insert` gọi `public.validate_auth_user_signup()`. Email sau chuẩn hóa phải có ít nhất một nhãn trước `.edu.vn`. Họ tên dài 2–80 ký tự, ngày sinh tự khai phải hợp lệ dạng `YYYY-MM-DD`, đủ 18 tuổi tính theo ngày tại `Asia/Ho_Chi_Minh`. Vi phạm trả `check_violation`. Đã bỏ `check_configured_domain`. Không dùng MSSV, roster, thư mời hoặc phê duyệt của quản trị viên.
- [Supabase Auth xác nhận OTP email 6 chữ số](../pilot-uit.md#control-admissions). Đây là bước xác nhận email riêng sau đăng ký. [PilotAuth.tsx](../../frontend/src/pilot/PilotAuth.tsx#L63) gọi `verifyOtp` với `type: "signup"`. Ô nhập ở dòng 176–183 cho phép 6–10 ký tự. SQL không kiểm tra độ dài OTP.
- [Sau khi tạo tài khoản](../../backend/supabase/migrations/20261218000100_open_edu_signup_privacy.sql#L76), trigger tạo `students`, `profiles`, `profile_settings` và `account_controls`. Vai trò mặc định là `USER`. Sự kiện `VERIFIED` được ghi nếu đã xác nhận ngay, hoặc khi `email_confirmed_at` chuyển từ NULL sang có giá trị.
- `is_pilot_member` kiểm tra email đã xác nhận đúng miền, chưa tự ngừng hoạt động và đủ tuổi (nhánh nhân sự thay điều kiện tuổi khi kiểm tra thành viên). `is_profile_published` còn yêu cầu `HOAT_DONG`, `CON_HOAT_DONG`, bản `APPROVED`, không bị ẩn, loại `ADMIN` và `MODERATOR`. [Phép chiếu công khai](../../backend/supabase/migrations/20261210000300_reported_image_moderation.sql#L4) dùng tên hiển thị, quyền riêng tư và ảnh chưa bị ẩn. Cột `profiles.bio` không tự quyết định nội dung công khai.

## 2. Diễn biến số bảng

Dấu — biểu thị không đổi danh mục bảng. Bước chuyển schema giữ nguyên tổng. Migration ngày 09/12 cũng bỏ kiểu `VerificationStatus` và cột `search_preferences.max_distance_km`. Bảng AI được thêm ngày 12/12.

| Migration | Thay đổi bảng | public | student_private | Tổng |
| --- | --- | --- | --- | --- |
| [20261031000000_initial_student_dating.sql](../../backend/supabase/migrations/20261031000000_initial_student_dating.sql) | Thêm `public.blocks`, `public.conversation_reads`, `public.conversations`, `public.interactions`, `public.interests`, `public.matches`, `public.messages`, `public.profile_interests`, `public.profiles`, `public.search_preferences`, `public.students`, `student_private.profile_locations`, `student_private.verifications` | 11 | 2 | 13 |
| [20261102000000_auth_profile_triggers.sql](../../backend/supabase/migrations/20261102000000_auth_profile_triggers.sql) | — | 11 | 2 | 13 |
| [20261105000000_move_verifications_to_public.sql](../../backend/supabase/migrations/20261105000000_move_verifications_to_public.sql) | Chuyển `student_private.verifications` sang `public` | 12 | 1 | 13 |
| [20261105010000_user_roles_migration.sql](../../backend/supabase/migrations/20261105010000_user_roles_migration.sql) | Thêm `public.user_roles` | 13 | 1 | 14 |
| [20261105010100_custom_access_token_role_hook.sql](../../backend/supabase/migrations/20261105010100_custom_access_token_role_hook.sql) | — | 13 | 1 | 14 |
| [20261105020000_chat_message_participant_rls.sql](../../backend/supabase/migrations/20261105020000_chat_message_participant_rls.sql) | — | 13 | 1 | 14 |
| [20261107000000_mutual_notifications.sql](../../backend/supabase/migrations/20261107000000_mutual_notifications.sql) | Thêm `public.notification_recipients`, `public.notifications` | 15 | 1 | 16 |
| [20261115000000_verification_submission_notification.sql](../../backend/supabase/migrations/20261115000000_verification_submission_notification.sql) | — | 15 | 1 | 16 |
| [20261115010000_reports.sql](../../backend/supabase/migrations/20261115010000_reports.sql) | Thêm `public.report_evidences`, `public.report_histories`, `public.reports` | 18 | 1 | 19 |
| [20261129000100_align_prisma_status_types.sql](../../backend/supabase/migrations/20261129000100_align_prisma_status_types.sql) | — | 18 | 1 | 19 |
| [20261129000200_pilot_admission.sql](../../backend/supabase/migrations/20261129000200_pilot_admission.sql) | Thêm `student_private.pilot_invitations`, `student_private.pilot_settings` | 18 | 3 | 21 |
| [20261129000300_pilot_operations.sql](../../backend/supabase/migrations/20261129000300_pilot_operations.sql) | Thêm `student_private.match_work`, `student_private.pilot_account_audit` | 18 | 5 | 23 |
| [20261203000100_core_identity_profiles.sql](../../backend/supabase/migrations/20261203000100_core_identity_profiles.sql) | Thêm `student_private.account_controls`, `student_private.identity_requests`, `student_private.media_assets`, `student_private.profile_revisions`, `student_private.profile_settings`, `student_private.student_identities`, `student_private.student_roster` | 18 | 12 | 30 |
| [20261203000200_admin_operations.sql](../../backend/supabase/migrations/20261203000200_admin_operations.sql) | Thêm `student_private.account_sanctions`, `student_private.activity_events`, `student_private.application_settings`, `student_private.audit_events`, `student_private.interest_classifications`, `student_private.interest_groups`, `student_private.report_assignments`, `student_private.report_snapshots`, `student_private.semesters` | 18 | 21 | 39 |
| [20261203000300_discovery_conversation_preferences.sql](../../backend/supabase/migrations/20261203000300_discovery_conversation_preferences.sql) | Thêm `student_private.conversation_preferences`, `student_private.discovery_preferences` | 18 | 23 | 41 |
| [20261209000000_remove_gps_and_legacy_card_verification.sql](../../backend/supabase/migrations/20261209000000_remove_gps_and_legacy_card_verification.sql) | Bỏ `public.verifications`, `student_private.profile_locations` | 17 | 22 | 39 |
| [20261210000200_chat_read_message_position.sql](../../backend/supabase/migrations/20261210000200_chat_read_message_position.sql) | — | 17 | 22 | 39 |
| [20261210000300_reported_image_moderation.sql](../../backend/supabase/migrations/20261210000300_reported_image_moderation.sql) | — | 17 | 22 | 39 |
| [20261210000400_chat_message_length.sql](../../backend/supabase/migrations/20261210000400_chat_message_length.sql) | — | 17 | 22 | 39 |
| [20261212000100_ai_moderation.sql](../../backend/supabase/migrations/20261212000100_ai_moderation.sql) | Thêm `student_private.ai_moderation_results` | 17 | 23 | 40 |
| [20261216000100_incoming_like_notifications.sql](../../backend/supabase/migrations/20261216000100_incoming_like_notifications.sql) | — | 17 | 23 | 40 |
| [20261216000200_staff_profiles_unpublished.sql](../../backend/supabase/migrations/20261216000200_staff_profiles_unpublished.sql) | — | 17 | 23 | 40 |
| [20261218000100_open_edu_signup_privacy.sql](../../backend/supabase/migrations/20261218000100_open_edu_signup_privacy.sql) | — | 17 | 23 | 40 |

<a id="danh-muc"></a>

## 3. Danh mục vật lý

| Bảng | Model Prisma | Chức năng |
| --- | --- | --- |
| [public.blocks](#tbl-blocks) | `Block` | Một lệnh chặn theo hướng |
| [public.conversation_reads](#tbl-conversation_reads) | `ConversationRead` | Vị trí đọc gần nhất của mỗi người trong phòng |
| [public.conversations](#tbl-conversations) | `Conversation` | Phòng trò chuyện duy nhất của một cặp đã ghép |
| [public.interactions](#tbl-interactions) | `Interaction` | Lựa chọn mới nhất theo từng hướng |
| [public.interests](#tbl-interests) | `Interest` | Danh mục sở thích |
| [public.matches](#tbl-matches) | `Match` | Một dòng cho cặp đã chuẩn hóa |
| [public.messages](#tbl-messages) | `Message` | Tin nhắn và trạng thái thu hồi |
| [public.notification_recipients](#tbl-notification_recipients) | `NotificationRecipient` | Trạng thái đọc riêng cho từng người nhận sự kiện |
| [public.notifications](#tbl-notifications) | `Notification` | Sự kiện thông báo dùng chung |
| [public.profile_interests](#tbl-profile_interests) | `ProfileInterest` | Sở thích đã chọn và quyền hiển thị từng mục |
| [public.profiles](#tbl-profiles) | `Profile` | Thông tin hồ sơ gốc |
| [public.report_evidences](#tbl-report_evidences) | `ReportEvidence` | URL bằng chứng đính kèm, có tối đa năm vị trí trong mỗi đơn |
| [public.report_histories](#tbl-report_histories) | `ReportHistory` | Lịch sử chuyển trạng thái và quyết định của người xử lý |
| [public.reports](#tbl-reports) | `Report` | Đơn báo cáo |
| [public.search_preferences](#tbl-search_preferences) | `SearchPreference` | Khoảng tuổi và tiêu chí tìm kiếm |
| [public.students](#tbl-students) | `Student` | Tài khoản ứng dụng gắn với người dùng Supabase Auth |
| [public.user_roles](#tbl-user_roles) | `UserRoleAssignment` | Một vai trò hiện tại cho mỗi tài khoản đã được gán |
| [student_private.account_controls](#tbl-account_controls) | — | Thời điểm người dùng tự ngừng sử dụng tài khoản |
| [student_private.account_sanctions](#tbl-account_sanctions) | — | Biện pháp xử lý tài khoản, thời hạn và thời điểm thu hồi |
| [student_private.activity_events](#tbl-activity_events) | — | Sự kiện phân tích kèm các chiều dữ liệu tại thời điểm ghi |
| [student_private.ai_moderation_results](#tbl-ai_moderation_results) | — | Kết quả từng lần phân tích AI |
| [student_private.application_settings](#tbl-application_settings) | — | Cấu hình có số phiên bản |
| [student_private.audit_events](#tbl-audit_events) | — | Nhật ký thao tác quản trị, được trigger bảo vệ khỏi sửa và xóa |
| [student_private.conversation_preferences](#tbl-conversation_preferences) | — | Dấu ẩn phòng riêng của mỗi người |
| [student_private.discovery_preferences](#tbl-discovery_preferences) | — | Bổ sung khóa học và danh sách sở thích |
| [student_private.identity_requests](#tbl-identity_requests) | — | Dữ liệu cũ, chờ xóa |
| [student_private.interest_classifications](#tbl-interest_classifications) | — | Một sở thích được gán tối đa một nhóm |
| [student_private.interest_groups](#tbl-interest_groups) | — | Nhóm dùng để phân loại sở thích |
| [student_private.match_work](#tbl-match_work) | — | Hàng đợi bền vững để worker kiểm tra cặp và thử lại khi lỗi |
| [student_private.media_assets](#tbl-media_assets) | — | Đối tượng ảnh trong vùng lưu trữ riêng, có chủ sở hữu, mốc hoàn tất và cờ ẩn |
| [student_private.pilot_account_audit](#tbl-pilot_account_audit) | — | Nhật ký thao tác tài khoản pilot |
| [student_private.pilot_invitations](#tbl-pilot_invitations) | — | Dữ liệu cũ, chờ xóa |
| [student_private.pilot_settings](#tbl-pilot_settings) | — | Cờ mở đăng ký của pilot trước đây |
| [student_private.profile_revisions](#tbl-profile_revisions) | — | Phiên bản tiểu sử, ảnh và kết quả duyệt |
| [student_private.profile_settings](#tbl-profile_settings) | — | Tùy chọn riêng tư và con trỏ tới phiên bản đã duyệt của đúng chủ hồ sơ |
| [student_private.report_assignments](#tbl-report_assignments) | — | Người đang phụ trách một báo cáo |
| [student_private.report_snapshots](#tbl-report_snapshots) | — | Ảnh chụp dữ liệu tại thời điểm lập đơn |
| [student_private.semesters](#tbl-semesters) | — | Khoảng ngày dùng khi lọc thống kê theo học kỳ |
| [student_private.student_identities](#tbl-student_identities) | — | Dữ liệu cũ, chờ xóa |
| [student_private.student_roster](#tbl-student_roster) | — | Dữ liệu cũ, chờ xóa |

### 3.1. Table and column descriptions

242 cột theo thứ tự vật lý. `—` nghĩa là không khai báo DEFAULT. `timestamptz` là `timestamp with time zone`. Tên enum không ghi schema thuộc `public`. PK ngầm định NOT NULL và UNIQUE. FK không ghi hành vi cập nhật hoặc xóa dùng `NO ACTION`. Biểu thức CHECK, DEFAULT và chỉ mục dùng dạng PostgreSQL chuẩn hóa, có thể khác cách viết trong migration. CHECK chỉ loại kết quả FALSE. Chỉ mục do PK và UNIQUE sinh ra không lặp lại trong danh sách bổ sung.

<a id="tbl-blocks"></a>

#### public.blocks

Một lệnh chặn theo hướng. Gỡ chặn chỉ xóa dòng của người gọi.

| Cột | Kiểu PostgreSQL | Rỗng | DEFAULT / sinh tự động |
| --- | --- | --- | --- |
| `blocker_id` | `uuid` | NOT NULL | — |
| `blocked_id` | `uuid` | NOT NULL | — |
| `created_at` | `timestamptz` | NOT NULL | `now()` |

- `PRIMARY KEY (blocker_id, blocked_id)`
- `FOREIGN KEY (blocked_id) REFERENCES public.profiles(student_id) ON DELETE CASCADE`
- `FOREIGN KEY (blocker_id) REFERENCES public.profiles(student_id) ON DELETE CASCADE`
- `CHECK ((blocker_id <> blocked_id))`

Chỉ mục bổ sung

- `CREATE INDEX blocks_blocked_id_idx ON public.blocks USING btree (blocked_id)`

<a id="tbl-conversation_reads"></a>

#### public.conversation_reads

Vị trí đọc gần nhất của mỗi người trong phòng. FK tới tin nhắn riêng lẻ, API kiểm tra đúng phòng và người gửi.

| Cột | Kiểu PostgreSQL | Rỗng | DEFAULT / sinh tự động |
| --- | --- | --- | --- |
| `conversation_id` | `uuid` | NOT NULL | — |
| `student_id` | `uuid` | NOT NULL | — |
| `last_read_at` | `timestamptz` | NOT NULL | `now()` |
| `last_read_message_id` | `uuid` | NULL | — |

- `PRIMARY KEY (conversation_id, student_id)`
- `FOREIGN KEY (conversation_id) REFERENCES public.conversations(id) ON DELETE CASCADE`
- `FOREIGN KEY (last_read_message_id) REFERENCES public.messages(id) ON UPDATE CASCADE ON DELETE SET NULL`
- `FOREIGN KEY (student_id) REFERENCES public.profiles(student_id) ON DELETE CASCADE`

Chỉ mục bổ sung

- `CREATE INDEX conversation_reads_last_read_message_id_idx ON public.conversation_reads USING btree (last_read_message_id)`
- `CREATE INDEX conversation_reads_student_id_idx ON public.conversation_reads USING btree (student_id)`

<a id="tbl-conversations"></a>

#### public.conversations

Phòng trò chuyện duy nhất của một cặp đã ghép. Phòng ngừng hoạt động vẫn giữ lịch sử.

| Cột | Kiểu PostgreSQL | Rỗng | DEFAULT / sinh tự động |
| --- | --- | --- | --- |
| `id` | `uuid` | NOT NULL | `gen_random_uuid()` |
| `match_id` | `uuid` | NOT NULL | — |
| `status` | `"ConversationStatus"` | NOT NULL | `'HOAT_DONG'::"ConversationStatus"` |
| `created_at` | `timestamptz` | NOT NULL | `now()` |
| `updated_at` | `timestamptz` | NOT NULL | `now()` |

- `PRIMARY KEY (id)`
- `FOREIGN KEY (match_id) REFERENCES public.matches(id) ON DELETE CASCADE`
- `UNIQUE (match_id)`

<a id="tbl-interactions"></a>

#### public.interactions

Lựa chọn mới nhất theo từng hướng. Hai chiều có thể có hai dòng riêng.

| Cột | Kiểu PostgreSQL | Rỗng | DEFAULT / sinh tự động |
| --- | --- | --- | --- |
| `actor_id` | `uuid` | NOT NULL | — |
| `target_id` | `uuid` | NOT NULL | — |
| `kind` | `"InteractionKind"` | NOT NULL | — |
| `created_at` | `timestamptz` | NOT NULL | `now()` |

- `PRIMARY KEY (actor_id, target_id)`
- `FOREIGN KEY (actor_id) REFERENCES public.profiles(student_id) ON DELETE CASCADE`
- `FOREIGN KEY (target_id) REFERENCES public.profiles(student_id) ON DELETE CASCADE`
- `CHECK ((actor_id <> target_id))`

Chỉ mục bổ sung

- `CREATE INDEX interactions_target_id_idx ON public.interactions USING btree (target_id)`

<a id="tbl-interests"></a>

#### public.interests

Danh mục sở thích. Có thể ngừng kích hoạt mà vẫn giữ các liên kết đã lưu.

| Cột | Kiểu PostgreSQL | Rỗng | DEFAULT / sinh tự động |
| --- | --- | --- | --- |
| `id` | `uuid` | NOT NULL | `gen_random_uuid()` |
| `name` | `text` | NOT NULL | — |
| `is_active` | `boolean` | NOT NULL | `true` |
| `created_at` | `timestamptz` | NOT NULL | `now()` |
| `updated_at` | `timestamptz` | NOT NULL | `now()` |

- `PRIMARY KEY (id)`
- `UNIQUE (name)`
- `CHECK ((NULLIF(btrim(name), ''::text) IS NOT NULL))`

<a id="tbl-matches"></a>

#### public.matches

Một dòng cho cặp đã chuẩn hóa. Khi kết nối lại, hệ thống dùng lại dòng này.

| Cột | Kiểu PostgreSQL | Rỗng | DEFAULT / sinh tự động |
| --- | --- | --- | --- |
| `id` | `uuid` | NOT NULL | `gen_random_uuid()` |
| `student_a_id` | `uuid` | NOT NULL | — |
| `student_b_id` | `uuid` | NOT NULL | — |
| `status` | `"MatchStatus"` | NOT NULL | `'DA_GHEP_DOI'::"MatchStatus"` |
| `created_at` | `timestamptz` | NOT NULL | `now()` |
| `updated_at` | `timestamptz` | NOT NULL | `now()` |

- `PRIMARY KEY (id)`
- `FOREIGN KEY (student_a_id) REFERENCES public.profiles(student_id) ON DELETE CASCADE`
- `FOREIGN KEY (student_b_id) REFERENCES public.profiles(student_id) ON DELETE CASCADE`
- `UNIQUE (student_a_id, student_b_id)`
- `CHECK ((student_a_id < student_b_id))`

Chỉ mục bổ sung

- `CREATE INDEX matches_active_a_idx ON public.matches USING btree (student_a_id, created_at DESC) WHERE (status <> 'DA_HUY'::"MatchStatus")`
- `CREATE INDEX matches_active_b_idx ON public.matches USING btree (student_b_id, created_at DESC) WHERE (status <> 'DA_HUY'::"MatchStatus")`
- `CREATE INDEX matches_student_b_id_idx ON public.matches USING btree (student_b_id)`

<a id="tbl-messages"></a>

#### public.messages

Tin nhắn và trạng thái thu hồi. CHECK 1.000 ký tự áp dụng cho dòng mới hoặc được sửa. NOT VALID không kiểm tra lại toàn bộ dữ liệu cũ.

| Cột | Kiểu PostgreSQL | Rỗng | DEFAULT / sinh tự động |
| --- | --- | --- | --- |
| `id` | `uuid` | NOT NULL | `gen_random_uuid()` |
| `conversation_id` | `uuid` | NOT NULL | — |
| `sender_id` | `uuid` | NOT NULL | — |
| `body` | `text` | NULL | — |
| `status` | `"MessageStatus"` | NOT NULL | `'DA_GUI'::"MessageStatus"` |
| `sent_at` | `timestamptz` | NOT NULL | `now()` |
| `deleted_at` | `timestamptz` | NULL | — |

- `PRIMARY KEY (id)`
- `FOREIGN KEY (conversation_id) REFERENCES public.conversations(id) ON DELETE CASCADE`
- `FOREIGN KEY (sender_id) REFERENCES public.profiles(student_id) ON DELETE CASCADE`
- `CHECK ((char_length(body) <= 1000)) NOT VALID`
- `CHECK ((((status = 'DA_GUI'::"MessageStatus") AND (body IS NOT NULL) AND (btrim(body) <> ''::text) AND (char_length(body) <= 5000) AND (deleted_at IS NULL)) OR ((status = 'DA_XOA'::"MessageStatus") AND (body IS NULL) AND (deleted_at IS NOT NULL))))`

Chỉ mục bổ sung

- `CREATE INDEX messages_conversation_sent_idx ON public.messages USING btree (conversation_id, sent_at DESC, id DESC)`
- `CREATE INDEX messages_sender_id_idx ON public.messages USING btree (sender_id)`

<a id="tbl-notification_recipients"></a>

#### public.notification_recipients

Trạng thái đọc riêng cho từng người nhận sự kiện.

| Cột | Kiểu PostgreSQL | Rỗng | DEFAULT / sinh tự động |
| --- | --- | --- | --- |
| `id` | `uuid` | NOT NULL | `gen_random_uuid()` |
| `notification_id` | `uuid` | NOT NULL | — |
| `recipient_id` | `uuid` | NOT NULL | — |
| `status` | `notification_status` | NOT NULL | `'CHUA_DOC'::notification_status` |
| `read_at` | `timestamptz` | NULL | — |
| `created_at` | `timestamptz` | NOT NULL | `now()` |

- `PRIMARY KEY (id)`
- `FOREIGN KEY (notification_id) REFERENCES public.notifications(id) ON DELETE CASCADE`
- `FOREIGN KEY (recipient_id) REFERENCES public.students(id) ON DELETE CASCADE`
- `UNIQUE (notification_id, recipient_id)`
- `CHECK ((((status = 'CHUA_DOC'::notification_status) AND (read_at IS NULL)) OR ((status = 'DA_DOC'::notification_status) AND (read_at IS NOT NULL))))`

Chỉ mục bổ sung

- `CREATE INDEX notification_recipients_recipient_created_idx ON public.notification_recipients USING btree (recipient_id, created_at DESC)`
- `CREATE INDEX notification_recipients_recipient_status_idx ON public.notification_recipients USING btree (recipient_id, status)`

<a id="tbl-notifications"></a>

#### public.notifications

Sự kiện thông báo dùng chung. Giá trị enum xác minh thẻ cũ được giữ để đọc lịch sử.

| Cột | Kiểu PostgreSQL | Rỗng | DEFAULT / sinh tự động |
| --- | --- | --- | --- |
| `id` | `uuid` | NOT NULL | `gen_random_uuid()` |
| `type` | `notification_type` | NOT NULL | — |
| `actor_id` | `uuid` | NULL | — |
| `match_id` | `uuid` | NULL | — |
| `conversation_id` | `uuid` | NULL | — |
| `metadata` | `jsonb` | NOT NULL | `'{}'::jsonb` |
| `created_at` | `timestamptz` | NOT NULL | `now()` |

- `PRIMARY KEY (id)`
- `FOREIGN KEY (actor_id) REFERENCES public.students(id) ON DELETE SET NULL`
- `FOREIGN KEY (conversation_id) REFERENCES public.conversations(id) ON DELETE CASCADE`
- `FOREIGN KEY (match_id) REFERENCES public.matches(id) ON DELETE CASCADE`

Chỉ mục bổ sung

- `CREATE INDEX notifications_actor_id_idx ON public.notifications USING btree (actor_id)`
- `CREATE INDEX notifications_conversation_id_idx ON public.notifications USING btree (conversation_id)`
- `CREATE INDEX notifications_match_id_idx ON public.notifications USING btree (match_id)`

<a id="tbl-profile_interests"></a>

#### public.profile_interests

Sở thích đã chọn và quyền hiển thị từng mục.

| Cột | Kiểu PostgreSQL | Rỗng | DEFAULT / sinh tự động |
| --- | --- | --- | --- |
| `student_id` | `uuid` | NOT NULL | — |
| `interest_id` | `uuid` | NOT NULL | — |
| `is_visible` | `boolean` | NOT NULL | `true` |
| `created_at` | `timestamptz` | NOT NULL | `now()` |

- `PRIMARY KEY (student_id, interest_id)`
- `FOREIGN KEY (interest_id) REFERENCES public.interests(id) ON DELETE RESTRICT`
- `FOREIGN KEY (student_id) REFERENCES public.profiles(student_id) ON DELETE CASCADE`

Chỉ mục bổ sung

- `CREATE INDEX profile_interests_interest_id_idx ON public.profile_interests USING btree (interest_id)`

<a id="tbl-profiles"></a>

#### public.profiles

Thông tin hồ sơ gốc. Tên hiển thị, tiểu sử và ảnh công khai được lấy qua phép chiếu riêng.

| Cột | Kiểu PostgreSQL | Rỗng | DEFAULT / sinh tự động |
| --- | --- | --- | --- |
| `student_id` | `uuid` | NOT NULL | — |
| `full_name` | `text` | NOT NULL | — |
| `birth_date` | `date` | NOT NULL | — |
| `gender` | `text` | NULL | — |
| `bio` | `text` | NULL | — |
| `faculty` | `text` | NULL | — |
| `cohort` | `text` | NULL | — |
| `connection_goal` | `text` | NULL | — |
| `visibility` | `"ProfileVisibility"` | NOT NULL | `'BI_AN'::"ProfileVisibility"` |
| `created_at` | `timestamptz` | NOT NULL | `now()` |
| `updated_at` | `timestamptz` | NOT NULL | `now()` |

- `PRIMARY KEY (student_id)`
- `FOREIGN KEY (student_id) REFERENCES public.students(id) ON DELETE CASCADE`
- `CHECK ((char_length(bio) <= 2000))`
- `CHECK ((NULLIF(btrim(full_name), ''::text) IS NOT NULL))`

<a id="tbl-report_evidences"></a>

#### public.report_evidences

URL bằng chứng đính kèm, có tối đa năm vị trí trong mỗi đơn.

| Cột | Kiểu PostgreSQL | Rỗng | DEFAULT / sinh tự động |
| --- | --- | --- | --- |
| `id` | `uuid` | NOT NULL | `gen_random_uuid()` |
| `report_id` | `uuid` | NOT NULL | — |
| `url` | `text` | NOT NULL | — |
| `position` | `smallint` | NOT NULL | — |
| `created_at` | `timestamptz` | NOT NULL | `now()` |

- `PRIMARY KEY (id)`
- `FOREIGN KEY (report_id) REFERENCES public.reports(id) ON DELETE CASCADE`
- `UNIQUE (report_id, "position")`
- `CHECK ((("position" >= 0) AND ("position" <= 4)))`
- `CHECK ((url ~ '^https://[^[:space:]]+$'::text))`

<a id="tbl-report_histories"></a>

#### public.report_histories

Lịch sử chuyển trạng thái và quyết định của người xử lý.

| Cột | Kiểu PostgreSQL | Rỗng | DEFAULT / sinh tự động |
| --- | --- | --- | --- |
| `id` | `uuid` | NOT NULL | `gen_random_uuid()` |
| `report_id` | `uuid` | NOT NULL | — |
| `reviewer_id` | `uuid` | NOT NULL | — |
| `from_status` | `report_status` | NULL | — |
| `to_status` | `report_status` | NOT NULL | — |
| `decision` | `text` | NULL | — |
| `action` | `text` | NULL | — |
| `note` | `text` | NULL | — |
| `processed_at` | `timestamptz` | NOT NULL | `now()` |

- `PRIMARY KEY (id)`
- `FOREIGN KEY (report_id) REFERENCES public.reports(id) ON DELETE CASCADE`
- `FOREIGN KEY (reviewer_id) REFERENCES public.students(id) ON DELETE RESTRICT`
- `CHECK (((action IS NULL) OR (char_length(action) <= 2000)))`
- `CHECK (((decision IS NULL) OR (char_length(decision) <= 2000)))`
- `CHECK (((note IS NULL) OR (char_length(note) <= 2000)))`

Chỉ mục bổ sung

- `CREATE INDEX report_histories_report_processed_idx ON public.report_histories USING btree (report_id, processed_at)`
- `CREATE INDEX report_histories_reviewer_processed_idx ON public.report_histories USING btree (reviewer_id, processed_at)`

<a id="tbl-reports"></a>

#### public.reports

Đơn báo cáo. Chỉ mục duy nhất có điều kiện ngăn trùng ngữ cảnh khi đơn còn mở.

| Cột | Kiểu PostgreSQL | Rỗng | DEFAULT / sinh tự động |
| --- | --- | --- | --- |
| `id` | `uuid` | NOT NULL | `gen_random_uuid()` |
| `reporter_id` | `uuid` | NOT NULL | — |
| `reported_student_id` | `uuid` | NOT NULL | — |
| `reason_category` | `report_reason_category` | NOT NULL | — |
| `reason_note` | `text` | NULL | — |
| `context` | `jsonb` | NOT NULL | `'{}'::jsonb` |
| `context_fingerprint` | `text` | NOT NULL | — |
| `status` | `report_status` | NOT NULL | `'CHO_DUYET'::report_status` |
| `created_at` | `timestamptz` | NOT NULL | `now()` |
| `updated_at` | `timestamptz` | NOT NULL | `now()` |

- `PRIMARY KEY (id)`
- `FOREIGN KEY (reported_student_id) REFERENCES public.students(id) ON DELETE CASCADE`
- `FOREIGN KEY (reporter_id) REFERENCES public.students(id) ON DELETE CASCADE`
- `CHECK ((reporter_id <> reported_student_id))`
- `CHECK ((jsonb_typeof(context) = 'object'::text))`
- `CHECK ((NULLIF(btrim(context_fingerprint), ''::text) IS NOT NULL))`
- `CHECK (((reason_note IS NULL) OR (char_length(reason_note) <= 2000)))`

Chỉ mục bổ sung

- `CREATE INDEX reports_context_fingerprint_idx ON public.reports USING btree (context_fingerprint)`
- `CREATE UNIQUE INDEX reports_pending_duplicate_uq ON public.reports USING btree (reporter_id, reported_student_id, context_fingerprint) WHERE (status = ANY (ARRAY['CHO_DUYET'::report_status, 'DANG_XU_LY'::report_status]))`
- `CREATE INDEX reports_reported_student_created_at_idx ON public.reports USING btree (reported_student_id, created_at DESC)`
- `CREATE INDEX reports_reporter_created_at_idx ON public.reports USING btree (reporter_id, created_at DESC)`
- `CREATE INDEX reports_status_created_at_idx ON public.reports USING btree (status, created_at)`

<a id="tbl-search_preferences"></a>

#### public.search_preferences

Khoảng tuổi và tiêu chí tìm kiếm. Cột verified_only vẫn tồn tại sau khi bỏ xác minh MSSV.

| Cột | Kiểu PostgreSQL | Rỗng | DEFAULT / sinh tự động |
| --- | --- | --- | --- |
| `student_id` | `uuid` | NOT NULL | — |
| `min_age` | `smallint` | NOT NULL | `18` |
| `max_age` | `smallint` | NOT NULL | `100` |
| `preferred_gender` | `text` | NULL | — |
| `preferred_faculty` | `text` | NULL | — |
| `verified_only` | `boolean` | NOT NULL | `true` |
| `created_at` | `timestamptz` | NOT NULL | `now()` |
| `updated_at` | `timestamptz` | NOT NULL | `now()` |

- `PRIMARY KEY (student_id)`
- `FOREIGN KEY (student_id) REFERENCES public.profiles(student_id) ON DELETE CASCADE`
- `CHECK ((min_age <= max_age))`
- `CHECK (((max_age >= 18) AND (max_age <= 100)))`
- `CHECK (((min_age >= 18) AND (min_age <= 100)))`

<a id="tbl-students"></a>

#### public.students

Tài khoản ứng dụng gắn với người dùng Supabase Auth. Trạng thái kỷ luật tách khỏi việc tự ngừng sử dụng.

| Cột | Kiểu PostgreSQL | Rỗng | DEFAULT / sinh tự động |
| --- | --- | --- | --- |
| `id` | `uuid` | NOT NULL | — |
| `account_status` | `"AccountStatus"` | NOT NULL | `'HOAT_DONG'::"AccountStatus"` |
| `created_at` | `timestamptz` | NOT NULL | `now()` |
| `updated_at` | `timestamptz` | NOT NULL | `now()` |

- `PRIMARY KEY (id)`
- `FOREIGN KEY (id) REFERENCES auth.users(id) ON DELETE CASCADE`

<a id="tbl-user_roles"></a>

#### public.user_roles

Một vai trò hiện tại cho mỗi tài khoản đã được gán. Trigger tạo vai trò USER khi thêm sinh viên.

| Cột | Kiểu PostgreSQL | Rỗng | DEFAULT / sinh tự động |
| --- | --- | --- | --- |
| `user_id` | `uuid` | NOT NULL | — |
| `role` | `"UserRole"` | NOT NULL | `'USER'::"UserRole"` |
| `created_at` | `timestamptz` | NOT NULL | `CURRENT_TIMESTAMP` |
| `updated_at` | `timestamptz` | NOT NULL | `CURRENT_TIMESTAMP` |

- `PRIMARY KEY (user_id)`
- `FOREIGN KEY (user_id) REFERENCES public.students(id) ON UPDATE CASCADE ON DELETE CASCADE`

<a id="tbl-account_controls"></a>

#### student_private.account_controls

Thời điểm người dùng tự ngừng sử dụng tài khoản.

| Cột | Kiểu PostgreSQL | Rỗng | DEFAULT / sinh tự động |
| --- | --- | --- | --- |
| `student_id` | `uuid` | NOT NULL | — |
| `deactivated_at` | `timestamptz` | NULL | — |

- `PRIMARY KEY (student_id)`
- `FOREIGN KEY (student_id) REFERENCES public.students(id) ON DELETE CASCADE`

<a id="tbl-account_sanctions"></a>

#### student_private.account_sanctions

Biện pháp xử lý tài khoản, thời hạn và thời điểm thu hồi.

| Cột | Kiểu PostgreSQL | Rỗng | DEFAULT / sinh tự động |
| --- | --- | --- | --- |
| `id` | `uuid` | NOT NULL | `gen_random_uuid()` |
| `student_id` | `uuid` | NOT NULL | — |
| `actor_id` | `uuid` | NOT NULL | — |
| `report_id` | `uuid` | NULL | — |
| `action` | `text` | NOT NULL | — |
| `reason` | `text` | NOT NULL | — |
| `ends_at` | `timestamptz` | NULL | — |
| `revoked_at` | `timestamptz` | NULL | — |
| `created_at` | `timestamptz` | NOT NULL | `now()` |

- `PRIMARY KEY (id)`
- `FOREIGN KEY (actor_id) REFERENCES public.students(id)`
- `FOREIGN KEY (report_id) REFERENCES public.reports(id)`
- `FOREIGN KEY (student_id) REFERENCES public.students(id)`
- `CHECK ((action = ANY (ARRAY['WARN'::text, 'HIDE_CONTENT'::text, 'SUSPEND'::text, 'BAN'::text])))`
- `CHECK ((((action = 'SUSPEND'::text) AND (ends_at > created_at)) OR ((action <> 'SUSPEND'::text) AND (ends_at IS NULL))))`
- `CHECK ((length(btrim(reason)) > 0))`

Chỉ mục bổ sung

- `CREATE INDEX account_sanctions_active_idx ON student_private.account_sanctions USING btree (student_id, ends_at) WHERE (revoked_at IS NULL)`

<a id="tbl-activity_events"></a>

#### student_private.activity_events

Sự kiện phân tích kèm các chiều dữ liệu tại thời điểm ghi.

| Cột | Kiểu PostgreSQL | Rỗng | DEFAULT / sinh tự động |
| --- | --- | --- | --- |
| `id` | `bigint` | NOT NULL | `GENERATED ALWAYS AS IDENTITY` |
| `student_id` | `uuid` | NULL | — |
| `kind` | `text` | NOT NULL | — |
| `resource_id` | `text` | NOT NULL | — |
| `occurrence_key` | `text` | NOT NULL | `(txid_current())::text` |
| `faculty` | `text` | NULL | — |
| `class_name` | `text` | NULL | — |
| `cohort` | `text` | NULL | — |
| `account_status` | `text` | NULL | — |
| `interests` | `jsonb` | NOT NULL | `'[]'::jsonb` |
| `occurred_at` | `timestamptz` | NOT NULL | `clock_timestamp()` |

- `PRIMARY KEY (id)`
- `FOREIGN KEY (student_id) REFERENCES public.students(id)`

Chỉ mục bổ sung

- `CREATE INDEX activity_events_period_idx ON student_private.activity_events USING btree (occurred_at, kind)`
- `CREATE INDEX activity_events_student_idx ON student_private.activity_events USING btree (student_id, occurred_at)`

<a id="tbl-ai_moderation_results"></a>

#### student_private.ai_moderation_results

Kết quả từng lần phân tích AI. Cặp target_type và target_id là tham chiếu đa hình, không có FK vật lý.

| Cột | Kiểu PostgreSQL | Rỗng | DEFAULT / sinh tự động |
| --- | --- | --- | --- |
| `id` | `uuid` | NOT NULL | `gen_random_uuid()` |
| `target_type` | `text` | NOT NULL | — |
| `target_id` | `uuid` | NOT NULL | — |
| `provider` | `text` | NOT NULL | — |
| `model` | `text` | NOT NULL | — |
| `status` | `text` | NOT NULL | — |
| `decision` | `text` | NULL | — |
| `risk_score` | `numeric(4,3)` | NULL | — |
| `categories` | `jsonb` | NOT NULL | `'[]'::jsonb` |
| `summary` | `text` | NULL | — |
| `raw_response` | `jsonb` | NULL | — |
| `error_message` | `text` | NULL | — |
| `attempts` | `integer` | NOT NULL | `0` |
| `next_retry_at` | `timestamptz` | NULL | — |
| `created_at` | `timestamptz` | NOT NULL | `now()` |
| `completed_at` | `timestamptz` | NULL | — |

- `PRIMARY KEY (id)`
- `CHECK ((decision = ANY (ARRAY['SAFE'::text, 'REVIEW'::text, 'REJECT'::text])))`
- `CHECK (((risk_score >= (0)::numeric) AND (risk_score <= (1)::numeric)))`
- `CHECK ((status = ANY (ARRAY['PENDING'::text, 'PROCESSING'::text, 'COMPLETED'::text, 'FAILED'::text])))`
- `CHECK ((target_type = ANY (ARRAY['PROFILE_REVISION'::text, 'MEDIA_ASSET'::text])))`

Chỉ mục bổ sung

- `CREATE INDEX ai_moderation_results_target_idx ON student_private.ai_moderation_results USING btree (target_type, target_id, created_at DESC)`

<a id="tbl-application_settings"></a>

#### student_private.application_settings

Cấu hình có số phiên bản. Giá trị email_domains còn ở DDL nhưng không giới hạn đăng ký.

| Cột | Kiểu PostgreSQL | Rỗng | DEFAULT / sinh tự động |
| --- | --- | --- | --- |
| `singleton` | `boolean` | NOT NULL | `true` |
| `version` | `integer` | NOT NULL | `1` |
| `analytics_started_at` | `timestamptz` | NOT NULL | `now()` |
| `email_domains` | `jsonb` | NOT NULL | `'["gm.uit.edu.vn", "uit.edu.vn"]'::jsonb` |
| `community_rules` | `text` | NOT NULL | `'Tôn trọng quyền riêng tư. Không quấy rối, giả mạo hoặc đăng nội dung không phù hợp.'::text` |
| `updated_at` | `timestamptz` | NOT NULL | `now()` |
| `ai_moderation_config` | `jsonb` | NOT NULL | `'{"enabled": true, "lowRiskThreshold": 0.2, "requireHumanFace": false, "autoRejectEnabled": true, "highRiskThreshold": 0.85, "autoApproveEnabled": false}'::jsonb` |

- `PRIMARY KEY (singleton)`
- `CHECK (singleton)`

<a id="tbl-audit_events"></a>

#### student_private.audit_events

Nhật ký thao tác quản trị, được trigger bảo vệ khỏi sửa và xóa.

| Cột | Kiểu PostgreSQL | Rỗng | DEFAULT / sinh tự động |
| --- | --- | --- | --- |
| `id` | `uuid` | NOT NULL | `gen_random_uuid()` |
| `actor_id` | `uuid` | NULL | — |
| `subject_id` | `uuid` | NULL | — |
| `action` | `text` | NOT NULL | — |
| `details` | `jsonb` | NOT NULL | `'{}'::jsonb` |
| `created_at` | `timestamptz` | NOT NULL | `now()` |

- `PRIMARY KEY (id)`
- `FOREIGN KEY (actor_id) REFERENCES public.students(id)`
- `FOREIGN KEY (subject_id) REFERENCES public.students(id)`

<a id="tbl-conversation_preferences"></a>

#### student_private.conversation_preferences

Dấu ẩn phòng riêng của mỗi người. Tin mới hoặc tái kích hoạt phòng sẽ xóa dấu ẩn.

| Cột | Kiểu PostgreSQL | Rỗng | DEFAULT / sinh tự động |
| --- | --- | --- | --- |
| `student_id` | `uuid` | NOT NULL | — |
| `conversation_id` | `uuid` | NOT NULL | — |
| `hidden_at` | `timestamptz` | NOT NULL | `now()` |

- `PRIMARY KEY (student_id, conversation_id)`
- `FOREIGN KEY (conversation_id) REFERENCES public.conversations(id) ON DELETE CASCADE`
- `FOREIGN KEY (student_id) REFERENCES public.students(id) ON DELETE CASCADE`

<a id="tbl-discovery_preferences"></a>

#### student_private.discovery_preferences

Bổ sung khóa học và danh sách sở thích. Mảng UUID không phải FK.

| Cột | Kiểu PostgreSQL | Rỗng | DEFAULT / sinh tự động |
| --- | --- | --- | --- |
| `student_id` | `uuid` | NOT NULL | — |
| `preferred_cohort` | `text` | NULL | — |
| `interest_ids` | `uuid[]` | NOT NULL | `'{}'::uuid[]` |

- `PRIMARY KEY (student_id)`
- `FOREIGN KEY (student_id) REFERENCES public.profiles(student_id) ON DELETE CASCADE`
- `CHECK ((cardinality(interest_ids) <= 20))`

<a id="tbl-identity_requests"></a>

#### student_private.identity_requests

Yêu cầu sửa thông tin định danh trước đây.

**Dữ liệu cũ, chờ xóa (giữ lại trong CSDL nhưng không còn đọc sau migration 20261218000100)**

| Cột | Kiểu PostgreSQL | Rỗng | DEFAULT / sinh tự động |
| --- | --- | --- | --- |
| `id` | `uuid` | NOT NULL | `gen_random_uuid()` |
| `student_id` | `uuid` | NOT NULL | — |
| `changes` | `jsonb` | NOT NULL | — |
| `reason` | `text` | NOT NULL | — |
| `status` | `text` | NOT NULL | `'PENDING'::text` |
| `assigned_to` | `uuid` | NULL | — |
| `reviewed_by` | `uuid` | NULL | — |
| `reviewed_at` | `timestamptz` | NULL | — |
| `review_note` | `text` | NULL | — |
| `created_at` | `timestamptz` | NOT NULL | `now()` |

- `PRIMARY KEY (id)`
- `FOREIGN KEY (assigned_to) REFERENCES public.students(id)`
- `FOREIGN KEY (reviewed_by) REFERENCES public.students(id)`
- `FOREIGN KEY (student_id) REFERENCES public.students(id)`
- `CHECK ((jsonb_typeof(changes) = 'object'::text))`
- `CHECK (((char_length(reason) >= 1) AND (char_length(reason) <= 2000)))`
- `CHECK ((status = ANY (ARRAY['PENDING'::text, 'APPROVED'::text, 'REJECTED'::text])))`

Chỉ mục bổ sung

- `CREATE UNIQUE INDEX identity_requests_one_pending ON student_private.identity_requests USING btree (student_id) WHERE (status = 'PENDING'::text)`

<a id="tbl-interest_classifications"></a>

#### student_private.interest_classifications

Một sở thích được gán tối đa một nhóm. Nhóm có thể để trống.

| Cột | Kiểu PostgreSQL | Rỗng | DEFAULT / sinh tự động |
| --- | --- | --- | --- |
| `interest_id` | `uuid` | NOT NULL | — |
| `group_id` | `uuid` | NULL | — |

- `PRIMARY KEY (interest_id)`
- `FOREIGN KEY (group_id) REFERENCES student_private.interest_groups(id)`
- `FOREIGN KEY (interest_id) REFERENCES public.interests(id)`

<a id="tbl-interest_groups"></a>

#### student_private.interest_groups

Nhóm dùng để phân loại sở thích.

| Cột | Kiểu PostgreSQL | Rỗng | DEFAULT / sinh tự động |
| --- | --- | --- | --- |
| `id` | `uuid` | NOT NULL | `gen_random_uuid()` |
| `name` | `text` | NOT NULL | — |
| `is_active` | `boolean` | NOT NULL | `true` |

- `PRIMARY KEY (id)`
- `UNIQUE (name)`
- `CHECK (((length(btrim(name)) >= 1) AND (length(btrim(name)) <= 200)))`

<a id="tbl-match_work"></a>

#### student_private.match_work

Hàng đợi bền vững để worker kiểm tra cặp và thử lại khi lỗi.

| Cột | Kiểu PostgreSQL | Rỗng | DEFAULT / sinh tự động |
| --- | --- | --- | --- |
| `actor_id` | `uuid` | NOT NULL | — |
| `target_id` | `uuid` | NOT NULL | — |
| `available_at` | `timestamptz` | NOT NULL | `now()` |
| `attempts` | `integer` | NOT NULL | `0` |

- `PRIMARY KEY (actor_id, target_id)`
- `FOREIGN KEY (actor_id) REFERENCES public.students(id) ON DELETE CASCADE`
- `FOREIGN KEY (target_id) REFERENCES public.students(id) ON DELETE CASCADE`
- `CHECK ((attempts >= 0))`
- `CHECK ((actor_id <> target_id))`

Chỉ mục bổ sung

- `CREATE INDEX match_work_available_at_idx ON student_private.match_work USING btree (available_at)`

<a id="tbl-media_assets"></a>

#### student_private.media_assets

Đối tượng ảnh trong vùng lưu trữ riêng, có chủ sở hữu, mốc hoàn tất và cờ ẩn.

| Cột | Kiểu PostgreSQL | Rỗng | DEFAULT / sinh tự động |
| --- | --- | --- | --- |
| `id` | `uuid` | NOT NULL | `gen_random_uuid()` |
| `owner_id` | `uuid` | NOT NULL | — |
| `object_path` | `text` | NOT NULL | — |
| `content_type` | `text` | NOT NULL | — |
| `size_bytes` | `integer` | NULL | — |
| `finalized_at` | `timestamptz` | NULL | — |
| `created_at` | `timestamptz` | NOT NULL | `now()` |
| `moderation_hidden` | `boolean` | NOT NULL | `false` |

- `PRIMARY KEY (id)`
- `FOREIGN KEY (owner_id) REFERENCES public.students(id) ON DELETE RESTRICT`
- `UNIQUE (object_path)`
- `CHECK ((content_type = ANY (ARRAY['image/jpeg'::text, 'image/png'::text, 'image/webp'::text])))`
- `CHECK (((size_bytes > 0) AND (size_bytes <= 5242880)))`

<a id="tbl-pilot_account_audit"></a>

#### student_private.pilot_account_audit

Nhật ký thao tác tài khoản pilot. Hai cột UUID người dùng không có FK trong DDL.

| Cột | Kiểu PostgreSQL | Rỗng | DEFAULT / sinh tự động |
| --- | --- | --- | --- |
| `id` | `uuid` | NOT NULL | `gen_random_uuid()` |
| `actor_id` | `uuid` | NOT NULL | — |
| `student_id` | `uuid` | NOT NULL | — |
| `reason` | `text` | NOT NULL | — |
| `created_at` | `timestamptz` | NOT NULL | `now()` |

- `PRIMARY KEY (id)`
- `CHECK (((char_length(btrim(reason)) >= 1) AND (char_length(btrim(reason)) <= 2000)))`

<a id="tbl-pilot_invitations"></a>

#### student_private.pilot_invitations

Địa chỉ từng được mời vào pilot UIT.

**Dữ liệu cũ, chờ xóa (giữ lại trong CSDL nhưng không còn đọc sau migration 20261218000100)**

| Cột | Kiểu PostgreSQL | Rỗng | DEFAULT / sinh tự động |
| --- | --- | --- | --- |
| `email` | `text` | NOT NULL | — |

- `PRIMARY KEY (email)`
- `CHECK (((email = lower(btrim(email))) AND student_private.is_uit_email(email)))`

<a id="tbl-pilot_settings"></a>

#### student_private.pilot_settings

Cờ mở đăng ký của pilot trước đây. Trigger hiện tại không tra signups_open.

| Cột | Kiểu PostgreSQL | Rỗng | DEFAULT / sinh tự động |
| --- | --- | --- | --- |
| `singleton` | `boolean` | NOT NULL | `true` |
| `signups_open` | `boolean` | NOT NULL | `false` |

- `PRIMARY KEY (singleton)`
- `CHECK (singleton)`

<a id="tbl-profile_revisions"></a>

#### student_private.profile_revisions

Phiên bản tiểu sử, ảnh và kết quả duyệt. Mỗi người có tối đa một phiên bản chờ.

| Cột | Kiểu PostgreSQL | Rỗng | DEFAULT / sinh tự động |
| --- | --- | --- | --- |
| `id` | `uuid` | NOT NULL | `gen_random_uuid()` |
| `student_id` | `uuid` | NOT NULL | — |
| `bio` | `text` | NOT NULL | `''::text` |
| `avatar_asset_id` | `uuid` | NULL | — |
| `status` | `text` | NOT NULL | `'PENDING'::text` |
| `version` | `integer` | NOT NULL | — |
| `assigned_to` | `uuid` | NULL | — |
| `reviewed_by` | `uuid` | NULL | — |
| `reviewed_at` | `timestamptz` | NULL | — |
| `reason` | `text` | NULL | — |
| `created_at` | `timestamptz` | NOT NULL | `now()` |
| `ai_status` | `text` | NOT NULL | `'PENDING'::text` |
| `ai_risk_score` | `numeric(4,3)` | NULL | — |
| `ai_summary` | `text` | NULL | — |
| `ai_categories` | `jsonb` | NOT NULL | `'[]'::jsonb` |
| `ai_attempts` | `integer` | NOT NULL | `0` |
| `ai_next_retry_at` | `timestamptz` | NULL | — |
| `reviewed_by_ai` | `boolean` | NOT NULL | `false` |

- `PRIMARY KEY (id)`
- `FOREIGN KEY (assigned_to) REFERENCES public.students(id)`
- `FOREIGN KEY (avatar_asset_id) REFERENCES student_private.media_assets(id) ON DELETE RESTRICT`
- `FOREIGN KEY (reviewed_by) REFERENCES public.students(id)`
- `FOREIGN KEY (student_id) REFERENCES public.students(id) ON DELETE CASCADE`
- `UNIQUE (student_id, id)`
- `UNIQUE (student_id, version)`
- `CHECK ((ai_status = ANY (ARRAY['PENDING'::text, 'SAFE'::text, 'REVIEW'::text, 'REJECT'::text, 'FAILED'::text, 'SKIPPED'::text])))`
- `CHECK ((char_length(bio) <= 2000))`
- `CHECK ((status = ANY (ARRAY['PENDING'::text, 'APPROVED'::text, 'REJECTED'::text])))`
- `CHECK ((version > 0))`

Chỉ mục bổ sung

- `CREATE INDEX profile_revisions_ai_pending_idx ON student_private.profile_revisions USING btree (ai_status, ai_next_retry_at, created_at) WHERE (status = 'PENDING'::text)`
- `CREATE UNIQUE INDEX profile_revisions_one_pending ON student_private.profile_revisions USING btree (student_id) WHERE (status = 'PENDING'::text)`

<a id="tbl-profile_settings"></a>

#### student_private.profile_settings

Tùy chọn riêng tư và con trỏ tới phiên bản đã duyệt của đúng chủ hồ sơ.

| Cột | Kiểu PostgreSQL | Rỗng | DEFAULT / sinh tự động |
| --- | --- | --- | --- |
| `student_id` | `uuid` | NOT NULL | — |
| `display_name` | `text` | NOT NULL | `'Sinh viên'::text` |
| `phone` | `text` | NULL | — |
| `privacy` | `jsonb` | NOT NULL | `'{"age": true, "cohort": true, "gender": true, "faculty": true, "interests": true, "connectionGoal": true}'::jsonb` |
| `moderation_hidden` | `boolean` | NOT NULL | `false` |
| `approved_revision_id` | `uuid` | NULL | — |

- `PRIMARY KEY (student_id)`
- `FOREIGN KEY (student_id, approved_revision_id) REFERENCES student_private.profile_revisions(student_id, id)`
- `FOREIGN KEY (student_id) REFERENCES public.students(id) ON DELETE CASCADE`
- `CHECK (((char_length(display_name) >= 2) AND (char_length(display_name) <= 80)))`

<a id="tbl-report_assignments"></a>

#### student_private.report_assignments

Người đang phụ trách một báo cáo. Tự nhận việc và phân công đều dùng bảng này.

| Cột | Kiểu PostgreSQL | Rỗng | DEFAULT / sinh tự động |
| --- | --- | --- | --- |
| `report_id` | `uuid` | NOT NULL | — |
| `reviewer_id` | `uuid` | NOT NULL | — |
| `assigned_by` | `uuid` | NOT NULL | — |
| `assigned_at` | `timestamptz` | NOT NULL | `now()` |

- `PRIMARY KEY (report_id)`
- `FOREIGN KEY (assigned_by) REFERENCES public.students(id)`
- `FOREIGN KEY (report_id) REFERENCES public.reports(id)`
- `FOREIGN KEY (reviewer_id) REFERENCES public.students(id)`

<a id="tbl-report_snapshots"></a>

#### student_private.report_snapshots

Ảnh chụp dữ liệu tại thời điểm lập đơn. Trigger chặn sửa và xóa.

| Cột | Kiểu PostgreSQL | Rỗng | DEFAULT / sinh tự động |
| --- | --- | --- | --- |
| `report_id` | `uuid` | NOT NULL | — |
| `content` | `jsonb` | NOT NULL | — |
| `created_at` | `timestamptz` | NOT NULL | `now()` |

- `PRIMARY KEY (report_id)`
- `FOREIGN KEY (report_id) REFERENCES public.reports(id)`

<a id="tbl-semesters"></a>

#### student_private.semesters

Khoảng ngày dùng khi lọc thống kê theo học kỳ.

| Cột | Kiểu PostgreSQL | Rỗng | DEFAULT / sinh tự động |
| --- | --- | --- | --- |
| `id` | `uuid` | NOT NULL | `gen_random_uuid()` |
| `name` | `text` | NOT NULL | — |
| `starts_on` | `date` | NOT NULL | — |
| `ends_on` | `date` | NOT NULL | — |

- `PRIMARY KEY (id)`
- `UNIQUE (name)`
- `CHECK ((ends_on > starts_on))`

<a id="tbl-student_identities"></a>

#### student_private.student_identities

Liên kết tài khoản với MSSV lịch sử.

**Dữ liệu cũ, chờ xóa (giữ lại trong CSDL nhưng không còn đọc sau migration 20261218000100)**

| Cột | Kiểu PostgreSQL | Rỗng | DEFAULT / sinh tự động |
| --- | --- | --- | --- |
| `student_id` | `uuid` | NOT NULL | — |
| `student_number` | `text` | NOT NULL | — |
| `verified_at` | `timestamptz` | NOT NULL | `now()` |

- `PRIMARY KEY (student_id)`
- `FOREIGN KEY (student_id) REFERENCES public.students(id) ON DELETE RESTRICT`
- `FOREIGN KEY (student_number) REFERENCES student_private.student_roster(student_number) ON DELETE RESTRICT`
- `UNIQUE (student_number)`

<a id="tbl-student_roster"></a>

#### student_private.student_roster

Danh sách sinh viên theo trường trước đây.

**Dữ liệu cũ, chờ xóa (giữ lại trong CSDL nhưng không còn đọc sau migration 20261218000100)**

| Cột | Kiểu PostgreSQL | Rỗng | DEFAULT / sinh tự động |
| --- | --- | --- | --- |
| `student_number` | `text` | NOT NULL | — |
| `email` | `text` | NOT NULL | — |
| `full_name` | `text` | NOT NULL | — |
| `birth_date` | `date` | NOT NULL | — |
| `faculty` | `text` | NOT NULL | — |
| `class_name` | `text` | NOT NULL | — |
| `cohort` | `text` | NOT NULL | — |
| `active` | `boolean` | NOT NULL | `true` |
| `created_at` | `timestamptz` | NOT NULL | `now()` |
| `updated_at` | `timestamptz` | NOT NULL | `now()` |

- `PRIMARY KEY (student_number)`
- `UNIQUE (email)`
- `CHECK (((email = lower(btrim(email))) AND student_private.is_uit_email(email)))`
- `CHECK (((char_length(full_name) >= 2) AND (char_length(full_name) <= 200)))`
- `CHECK ((student_number ~ '^[A-Za-z0-9_-]{3,30}$'::text))`

### 3.2. Enum trong public

| Kiểu | Giá trị theo thứ tự khai báo |
| --- | --- |
| `"AccountStatus"` | `HOAT_DONG, TAM_KHOA, KHOA_VINH_VIEN` |
| `"ConversationStatus"` | `HOAT_DONG, KHONG_HOAT_DONG` |
| `"InteractionKind"` | `THICH, BO_QUA` |
| `"MatchStatus"` | `DA_GHEP_DOI, DANG_HOAT_DONG, DA_HUY` |
| `"MessageStatus"` | `DA_GUI, DA_XOA` |
| `"ProfileVisibility"` | `CON_HOAT_DONG, BI_AN, BI_KHOA, NGUNG_SU_DUNG` |
| `"UserRole"` | `USER, MODERATOR, ADMIN` |
| `notification_status` | `CHUA_DOC, DA_DOC` |
| `notification_type` | `GHEP_DOI, HUY_GHEP_DOI, TIN_NHAN_MOI, XAC_THUC_DUYET, XAC_THUC_TU_CHOI, XAC_THUC_CHO_DUYET, BAO_CAO_TIEP_NHAN, BAO_CAO_CAP_NHAT, DUOC_THICH` |
| `report_reason_category` | `QUAY_ROI, NOI_DUNG_KHONG_PHU_HOP, LUA_DAO, GIA_MAO, SPAM, KHAC` |
| `report_status` | `CHO_DUYET, DANG_XU_LY, DA_XU_LY, BAC_BO` |

<a id="rls"></a>

## 4. Quyền và RLS

- `public` bật RLS trên cả 17 bảng. Có 22 policy `PERMISSIVE` cho `authenticated`. Bốn bảng không có policy là `user_roles`, `reports`, `report_evidences` và `report_histories`. Policy không tự cấp quyền SQL. [Migration pilot](../../backend/supabase/migrations/20261129000200_pilot_admission.sql#L143), [role hook](../../backend/supabase/migrations/20261105010100_custom_access_token_role_hook.sql#L48) và [reports](../../backend/supabase/migrations/20261115010000_reports.sql#L78) thu hồi quyền trực tiếp của `PUBLIC`, `anon` và `authenticated`, kể cả quyền cập nhật cột hồ sơ.
- `student_private` có 22 bảng bật RLS và **không có policy**. Riêng [ai_moderation_results](../../backend/supabase/migrations/20261212000100_ai_moderation.sql#L1) chưa được bật RLS trong 23 migration. [Migration đầu](../../backend/supabase/migrations/20261031000000_initial_student_dating.sql#L1) thu hồi quyền trên schema riêng tư của ba nhóm trên. Không suy ra quyền của tài khoản triển khai từ policy.
- Tất cả policy hiện hành nằm trong bảng sau. `—` nghĩa là mệnh đề không được khai báo. Chính sách đọc tin nhắn dùng bản [kiểm tra người tham gia](../../backend/supabase/migrations/20261105020000_chat_message_participant_rls.sql#L1). Ba policy hồ sơ đã được tạo lại khi đổi kiểu enum.

| Bảng public | Policy | Lệnh | USING | WITH CHECK |
| --- | --- | --- | --- | --- |
| `blocks` | `blocks_read_blocker` | SELECT | `(blocker_id = ( SELECT auth.uid() AS uid))` | — |
| `conversation_reads` | `conversation_reads_read_self` | SELECT | `(student_id = ( SELECT auth.uid() AS uid))` | — |
| `conversations` | `conversations_read_participant` | SELECT | `(EXISTS ( SELECT 1 FROM matches m WHERE ((m.id = conversations.match_id) AND ((m.student_a_id = ( SELECT auth.uid() AS uid)) OR (m.student_b_id = ( SELECT auth.uid() AS uid))))))` | — |
| `interactions` | `interactions_read_actor` | SELECT | `(actor_id = ( SELECT auth.uid() AS uid))` | — |
| `interests` | `interests_read_active` | SELECT | `is_active` | — |
| `matches` | `matches_read_participant` | SELECT | `((student_a_id = ( SELECT auth.uid() AS uid)) OR (student_b_id = ( SELECT auth.uid() AS uid)))` | — |
| `messages` | `messages_read_participant` | SELECT | `(EXISTS ( SELECT 1 FROM (conversations c JOIN matches m ON ((m.id = c.match_id))) WHERE ((c.id = messages.conversation_id) AND ((m.student_a_id = ( SELECT auth.uid() AS uid)) OR (m.student_b_id = ( SELECT auth.uid() AS uid))))))` | — |
| `notification_recipients` | `notification_recipients_select_own` | SELECT | `(recipient_id = ( SELECT auth.uid() AS uid))` | — |
| `notification_recipients` | `notification_recipients_update_own` | UPDATE | `(recipient_id = ( SELECT auth.uid() AS uid))` | `(recipient_id = ( SELECT auth.uid() AS uid))` |
| `notifications` | `notifications_select_recipients_only` | SELECT | `(EXISTS ( SELECT 1 FROM notification_recipients nr WHERE ((nr.notification_id = notifications.id) AND (nr.recipient_id = ( SELECT auth.uid() AS uid)))))` | — |
| `profile_interests` | `profile_interests_delete_self` | DELETE | `(student_id = ( SELECT auth.uid() AS uid))` | — |
| `profile_interests` | `profile_interests_insert_self` | INSERT | — | `(student_id = ( SELECT auth.uid() AS uid))` |
| `profile_interests` | `profile_interests_read` | SELECT | `((is_visible AND (EXISTS ( SELECT 1 FROM profiles p WHERE (p.student_id = profile_interests.student_id)))) OR (student_id = ( SELECT auth.uid() AS uid)))` | — |
| `profile_interests` | `profile_interests_update_self` | UPDATE | `(student_id = ( SELECT auth.uid() AS uid))` | `(student_id = ( SELECT auth.uid() AS uid))` |
| `profiles` | `profiles_insert_self` | INSERT | — | `((student_id = ( SELECT auth.uid() AS uid)) AND (visibility = 'BI_AN'::"ProfileVisibility"))` |
| `profiles` | `profiles_read` | SELECT | `((student_id = ( SELECT auth.uid() AS uid)) OR ((visibility = 'CON_HOAT_DONG'::"ProfileVisibility") AND (EXISTS ( SELECT 1 FROM matches m WHERE ((m.status <> 'DA_HUY'::"MatchStatus") AND (((m.student_a_id = profiles.student_id) AND (m.student_b_id = ( SELECT auth.uid() AS uid))) OR ((m.student_b_id = profiles.student_id) AND (m.student_a_id = ( SELECT auth.uid() AS uid)))))))))` | — |
| `profiles` | `profiles_update_self` | UPDATE | `((student_id = ( SELECT auth.uid() AS uid)) AND (visibility = ANY (ARRAY['CON_HOAT_DONG'::"ProfileVisibility", 'BI_AN'::"ProfileVisibility"])))` | `((student_id = ( SELECT auth.uid() AS uid)) AND (visibility = ANY (ARRAY['CON_HOAT_DONG'::"ProfileVisibility", 'BI_AN'::"ProfileVisibility"])))` |
| `search_preferences` | `search_preferences_delete_self` | DELETE | `(student_id = ( SELECT auth.uid() AS uid))` | — |
| `search_preferences` | `search_preferences_insert_self` | INSERT | — | `(student_id = ( SELECT auth.uid() AS uid))` |
| `search_preferences` | `search_preferences_self` | SELECT | `(student_id = ( SELECT auth.uid() AS uid))` | — |
| `search_preferences` | `search_preferences_update_self` | UPDATE | `(student_id = ( SELECT auth.uid() AS uid))` | `(student_id = ( SELECT auth.uid() AS uid))` |
| `students` | `students_read_self` | SELECT | `(id = ( SELECT auth.uid() AS uid))` | — |

<a id="triggers"></a>

## 5. Trigger còn hiệu lực

19 trigger mức dòng, gồm ba trigger trên `auth.users`. Bảng dưới liệt kê tên thực và hàm được gọi. `custom_access_token_hook(jsonb)` là hook của Supabase Auth, cần cấu hình riêng. Trigger `activity_verification` trên liên kết MSSV và `check_configured_domain` trên Auth đã bị gỡ.

| Trigger | Sự kiện và bảng | Hàm |
| --- | --- | --- |
| `activity_accounts` | `AFTER INSERT OR UPDATE OF deactivated_at ON student_private.account_controls` | `student_private.capture_activity()` |
| `activity_conversations` | `AFTER INSERT ON public.conversations` | `student_private.capture_activity()` |
| `activity_email_verification` | `AFTER UPDATE OF email_confirmed_at ON auth.users` | `student_private.capture_email_verification()` |
| `activity_likes` | `AFTER INSERT OR UPDATE OF kind ON public.interactions` | `student_private.capture_activity()` |
| `activity_matches` | `AFTER INSERT OR UPDATE OF status ON public.matches` | `student_private.capture_activity()` |
| `activity_messages` | `AFTER INSERT ON public.messages` | `student_private.capture_activity()` |
| `activity_sanctions` | `AFTER INSERT ON student_private.account_sanctions` | `student_private.capture_activity()` |
| `activity_students` | `AFTER INSERT OR UPDATE OF account_status ON public.students` | `student_private.capture_activity()` |
| `immutable_activity` | `BEFORE DELETE OR UPDATE ON student_private.activity_events` | `student_private.protect_append_only()` |
| `immutable_audit` | `BEFORE DELETE OR UPDATE ON student_private.audit_events` | `student_private.protect_append_only()` |
| `immutable_report_snapshot` | `BEFORE DELETE OR UPDATE ON student_private.report_snapshots` | `student_private.protect_append_only()` |
| `on_auth_user_before_insert` | `BEFORE INSERT ON auth.users` | `validate_auth_user_signup()` |
| `on_auth_user_created` | `AFTER INSERT ON auth.users` | `handle_new_auth_user()` |
| `preserve_revision_content` | `BEFORE UPDATE ON student_private.profile_revisions` | `student_private.preserve_revision_content()` |
| `reveal_conversation_after_message` | `AFTER INSERT ON public.messages` | `student_private.reveal_conversation_on_activity()` |
| `reveal_conversation_after_rematch` | `AFTER UPDATE OF status ON public.conversations` | `student_private.reveal_conversation_on_activity()` |
| `students_create_default_user_role` | `AFTER INSERT ON public.students` | `create_default_user_role()` |
| `validate_approved_revision` | `BEFORE INSERT OR UPDATE OF approved_revision_id, student_id ON student_private.profile_settings` | `student_private.validate_approved_revision()` |
| `validate_revision_asset` | `BEFORE INSERT OR UPDATE OF avatar_asset_id, student_id ON student_private.profile_revisions` | `student_private.validate_revision_asset()` |

- [Kiểm soát phiên bản](../../backend/supabase/migrations/20261203000100_core_identity_profiles.sql#L78) yêu cầu ảnh đã hoàn tất thuộc chủ hồ sơ, khóa nội dung và quyết định đã chốt, chỉ cho trỏ tới bản đã duyệt cùng chủ.
- [Vận hành](../../backend/supabase/migrations/20261203000200_admin_operations.sql#L45) chặn UPDATE và DELETE trên nhật ký, sự kiện phân tích và snapshot. `capture_activity` ghi hoạt động. [Migration cuối](../../backend/supabase/migrations/20261218000100_open_edu_signup_privacy.sql#L107) thay khóa tài nguyên của LIKE, FIRST_MATCH, REMATCH, CONVERSATION và MESSAGE bằng UUID ngẫu nhiên cho từng dòng, kể cả lịch sử, và xóa chiều lớp. `student_id` và `occurrence_key` vẫn tồn tại.
- [Hiện lại hội thoại](../../backend/supabase/migrations/20261203000300_discovery_conversation_preferences.sql#L16) xóa dấu ẩn của phòng khi có tin mới hoặc chuyển sang `HOAT_DONG`.
- [Hướng dẫn migration](DATABASE-INSTRUCTION.md#2-migrations) và [đối chiếu nghiệp vụ](../uml/HIEN_REPORT_FACTS.md) bổ sung cách kiểm tra và phạm vi truy cập.
