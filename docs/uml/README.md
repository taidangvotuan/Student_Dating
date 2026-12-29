# UML và ERD · Student Dating

**31 hình, 62 tệp nguồn** gồm 6 hình use case, 22 sơ đồ hoạt động, 1 mô hình miền và 2 ERD. [Dữ kiện báo cáo của Hiển](HIEN_REPORT_FACTS.md) · [Từ điển 40 bảng](../database/DATABASE-SCHEMA.md).

## Cách đọc

- Hình 3.1 gộp các mã theo nhóm để in A4 ngang. Liên kết từ nhân sự tới nhóm Trò chuyện chỉ biểu thị quyền dùng thông báo (UC-12). Các tuyến chat yêu cầu vai trò USER. Hình 3.2–3.6 triển khai từng nhóm. Elip không đánh số là hành vi con. `include` đi từ ca cơ sở đến hành vi bắt buộc, `extend` từ hành vi tùy chọn về ca cơ sở.
- Mã và nhóm theo đề bài. Tên và ranh giới UC là quy ước biên tập vì [API.md](../API.md#authentication) không định nghĩa mã UC hoặc FR. Tác nhân chính là người thực hiện nghiệp vụ. Supabase Auth, AI và hệ thống là tác nhân hỗ trợ. `POST /api/reports` và API thông báo dùng `authenticate`. Các chức năng hẹn hò có thêm `requireStudent`.
- Mở từng tệp độc lập. Mermaid dùng flowchart cho hành vi, class và ER cho cấu trúc. PlantUML dùng use case, activity, class và entity. Ưu tiên SVG, khổ dọc cho hoạt động và khổ ngang cho ERD. Dùng bản tám bảng cho Slide 9.

## Hình 3.1–3.6

| Hình | Nội dung | Nguồn |
| --- | --- | --- |
| 3.1 | Sơ đồ use case tổng quát | [Mermaid](01-use-case/uc-00-overview.mmd) · [PlantUML](01-use-case/uc-00-overview.puml) |
| 3.2 | Tài khoản | [Mermaid](01-use-case/uc-01-account.mmd) · [PlantUML](01-use-case/uc-01-account.puml) |
| 3.3 | Hồ sơ | [Mermaid](01-use-case/uc-02-profile.mmd) · [PlantUML](01-use-case/uc-02-profile.puml) |
| 3.4 | Ghép đôi | [Mermaid](01-use-case/uc-03-matching.mmd) · [PlantUML](01-use-case/uc-03-matching.puml) |
| 3.5 | Trò chuyện | [Mermaid](01-use-case/uc-04-chat.mmd) · [PlantUML](01-use-case/uc-04-chat.puml) |
| 3.6 | Quản trị & Kiểm duyệt | [Mermaid](01-use-case/uc-05-admin.mmd) · [PlantUML](01-use-case/uc-05-admin.puml) |

## Danh mục UC và sơ đồ hoạt động

| STT | Mã UC | Tên UC | Nhóm | Tác nhân chính | Ý nghĩa | Route/Worker tương ứng | Sơ đồ hoạt động |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 1 | UC-01 | Đăng ký và xác nhận email | Tài khoản | Khách | Xác nhận email sinh viên và tuổi tự khai | `signUp`<br>`verifyOtp`<br>[PilotAuth.tsx:49](../../frontend/src/pilot/PilotAuth.tsx#L49) | [Mermaid](02-activity/act-uc01.mmd) · [PlantUML](02-activity/act-uc01.puml) |
| 2 | UC-02 | Đăng nhập | Tài khoản | Khách | Xác định trạng thái tài khoản và vai trò | `signInWithPassword`<br>`GET /api/account/status`<br>`GET /api/users/me`<br>[user.router.ts:16](../../backend/src/modules/user/user.router.ts#L16) | [Mermaid](02-activity/act-uc02.mmd) · [PlantUML](02-activity/act-uc02.puml) |
| 3 | UC-03 | Xem và sửa hồ sơ | Hồ sơ | Sinh viên | Chọn tên hiển thị và quyền riêng tư | `GET /api/profile`<br>`PATCH /api/profile`<br>[profile.schemas.ts:4](../../backend/src/modules/profile/profile.schemas.ts#L4) | [Mermaid](02-activity/act-uc03.mmd) · [PlantUML](02-activity/act-uc03.puml) |
| 4 | UC-04 | Gửi tiểu sử và ảnh để duyệt | Hồ sơ | Sinh viên | Tạo phiên bản nội dung mới | `POST /api/media/upload-url`<br>`POST /api/media/finalize`<br>`PATCH /api/profile`<br>[profile.repository.ts:140](../../backend/src/modules/profile/profile.repository.ts#L140) | [Mermaid](02-activity/act-uc04.mmd) · [PlantUML](02-activity/act-uc04.puml) |
| 5 | UC-05 | Quản lý sở thích | Hồ sơ | Sinh viên | Chọn danh sách và ẩn từng mục | `GET /api/profile/interests`<br>`PUT /api/profile/interests`<br>[profile.service.ts:55](../../backend/src/modules/profile/profile.service.ts#L55) | [Mermaid](02-activity/act-uc05.mmd) · [PlantUML](02-activity/act-uc05.puml) |
| 6 | UC-06 | Khám phá hồ sơ | Ghép đôi | Sinh viên | Tìm người phù hợp theo tiêu chí và quyền hiển thị | `GET /api/discovery`<br>[discovery.queries.ts:36](../../backend/src/modules/discovery/discovery.queries.ts#L36) | [Mermaid](02-activity/act-uc06.mmd) · [PlantUML](02-activity/act-uc06.puml) |
| 7 | UC-07 | Đặt tiêu chí tìm kiếm | Hồ sơ | Sinh viên | Lưu bộ lọc áp dụng cho khám phá | `GET /api/discovery/criteria`<br>`PUT /api/discovery/criteria`<br>`PUT /api/profile/preferences`<br>[discovery.schemas.ts:8](../../backend/src/modules/discovery/discovery.schemas.ts#L8) | [Mermaid](02-activity/act-uc07.mmd) · [PlantUML](02-activity/act-uc07.puml) |
| 8 | UC-08 | Thích và ghép đôi | Ghép đôi | Sinh viên | Ghép hai hồ sơ thích nhau khi đủ điều kiện | `POST /api/interactions/:targetId/like`<br>`matching.worker.ts`<br>[matching.worker.ts:14](../../backend/src/modules/matching/matching.worker.ts#L14) | [Mermaid](02-activity/act-uc08.mmd) · [PlantUML](02-activity/act-uc08.puml) |
| 9 | UC-09 | Xem lượt thích và quản lý bỏ qua | Ghép đôi | Sinh viên | Xem hai chiều thích, bỏ qua hoặc hoàn tác | `GET /api/interactions/likes`<br>`GET /api/interactions/likes/received`<br>`GET /api/interactions/skips`<br>`POST /api/interactions/:targetId/skip`<br>`DELETE /api/interactions/:targetId/skip`<br>[interaction.router.ts:16](../../backend/src/modules/interaction/interaction.router.ts#L16) | [Mermaid](02-activity/act-uc09.mmd) · [PlantUML](02-activity/act-uc09.puml) |
| 10 | UC-10 | Quản lý cuộc trò chuyện | Trò chuyện | Sinh viên | Xem lịch sử, ẩn hoặc hiện lại phòng | `GET /api/chat`<br>`GET /api/chat/hidden`<br>`GET /api/chat/:conversationId`<br>`DELETE /api/chat/:conversationId`<br>`POST /api/chat/:conversationId/restore`<br>[chat.router.ts:13](../../backend/src/modules/chat/chat.router.ts#L13) | [Mermaid](02-activity/act-uc10.mmd) · [PlantUML](02-activity/act-uc10.puml) |
| 11 | UC-11 | Gửi, đọc và thu hồi tin | Trò chuyện | Sinh viên | Trao đổi tin và đồng bộ vị trí đọc | `GET /api/chat/:conversationId/messages`<br>`POST /api/chat/:conversationId/messages`<br>`PUT /api/chat/:conversationId/read`<br>`DELETE /api/chat/:conversationId/messages/:messageId`<br>[chat.service.ts:60](../../backend/src/modules/chat/chat.service.ts#L60) | [Mermaid](02-activity/act-uc11.mmd) · [PlantUML](02-activity/act-uc11.puml) |
| 12 | UC-12 | Quản lý thông báo | Trò chuyện | Sinh viên, Kiểm duyệt viên, Quản trị viên | Xem, đánh dấu đã đọc hoặc xóa khỏi hộp thư | `GET /api/notifications`<br>`GET /api/notifications/unread-count`<br>`PATCH /api/notifications/:id/read`<br>`PATCH /api/notifications/read-all`<br>`DELETE /api/notifications/:id`<br>[notification.router.ts:7](../../backend/src/modules/notification/notification.router.ts#L7) | [Mermaid](02-activity/act-uc12.mmd) · [PlantUML](02-activity/act-uc12.puml) |
| 13 | UC-13 | Chặn và bỏ chặn | Ghép đôi | Sinh viên | Ngăn tương tác theo cặp, giữ lịch sử | `GET /api/interactions/blocks`<br>`POST /api/interactions/:targetId/block`<br>`DELETE /api/interactions/:targetId/block`<br>[interaction.repository.ts:175](../../backend/src/modules/interaction/interaction.repository.ts#L175) | [Mermaid](02-activity/act-uc13.mmd) · [PlantUML](02-activity/act-uc13.puml) |
| 14 | UC-14 | Gửi báo cáo vi phạm | Trò chuyện | Sinh viên | Gửi lý do, ngữ cảnh và bằng chứng | `POST /api/reports`<br>[report.service.ts:66](../../backend/src/modules/report/report.service.ts#L66) | [Mermaid](02-activity/act-uc14.mmd) · [PlantUML](02-activity/act-uc14.puml) |
| 15 | UC-15 | Duyệt phiên bản hồ sơ | Quản trị & Kiểm duyệt | Kiểm duyệt viên, Quản trị viên | Nhận bản sửa, xét nội dung và ghi lý do | `POST /api/moderation/profiles/:id/claim`<br>`POST /api/moderation/profiles/:id/review`<br>[admin.moderation.ts:26](../../backend/src/modules/admin/admin.moderation.ts#L26) | [Mermaid](02-activity/act-uc15.mmd) · [PlantUML](02-activity/act-uc15.puml) |
| 16 | UC-16 | Xử lý báo cáo | Quản trị & Kiểm duyệt | Kiểm duyệt viên, Quản trị viên | Nhận đơn, xem chứng cứ và ra quyết định | `POST /api/reports/:reportId/claim`<br>`PATCH /api/reports/:reportId/status`<br>[report.repository.ts:161](../../backend/src/modules/report/report.repository.ts#L161) | [Mermaid](02-activity/act-uc16.mmd) · [PlantUML](02-activity/act-uc16.puml) |
| 17 | UC-17 | Hủy và kết nối lại | Ghép đôi | Sinh viên | Ngừng nhắn tin hoặc ghép lại bằng hai lượt thích mới | `POST /api/interactions/:targetId/unmatch`<br>`POST /api/interactions/:targetId/like`<br>[interaction.repository.ts:194](../../backend/src/modules/interaction/interaction.repository.ts#L194) | [Mermaid](02-activity/act-uc17.mmd) · [PlantUML](02-activity/act-uc17.puml) |
| 18 | UC-18 | Khôi phục mật khẩu | Tài khoản | Khách | Xác nhận mã khôi phục và đặt mật khẩu mới | `resetPasswordForEmail`<br>`verifyOtp`<br>`updateUser`<br>[PilotPasswordRecovery.tsx:95](../../frontend/src/pilot/PilotPasswordRecovery.tsx#L95) | [Mermaid](02-activity/act-uc18.mmd) · [PlantUML](02-activity/act-uc18.puml) |
| 19 | UC-19 | Quản lý tài khoản và phân công | Quản trị & Kiểm duyệt | Quản trị viên | Đổi quyền, phục hồi và giao vụ việc | `GET /api/admin/accounts`<br>`PUT /api/admin/accounts/:id/role`<br>`POST /api/admin/reports/:id/assign`<br>`POST /api/admin/profiles/:id/assign`<br>[admin.repository.ts:49](../../backend/src/modules/admin/admin.repository.ts#L49) | [Mermaid](02-activity/act-uc19.mmd) · [PlantUML](02-activity/act-uc19.puml) |
| 20 | UC-20 | Quản lý danh mục và cấu hình | Quản trị & Kiểm duyệt | Quản trị viên | Quản lý sở thích, quy tắc, AI và học kỳ | `GET /api/admin/interests`<br>`PUT /api/admin/settings`<br>`POST /api/admin/semesters`<br>[admin.router.ts:84](../../backend/src/modules/admin/admin.router.ts#L84) | [Mermaid](02-activity/act-uc20.mmd) · [PlantUML](02-activity/act-uc20.puml) |
| 21 | UC-21 | Xem thống kê và xuất CSV | Quản trị & Kiểm duyệt | Quản trị viên | Lọc và tải mười báo cáo tổng hợp | `GET /api/admin/analytics`<br>`GET /api/admin/analytics/export`<br>[admin.analytics.ts:12](../../backend/src/modules/admin/admin.analytics.ts#L12) | [Mermaid](02-activity/act-uc21.mmd) · [PlantUML](02-activity/act-uc21.puml) |
| 22 | UC-22 | Ngừng và kích hoạt lại tài khoản | Tài khoản | Sinh viên, Kiểm duyệt viên, Quản trị viên | Tự ngừng sử dụng hoặc xác thực lại để trở về | `POST /api/account/deactivate`<br>`POST /api/account/reactivate`<br>[account.router.ts:21](../../backend/src/modules/account/account.router.ts#L21) | [Mermaid](02-activity/act-uc22.mmd) · [PlantUML](02-activity/act-uc22.puml) |

## Mô hình và dữ liệu

| Vị trí | Nội dung | Nguồn |
| --- | --- | --- |
| 3.4.1 | Mô hình miền | [Mermaid](03-domain-model/domain-model.mmd) · [PlantUML](03-domain-model/domain-model.puml) |
| 3.4.2 | 40 bảng và các FK nội bộ | [Mermaid](04-erd/erd-full-40-tables.mmd) · [PlantUML](04-erd/erd-full-40-tables.puml) |
| Slide 9 | 8 bảng lõi | [Mermaid](04-erd/erd-slide9-8-tables.mmd) · [PlantUML](04-erd/erd-slide9-8-tables.puml) |

ERD hiển thị các cột khóa và một số thuộc tính nhận diện. [Từ điển](../database/DATABASE-SCHEMA.md#31-table-and-column-descriptions) ghi đầy đủ kiểu, NULL, DEFAULT, CHECK và chỉ mục. Bản đầy đủ có 57 FK nội bộ. `students.id` còn tham chiếu `auth.users.id` ngoài phạm vi. Mermaid dùng xanh lam cho `public`, xanh lục cho `student_private`, vàng cho bốn bảng cũ. PlantUML dùng hai khung schema.

Các cột PK cùng bảng hợp thành một khóa. UK có cùng ký hiệu U1 hoặc U2 trong một bảng là duy nhất theo tổ hợp. `U mở` áp dụng cho bộ `(reporter_id, reported_student_id, context_fingerprint)` khi trạng thái thuộc `CHO_DUYET`, `DANG_XU_LY`. Dấu tròn chỉ đầu tùy chọn. Nét liền biểu thị FK nằm trong PK, nét đứt biểu thị FK khác. `ai_moderation_results.target_id` không có FK.

## Nguồn đối chiếu

[Kiến trúc](../architecture.md#modules) · [Vòng đời kết nối](../matching-lifecycle.md) · [Socket.IO](../realtime-socket-events.md#event-summary) · [Điều kiện tham gia](../pilot-uit.md#control-admissions) · [Router gốc](../../backend/src/app/app.ts#L119) · [RBAC](../../backend/src/shared/middleware/rbac.ts#L5).
