# Dữ kiện kỹ thuật cho báo cáo của Hiển

[Danh mục 22 UC](README.md) · [Lược đồ vật lý](../database/DATABASE-SCHEMA.md) · [Slide 9](04-erd/erd-slide9-8-tables.mmd)

Tài liệu đối chiếu SQL và TypeScript tại `1388e8b`. Phần Redis và gửi báo cáo đã cập nhật theo mã nguồn ngày 29/12/2026. Số mục, tên UC, mã FR và mức ưu tiên là quy ước trình bày. [API.md](../API.md#authentication) liệt kê tuyến theo tính năng, không đánh số FR hoặc UC. Chưa xác minh cấu hình trên máy chủ triển khai.

## 2.4 · Dữ liệu, phân quyền và sự kiện

- **PostgreSQL trên Supabase** lưu dữ liệu ứng dụng. [23 migration](../database/DATABASE-SCHEMA.md#2-diễn-biến-số-bảng) tạo trạng thái cuối gồm 17 bảng `public` và 23 bảng `student_private`. [Prisma](../../backend/prisma/schema.prisma#L89) ánh xạ 17 bảng public. Backend dùng cả Prisma Client và SQL tham số hóa, ví dụ [phân công](../../backend/src/modules/admin/admin.repository.ts#L49). `auth.users` do Auth quản lý, bucket riêng `media-content` thuộc Storage. Cả hai nằm ngoài 40 bảng.
- [Đăng ký](../../backend/supabase/migrations/20261218000100_open_edu_signup_privacy.sql#L14) nhận email có miền kết thúc bằng `.edu.vn`. Trigger gọi `validate_auth_user_signup` để kiểm tra tên 2–80 ký tự và ngày sinh tự khai hợp lệ, đủ 18 tuổi theo giờ Việt Nam. [OTP email 6 chữ số](../pilot-uit.md#control-admissions) được xác nhận qua [verifyOtp](../../frontend/src/pilot/PilotAuth.tsx#L63). Ô nhập đăng ký cho phép 6–10 ký tự. Không đối chiếu MSSV, roster hoặc thư mời.
- **RLS** bật trên 17/17 bảng public và 22/23 bảng riêng. `student_private.ai_moderation_results` là ngoại lệ trong [DDL AI](../../backend/supabase/migrations/20261212000100_ai_moderation.sql#L1). Không có policy trên schema riêng. Schema này đã thu hồi quyền của `PUBLIC`, `anon`, `authenticated`. Trên public, `user_roles`, `reports`, `report_evidences` và `report_histories` không có policy. Các policy dưới đây thuộc `authenticated`, không tự cấp đặc quyền SQL. Xem [biểu thức USING, WITH CHECK và REVOKE](../database/DATABASE-SCHEMA.md#rls).
- **Redis chuyển tiếp sự kiện Socket.IO và lưu bộ đếm giới hạn yêu cầu.** Khi khởi động, [máy chủ](../../backend/src/shared/realtime/realtime.server.ts) kết nối hai đầu gửi và nhận qua `createAdapter`. Các tiến trình dùng chung [bộ đếm trên Redis](../../backend/src/shared/middleware/rate-limit.ts). Trong mỗi khoảng 60 giây, API cho phép tối đa 600 yêu cầu mỗi IP, 240 yêu cầu mỗi tài khoản đã xác thực và 5 lần gửi báo cáo mỗi tài khoản. Khi vượt giới hạn, API trả 429 kèm số giây cần chờ trong `Retry-After`.
- Hàng đợi ghép đôi ở PostgreSQL, bảng `match_work`. Tin nhắn ghi qua REST. [Sáu sự kiện tạm thời](../realtime-socket-events.md#event-summary) gồm ba sự kiện chat, hai sự kiện ghép đôi và `interaction.like.received`. Khi kết nối lại, ứng dụng đọc REST để đồng bộ.

### Danh sách 22 policy ở public

| Bảng | Lệnh và tên policy |
| --- | --- |
| `blocks` | SELECT · `blocks_read_blocker` |
| `conversation_reads` | SELECT · `conversation_reads_read_self` |
| `conversations` | SELECT · `conversations_read_participant` |
| `interactions` | SELECT · `interactions_read_actor` |
| `interests` | SELECT · `interests_read_active` |
| `matches` | SELECT · `matches_read_participant` |
| `messages` | SELECT · `messages_read_participant` |
| `notification_recipients` | SELECT · `notification_recipients_select_own`<br>UPDATE · `notification_recipients_update_own` |
| `notifications` | SELECT · `notifications_select_recipients_only` |
| `profile_interests` | DELETE · `profile_interests_delete_self`<br>INSERT · `profile_interests_insert_self`<br>SELECT · `profile_interests_read`<br>UPDATE · `profile_interests_update_self` |
| `profiles` | INSERT · `profiles_insert_self`<br>SELECT · `profiles_read`<br>UPDATE · `profiles_update_self` |
| `search_preferences` | DELETE · `search_preferences_delete_self`<br>INSERT · `search_preferences_insert_self`<br>SELECT · `search_preferences_self`<br>UPDATE · `search_preferences_update_self` |
| `students` | SELECT · `students_read_self` |

## 3.1.3.2 · Bảng 3.3 — Duyệt hồ sơ

1. Sinh viên gửi `PATCH /api/profile`. [Repository hồ sơ](../../backend/src/modules/profile/profile.repository.ts#L140) khóa tài khoản. Ảnh phải thuộc người gửi, đã hoàn tất và chưa bị ẩn. Gửi lại cùng bản chờ giữ phân công hiện có. Nội dung thay đổi làm bản chờ cũ thành `REJECTED` với lý do `Superseded by a newer submission.` và tạo `profile_revisions` mới có `version = max(version) + 1`, `PENDING`.
2. [Worker AI](../../backend/src/modules/ai-moderation/ai-moderation.worker.ts#L12) lấy bản có cả hai trạng thái chờ, chưa giao, đến hạn thử lại. [Dịch vụ](../../backend/src/modules/ai-moderation/ai-moderation.service.ts#L138) có nhánh bỏ qua khi tắt. Khi phân tích, dịch vụ lưu lần chạy `COMPLETED` hoặc `FAILED` vào `ai_moderation_results` và cập nhật trường AI của phiên bản. Mock chỉ gợi ý. Nhà cung cấp có quyền tự quyết chỉ được duyệt hoặc từ chối khi bản vẫn chờ, chưa giao, đúng nhãn và bật tùy chọn tương ứng [dòng 273–352](../../backend/src/modules/ai-moderation/ai-moderation.service.ts#L273).
3. [Hàng đợi](../../backend/src/modules/admin/admin.moderation.ts#L26) loại bản của chính người duyệt, ưu tiên `REVIEW`, tiếp theo điểm rủi ro giảm dần, thời gian tạo và mã. Chưa nhận thì `bio`, `avatarAssetId`, `aiSummary` bị che. Nhận xử lý bằng claim hoặc nhận phân công từ ADMIN. Claim khóa dòng, ghi `assigned_to` và `PROFILE_CLAIMED`.
4. Người được giao xem nội dung, gửi `version`, `decision` và lý do bắt buộc cho cả hai kết quả. [Giao dịch duyệt](../../backend/src/modules/admin/admin.moderation.ts#L73) kiểm tra lại quyền, chủ sở hữu, người phụ trách, trạng thái và phiên bản. Ghi `reviewed_by`, `reviewed_at`, `reason` và audit `PROFILE_REVIEWED`.
5. `APPROVED` cập nhật `profile_settings.approved_revision_id` và `profiles.bio`. Việc xuất hiện ở khám phá còn phụ thuộc [is_profile_published](../../backend/supabase/migrations/20261218000100_open_edu_signup_privacy.sql#L60). `REJECTED` giữ bản công khai trước đó nếu có. Chủ hồ sơ xem lý do ở bản sửa và có thể gửi phiên bản mới.

## 3.1.3.5 · Bảng 3.6 — Báo cáo và xử lý

1. `POST /api/reports` yêu cầu xác thực và trả 201 khi tạo đơn. [Schema](../../backend/src/modules/report/report.schemas.ts) nhận `reportedStudentId`, một trong `QUAY_ROI`, `NOI_DUNG_KHONG_PHU_HOP`, `LUA_DAO`, `GIA_MAO`, `SPAM`, `KHAC`, ghi chú tùy chọn 1–2.000 ký tự, ngữ cảnh và tối đa 5 URL HTTPS. Nếu bỏ ngữ cảnh, API hiểu là báo cáo hồ sơ (`PROFILE`). Với `PROFILE`, chỉ được bỏ trống `context.id` hoặc gửi đúng `reportedStudentId`. ID khác bị từ chối với mã 422. [Service](../../backend/src/modules/report/report.service.ts) chuẩn hóa hai cách gửi thành cùng một ngữ cảnh. Tự báo cáo hoặc trùng đơn đang mở trả 409. Khi gửi đồng thời, [chỉ mục duy nhất](../../backend/supabase/migrations/20261115010000_reports.sql#L74) chặn đơn trùng và lỗi `P2002` được đổi sang 409.
2. [Giao dịch tạo](../../backend/src/modules/report/report.repository.ts) ghi `public.reports` ở `CHO_DUYET`, các URL có vị trí vào `public.report_evidences` và JSON bất biến vào `student_private.report_snapshots`. `PROFILE` chụp tên hiển thị cùng phiên bản đã duyệt nếu có. Ba ngữ cảnh còn lại bắt buộc có ID. `CONVERSATION` phải là cuộc trò chuyện giữa hai bên. `MESSAGE` phải do người bị báo cáo gửi trong cuộc trò chuyện đó. `IMAGE` phải thuộc họ và đang được dùng ở bản duyệt, chưa bị ẩn. Đối tượng hoặc nội dung không hợp lệ trả 404. Có thể báo cáo riêng từng tin nhắn khác nhau. Sau khi tạo có sự kiện `report.submitted`.
3. [Danh sách chưa giao](../../backend/src/modules/report/report.service.ts#L131) chỉ có mã, loại lý do, trạng thái và hai mốc thời gian. Người không liên quan nhận xử lý, hoặc ADMIN giao việc. [Claim](../../backend/src/modules/report/report.repository.ts#L161) khóa đơn, ghi `report_assignments` và audit `REPORT_CLAIMED`. Claim không tự đổi trạng thái. Người phụ trách mới được xem chứng cứ, lịch sử và snapshot.
4. [PATCH quyết định](../../backend/src/modules/report/report.schemas.ts#L55) gửi `version` bằng đúng `updatedAt` ISO trước đó. `DANG_XU_LY` là trạng thái trung gian. `BAC_BO` là bác bỏ, không kèm `moderationAction`. `DA_XU_LY` bắt buộc có `decision` và đúng một trong năm giá trị dưới đây. UI yêu cầu lý do cả khi bác bỏ.

| Hướng xử lý | Giá trị API | Kết quả trong giao dịch |
| --- | --- | --- |
| Đóng đơn | `CLOSE` | Kết thúc đã xử lý, không tạo chế tài. Khác với trạng thái bác bỏ `BAC_BO`. |
| Cảnh cáo | `WARN` | Ghi cảnh cáo, không đổi trạng thái tài khoản. |
| Ẩn nội dung | `HIDE_CONTENT` | Tin nhắn thành `DA_XOA`, xóa body và ghi thời điểm. Ảnh đặt `media_assets.moderation_hidden`. Hồ sơ đặt `profile_settings.moderation_hidden`. Ngữ cảnh không hỗ trợ trả 422. |
| Tạm khóa | `SUSPEND` | Đặt `TAM_KHOA`, yêu cầu `endsAt` trong tương lai. Không hạ mức cấm vĩnh viễn. |
| Khóa hẳn | `BAN` | Đặt `KHOA_VINH_VIEN`, không kèm ngày hết hạn. |

[Giao dịch ra quyết định](../../backend/src/modules/report/report.repository.ts#L182) khóa đơn và kiểm tra lại phân công, trạng thái, phiên bản. Bốn biện pháp ngoài `CLOSE` chỉ áp dụng cho `USER`, ghi `account_sanctions` và thông báo `BAO_CAO_CAP_NHAT` cho đối tượng. Mỗi lần cập nhật thành công đều ghi `report_histories` và `audit_events` với `REPORT_REVIEWED`. Sau đó [service phát report.reviewed](../../backend/src/modules/report/report.service.ts#L208). Lỗi gửi sự kiện sau giao dịch không hoàn tác quyết định.

## 3.2.1 · Yêu cầu chức năng của nhân sự

Quy ước cho báo cáo có **17 FR phía người dùng** nếu tính mỗi UC ngoài nhóm quản trị là một FR, gồm cả khách và chức năng dùng chung. Theo thứ tự `UC-01` đến `UC-14`, `UC-17`, `UC-18`, `UC-22`, gán lần lượt `FR-SV-01` đến `FR-SV-17`. Đây là phép đếm từ [bảng UC](README.md), chưa xác minh số FR trong bản thảo riêng. Hai tiền tố dưới đây tách biệt với FR sinh viên. Ưu tiên là đề xuất biên tập.

[Router gốc](../../backend/src/app/app.ts#L119) gắn đúng ba tiền tố `/api/moderation`, `/api/reports` và `/api/admin`. [admin.router.ts:146](../../backend/src/modules/admin/admin.router.ts#L146) và [report.router.ts:9](../../backend/src/modules/report/report.router.ts#L9) cho phép cả MODERATOR và ADMIN kiểm duyệt. [admin.router.ts:36](../../backend/src/modules/admin/admin.router.ts#L36) giới hạn tuyến quản trị cho ADMIN.

### Bảng 3.8 · Kiểm duyệt viên

| Mã | Mục tiêu | Ưu tiên | HTTP và đường dẫn |
| --- | --- | --- | --- |
| `FR-MOD-01` | Lọc hàng đợi hồ sơ | Cao | `GET /api/moderation/profiles` |
| `FR-MOD-02` | Nhận xử lý bản sửa | Cao | `POST /api/moderation/profiles/:id/claim` |
| `FR-MOD-03` | Xem bản được giao | Cao | `GET /api/moderation/profiles/:id` |
| `FR-MOD-04` | Duyệt hoặc từ chối có lý do | Cao | `POST /api/moderation/profiles/:id/review` |
| `FR-MOD-05` | Lọc báo cáo | Cao | `GET /api/reports` |
| `FR-MOD-06` | Nhận xử lý báo cáo | Cao | `POST /api/reports/:reportId/claim` |
| `FR-MOD-07` | Xem chứng cứ và lịch sử | Cao | `GET /api/reports/:reportId` |
| `FR-MOD-08` | Cập nhật tiến độ hoặc quyết định | Cao | `PATCH /api/reports/:reportId/status` |

### Bảng 3.9 · Quản trị viên

| Mã | Mục tiêu | Ưu tiên | HTTP và đường dẫn |
| --- | --- | --- | --- |
| `FR-ADM-01` | Giao báo cáo cho nhân sự | Cao | `POST /api/admin/reports/:id/assign` |
| `FR-ADM-02` | Giao phiên bản hồ sơ | Cao | `POST /api/admin/profiles/:id/assign` |
| `FR-ADM-03` | Tra cứu tài khoản | Cao | `GET /api/admin/accounts` |
| `FR-ADM-04` | Thay đổi vai trò | Cao | `PUT /api/admin/accounts/:id/role` |
| `FR-ADM-05` | Mở lại tài khoản bị chế tài | Cao | `POST /api/admin/accounts/:id/restore` |
| `FR-ADM-06` | Hiện lại hồ sơ bị ẩn | Cao | `POST /api/admin/accounts/:id/restore-profile` |
| `FR-ADM-07` | Đọc danh mục và nhóm | Trung bình | `GET /api/admin/interests` |
| `FR-ADM-08` | Thêm hoặc sửa sở thích | Trung bình | `POST /api/admin/interests`<br>`PATCH /api/admin/interests/:id` |
| `FR-ADM-09` | Thêm hoặc sửa nhóm | Trung bình | `POST /api/admin/interest-groups`<br>`PATCH /api/admin/interest-groups/:id` |
| `FR-ADM-10` | Đọc và lưu cấu hình có phiên bản | Cao | `GET /api/admin/settings`<br>`PUT /api/admin/settings` |
| `FR-ADM-11` | Liệt kê và thêm học kỳ | Trung bình | `GET /api/admin/semesters`<br>`POST /api/admin/semesters` |
| `FR-ADM-12` | Xem mười báo cáo | Cao | `GET /api/admin/analytics` |
| `FR-ADM-13` | Tải CSV theo bộ lọc | Trung bình | `GET /api/admin/analytics/export` |

Ngoài hai bảng này, [user.router.ts:23–54](../../backend/src/modules/user/user.router.ts#L23) có `GET /api/users/pilot/operations` cho cả hai vai trò và `PUT /api/users/:userId/role`, `POST /api/users/:userId/restore-account` cho ADMIN. Đây là các tuyến riêng của module user.

## 3.3.2 · Đặc tả năm UC quản trị

**Điều kiện và lỗi chung.** Mỗi tuyến yêu cầu phiên hợp lệ, tài khoản đủ điều kiện và vai trò được [RBAC](../../backend/src/shared/middleware/rbac.ts#L5) cho phép. [Middleware xác thực](../../backend/src/shared/middleware/authenticate.ts#L43) trả 401 khi thiếu hoặc sai thông tin xác thực, gồm `Missing or invalid Authorization header.`, `Bearer token cannot be empty.`, `Invalid or expired token.`. Tài khoản không đủ điều kiện trả 403 `Account is not eligible for the UIT pilot.`. Sai vai trò trả 403 `You do not have permission to access this resource.`. [assertOperator](../../backend/src/modules/admin/admin.repository.ts#L15) kiểm tra lại vai trò và trạng thái trong các giao dịch ghi, trả 403 `Permission is no longer available.` nếu mất quyền.

[Trình xử lý lỗi](../../backend/src/app/app.ts#L140) trả 422 `Validation Error` kèm `issues` cho lỗi Zod và 500 `Internal Server Error` cho lỗi ngoài dự kiến. `AppError.code` là [trường tùy chọn](../../backend/src/shared/errors/AppError.ts#L2). Các lệnh ném lỗi trong năm UC dưới đây chỉ truyền HTTP status và thông báo. JSON không có mã `code` riêng trong các trường hợp này. `STAFF_NOT_ALLOWED` thuộc middleware `requireStudent` trên tuyến hẹn hò.

### UC-15 · Duyệt phiên bản hồ sơ

- **Tác nhân và tiền điều kiện.** MODERATOR hoặc ADMIN, không phải chủ bản sửa. Có bản `PENDING` để nhận hoặc đã nhận xử lý. AI hỗ trợ phân loại.
- **Luồng chính.** (1) Lọc `unassigned`. (2) Claim, chuyển sang `mine`. (3) Xem tiểu sử, ảnh và nhãn. (4) Gửi `APPROVED` với `version` nguyên dương và `reason` đã cắt khoảng trắng dài 1–2.000 ký tự. (5) Khóa và kiểm tra lại, lưu quyết định theo Bảng 3.3, trả 200.
- **Thay thế và hậu điều kiện.** ADMIN có thể phân công trước. Nhận lại bản đang do mình phụ trách vẫn được phép nếu còn chờ. `REJECTED` lưu lý do và giữ bản đã duyệt. Bản được chấp thuận trở thành nguồn công khai khi đủ điều kiện. Cả hai ghi audit. Sau 409 cần tải lại hàng đợi. [Schema và phân trang](../../backend/src/modules/admin/admin.schemas.ts#L56).

| HTTP | Trường `error` nguyên văn | Nguồn |
| --- | --- | --- |
| 404 | `Revision not found.` | [admin.moderation.ts:54](../../backend/src/modules/admin/admin.moderation.ts#L54) |
| 403 | `Cannot review your own profile.` | [admin.moderation.ts:55](../../backend/src/modules/admin/admin.moderation.ts#L55) |
| 409 | `Revision is no longer available to claim.` | [admin.moderation.ts:57](../../backend/src/modules/admin/admin.moderation.ts#L57) |
| 404 | `Assigned revision not found.` | [admin.moderation.ts:70](../../backend/src/modules/admin/admin.moderation.ts#L70) |
| 403 | `Only the assigned reviewer can review this profile.` | [admin.moderation.ts:88](../../backend/src/modules/admin/admin.moderation.ts#L88) |
| 409 | `Revision changed; reload before reviewing.` | [admin.moderation.ts:90](../../backend/src/modules/admin/admin.moderation.ts#L90) |

### UC-16 · Xử lý báo cáo

- **Tác nhân và tiền điều kiện.** MODERATOR hoặc ADMIN, độc lập với cả hai bên. Đơn `CHO_DUYET` hoặc `DANG_XU_LY`. Người ra quyết định phải đang được giao đơn.
- **Luồng chính.** (1) Chọn hàng đợi. (2) Nhận xử lý hoặc được ADMIN giao. (3) Xem đơn, bằng chứng và snapshot. (4) Gửi PATCH với `updatedAt` cũ làm `version`, quyết định và một trong năm biện pháp ở Bảng 3.6. (5) Khóa, kiểm tra lại và lưu trong một giao dịch, trả 200.
- **Thay thế và hậu điều kiện.** Có thể bắt đầu xử lý một lần hoặc bác bỏ. Lịch sử và audit luôn phản ánh lần đổi trạng thái thành công. Khi khóa hoặc cấm, [controller](../../backend/src/modules/report/report.controller.ts#L61) yêu cầu ngắt socket. Khi người khác đã nhận, không được xem chứng cứ. GET chi tiết kiểm tra phân công trước khi trả dữ liệu, nên có thể trả 403 cả khi không tìm được phân công.

| HTTP | Trường `error` nguyên văn | Nguồn |
| --- | --- | --- |
| 403 | `Claim this report before accessing its evidence.` | [report.repository.ts:148](../../backend/src/modules/report/report.repository.ts#L148) |
| 404 | `Report not found.` | [report.repository.ts:167](../../backend/src/modules/report/report.repository.ts#L167) |
| 403 | `Cannot review a report involving yourself.` | [report.repository.ts:169](../../backend/src/modules/report/report.repository.ts#L169) |
| 409 | `Report already reviewed.` | [report.repository.ts:171](../../backend/src/modules/report/report.repository.ts#L171) |
| 409 | `Another reviewer already claimed this report.` | [report.repository.ts:176](../../backend/src/modules/report/report.repository.ts#L176) |
| 403 | `Only the assigned, unrelated reviewer can decide this report.` | [report.repository.ts:203](../../backend/src/modules/report/report.repository.ts#L203) |
| 409 | `Staff accounts require administrative role review first.` | [report.repository.ts:218](../../backend/src/modules/report/report.repository.ts#L218) |
| 422 | `Suspension requires a future expiration.` | [report.repository.ts:221](../../backend/src/modules/report/report.repository.ts#L221) |
| 409 | `A permanent ban cannot be replaced by suspension.` | [report.repository.ts:223](../../backend/src/modules/report/report.repository.ts#L223) |
| 422 | `The report has no valid image to hide.` | [report.repository.ts:241](../../backend/src/modules/report/report.repository.ts#L241) |
| 422 | `The reported image is no longer available.` | [report.repository.ts:243](../../backend/src/modules/report/report.repository.ts#L243) |
| 422 | `This report context has no content that can be hidden.` | [report.repository.ts:246](../../backend/src/modules/report/report.repository.ts#L246) |
| 409 | `Only active reports can be reviewed.` | [report.service.ts:167](../../backend/src/modules/report/report.service.ts#L167) |
| 409 | `The report is already being processed.` | [report.service.ts:170](../../backend/src/modules/report/report.service.ts#L170) |
| 409 | `The report changed before it was reviewed.` | [report.service.ts:174](../../backend/src/modules/report/report.service.ts#L174) |

### UC-19 · Quản lý tài khoản và phân công

- **Tác nhân và tiền điều kiện.** Chỉ ADMIN. Người nhận xử lý có thể là MODERATOR hoặc ADMIN đủ điều kiện. [Đầu vào](../../backend/src/modules/admin/admin.schemas.ts#L15) gồm lý do 1–2.000 ký tự khi thay đổi và UUID đích hợp lệ.
- **Luồng chính.** (1) Tra cứu tài khoản. (2) Chọn `USER`, `MODERATOR` hoặc `ADMIN` và nhập lý do. (3) [Khóa thay đổi vai trò](../../backend/src/modules/admin/admin.repository.ts#L124), kiểm tra lại ADMIN và bảo vệ quản trị viên hoạt động cuối cùng. (4) Ghi `user_roles` và `ROLE_CHANGED`, ngắt socket của đích sau commit.
- **Thay thế và hậu điều kiện.** [Phân công](../../backend/src/modules/admin/admin.repository.ts#L49) kiểm tra cả người giao và người nhận không liên quan vụ việc, khóa dòng và cập nhật `report_assignments` hoặc `assigned_to`. ADMIN có thể giao lại việc đang mở. Ghi `REPORT_ASSIGNED` hoặc `PROFILE_ASSIGNED`. Khôi phục tài khoản đưa về `HOAT_DONG`, thu hồi `SUSPEND` và `BAN` còn hiệu lực, không gỡ tự ngừng. Hiện lại hồ sơ gỡ cờ ẩn hồ sơ, không khôi phục nội dung tin đã xóa. Các thao tác thành công trả 200 và có audit.

| HTTP | Trường `error` nguyên văn | Nguồn |
| --- | --- | --- |
| 404 | `Report not found.` | [admin.repository.ts:63](../../backend/src/modules/admin/admin.repository.ts#L63) |
| 403 | `Cannot assign a report involving the operator or reviewer.` | [admin.repository.ts:70](../../backend/src/modules/admin/admin.repository.ts#L70) |
| 409 | `Report already reviewed.` | [admin.repository.ts:72](../../backend/src/modules/admin/admin.repository.ts#L72) |
| 404 | `Revision not found.` | [admin.repository.ts:84](../../backend/src/modules/admin/admin.repository.ts#L84) |
| 403 | `Cannot assign your own profile or assign the owner.` | [admin.repository.ts:86](../../backend/src/modules/admin/admin.repository.ts#L86) |
| 409 | `Revision already reviewed.` | [admin.repository.ts:87](../../backend/src/modules/admin/admin.repository.ts#L87) |
| 404 | `Account not found.` | [admin.repository.ts:132](../../backend/src/modules/admin/admin.repository.ts#L132) |
| 409 | `The last active administrator cannot be demoted.` | [admin.repository.ts:138](../../backend/src/modules/admin/admin.repository.ts#L138) |
| 409 | `Account is not suspended or banned.` | [admin.repository.ts:156](../../backend/src/modules/admin/admin.repository.ts#L156) |
| 403 | `Cannot restore your own moderated profile.` | [admin.repository.ts:165](../../backend/src/modules/admin/admin.repository.ts#L165) |
| 409 | `Profile is not hidden by moderation.` | [admin.repository.ts:169](../../backend/src/modules/admin/admin.repository.ts#L169) |

### UC-20 · Quản lý danh mục, cấu hình và học kỳ

- **Tác nhân và tiền điều kiện.** Chỉ ADMIN. Đã tải danh mục hoặc cấu hình mới nhất. Không có bước nhận xử lý.
- **Luồng chính.** (1) Đọc cấu hình. (2) Sửa quy tắc và thiết lập AI. (3) Gửi PUT kèm `version` hiện có. (4) [Cập nhật có điều kiện](../../backend/src/modules/admin/admin.repository.ts#L230) tăng phiên bản một đơn vị, ghi `SETTINGS_CHANGED` và trả 200. Nếu xung đột, tải lại trước khi lưu.
- **Thay thế và hậu điều kiện.** Thêm nhóm, sở thích hoặc học kỳ trả 201. Sửa nhóm hoặc sở thích bằng PATCH trả 200. Chỉ gán nhóm đang hoạt động. Tên dài 1–200 ký tự, PATCH phải có trường thay đổi. Học kỳ cần ngày ISO kết thúc sau ngày bắt đầu. Ghi audit khi thành công. [Quy tắc kiểm tra](../../backend/src/modules/admin/admin.schemas.ts#L29) và [repository](../../backend/src/modules/admin/admin.repository.ts#L175).

| HTTP | Trường `error` nguyên văn | Nguồn |
| --- | --- | --- |
| 404 | `Interest group not found.` | [admin.repository.ts:198](../../backend/src/modules/admin/admin.repository.ts#L198) |
| 422 | `Active group not found.` | [admin.repository.ts:214](../../backend/src/modules/admin/admin.repository.ts#L214) |
| 404 | `Interest not found.` | [admin.repository.ts:223](../../backend/src/modules/admin/admin.repository.ts#L223) |
| 409 | `Settings changed; reload before saving.` | [admin.repository.ts:242](../../backend/src/modules/admin/admin.repository.ts#L242) |

### UC-21 · Xem thống kê và xuất CSV

- **Tác nhân và tiền điều kiện.** Chỉ ADMIN. Bộ lọc hợp lệ, học kỳ tồn tại nếu được chọn. Không có bước nhận xử lý.
- **Luồng chính.** (1) Áp dụng bộ lọc. (2) Tính giao với học kỳ. (3) Đọc tổng quan, mười báo cáo và mốc dữ liệu trong giao dịch `RepeatableRead`. (4) Trả 200 và hiển thị theo mục 4.17.
- **Thay thế và hậu điều kiện.** GET xuất chạy lại truy vấn với cùng bộ lọc, trả 200 CSV. Không thay đổi dữ liệu. Kết quả rỗng là trạng thái hợp lệ. `from > to` hoặc UUID sai trả 422 `Validation Error`. [Schema lọc](../../backend/src/modules/admin/admin.schemas.ts#L67).

| HTTP | Trường `error` nguyên văn | Nguồn |
| --- | --- | --- |
| 404 | `Semester not found.` | [admin.analytics.ts:21](../../backend/src/modules/admin/admin.analytics.ts#L21) |

## 3.4.3 · Từ điển dữ liệu vận hành

Cả tám bảng thuộc `student_private`. Đối chiếu [pilot_admission](../../backend/supabase/migrations/20261129000200_pilot_admission.sql#L13), [core_identity_profiles](../../backend/supabase/migrations/20261203000100_core_identity_profiles.sql#L2), [admin_operations](../../backend/supabase/migrations/20261203000200_admin_operations.sql#L1) và [open_edu_signup_privacy](../../backend/supabase/migrations/20261218000100_open_edu_signup_privacy.sql#L104). Kiểu, mặc định và ràng buộc dưới đây theo catalog PostgreSQL sau 23 migration. Dấu — nghĩa là không khai báo DEFAULT. PK bao hàm UNIQUE và NOT NULL. FK thiếu hành vi cập nhật hoặc xóa dùng NO ACTION. Các khóa và chỉ mục duy nhất có điều kiện được ghi ngay sau từng bảng.

### 1. `student_private.report_assignments`

Phân công hiện hành, tối đa một dòng mỗi báo cáo.

| Cột | Kiểu PostgreSQL | Tính bắt buộc | DEFAULT / tự sinh | Ý nghĩa |
| --- | --- | --- | --- | --- |
| `report_id` | `uuid` | NOT NULL | — | Đơn được giao |
| `reviewer_id` | `uuid` | NOT NULL | — | Người đang phụ trách |
| `assigned_by` | `uuid` | NOT NULL | — | Người phân công hoặc tự nhận |
| `assigned_at` | `timestamp with time zone` | NOT NULL | `now()` | Thời điểm nhận hoặc giao lại |

- `PRIMARY KEY (report_id)`
- `FOREIGN KEY (assigned_by) REFERENCES public.students(id)`
- `FOREIGN KEY (report_id) REFERENCES public.reports(id)`
- `FOREIGN KEY (reviewer_id) REFERENCES public.students(id)`

### 2. `student_private.report_snapshots`

Ảnh chụp ngữ cảnh của đơn. Trigger immutable_report_snapshot chặn UPDATE và DELETE.

| Cột | Kiểu PostgreSQL | Tính bắt buộc | DEFAULT / tự sinh | Ý nghĩa |
| --- | --- | --- | --- | --- |
| `report_id` | `uuid` | NOT NULL | — | Đơn gốc |
| `content` | `jsonb` | NOT NULL | — | Dữ liệu ngữ cảnh tại lúc lập đơn |
| `created_at` | `timestamp with time zone` | NOT NULL | `now()` | Thời điểm chụp |

- `PRIMARY KEY (report_id)`
- `FOREIGN KEY (report_id) REFERENCES public.reports(id)`

### 3. `student_private.semesters`

Khoảng ngày dùng cho báo cáo theo học kỳ.

| Cột | Kiểu PostgreSQL | Tính bắt buộc | DEFAULT / tự sinh | Ý nghĩa |
| --- | --- | --- | --- | --- |
| `id` | `uuid` | NOT NULL | `gen_random_uuid()` | Mã học kỳ |
| `name` | `text` | NOT NULL | — | Tên học kỳ |
| `starts_on` | `date` | NOT NULL | — | Ngày đầu |
| `ends_on` | `date` | NOT NULL | — | Ngày cuối |

- `UNIQUE (name)`
- `PRIMARY KEY (id)`
- `CHECK ((ends_on > starts_on))`

### 4. `student_private.activity_events`

Nhật ký phục vụ thống kê. Trigger immutable_activity chặn sửa và xóa.

| Cột | Kiểu PostgreSQL | Tính bắt buộc | DEFAULT / tự sinh | Ý nghĩa |
| --- | --- | --- | --- | --- |
| `id` | `bigint` | NOT NULL | `GENERATED ALWAYS AS IDENTITY` | Số thứ tự sinh tự động |
| `student_id` | `uuid` | NULL | — | Tài khoản phát sinh sự kiện |
| `kind` | `text` | NOT NULL | — | Loại sự kiện |
| `resource_id` | `text` | NOT NULL | — | Tham chiếu tài nguyên hoặc UUID ngẫu nhiên |
| `occurrence_key` | `text` | NOT NULL | `(txid_current())::text` | Mã giao dịch dạng chuỗi theo mặc định |
| `faculty` | `text` | NULL | — | Khoa lúc ghi |
| `class_name` | `text` | NULL | — | Lớp cũ, hiện để NULL |
| `cohort` | `text` | NULL | — | Khóa học lúc ghi |
| `account_status` | `text` | NULL | — | Trạng thái tài khoản lúc ghi |
| `interests` | `jsonb` | NOT NULL | `'[]'::jsonb` | Sở thích và nhóm tại lúc ghi |
| `occurred_at` | `timestamp with time zone` | NOT NULL | `clock_timestamp()` | Thời điểm phát sinh |

- `PRIMARY KEY (id)`
- `FOREIGN KEY (student_id) REFERENCES public.students(id)`

**Giới hạn riêng tư.** [record_activity](../../backend/supabase/migrations/20261218000100_open_edu_signup_privacy.sql#L107) thay `resource_id` bằng `gen_random_uuid()::text` độc lập mỗi dòng cho `LIKE`, `FIRST_MATCH`, `REMATCH`, `CONVERSATION` và `MESSAGE`. Dữ liệu cũ cũng được thay khóa và xóa `class_name` [dòng 156–162](../../backend/supabase/migrations/20261218000100_open_edu_signup_privacy.sql#L156). Báo cáo quản trị và CSV chỉ xuất số tổng hợp, không trả danh sách ai thích hoặc ghép với ai. Đây là giới hạn ở lớp phân tích. `student_id`, `occurrence_key` và thời gian vẫn còn, còn bảng nghiệp vụ giữ hai đầu quan hệ. Không thể kết luận dữ liệu nguồn đã ẩn danh hoàn toàn.

### 5. `student_private.student_roster`

Danh sách sinh viên từng dùng để đối chiếu.

**Dữ liệu cũ, chờ xóa (giữ lại trong CSDL nhưng không còn đọc sau migration 20261218000100)**

| Cột | Kiểu PostgreSQL | Tính bắt buộc | DEFAULT / tự sinh | Ý nghĩa |
| --- | --- | --- | --- | --- |
| `student_number` | `text` | NOT NULL | — | MSSV |
| `email` | `text` | NOT NULL | — | Email chuẩn hóa |
| `full_name` | `text` | NOT NULL | — | Họ tên |
| `birth_date` | `date` | NOT NULL | — | Ngày sinh |
| `faculty` | `text` | NOT NULL | — | Khoa |
| `class_name` | `text` | NOT NULL | — | Lớp |
| `cohort` | `text` | NOT NULL | — | Khóa học |
| `active` | `boolean` | NOT NULL | `true` | Cờ hiệu lực trước đây |
| `created_at` | `timestamp with time zone` | NOT NULL | `now()` | Ngày tạo |
| `updated_at` | `timestamp with time zone` | NOT NULL | `now()` | Lần cập nhật cuối |

- `UNIQUE (email)`
- `PRIMARY KEY (student_number)`
- `CHECK (((email = lower(btrim(email))) AND student_private.is_uit_email(email)))`
- `CHECK (((char_length(full_name) >= 2) AND (char_length(full_name) <= 200)))`
- `CHECK ((student_number ~ '^[A-Za-z0-9_-]{3,30}$'::text))`

### 6. `student_private.student_identities`

Liên kết tài khoản với MSSV lịch sử.

**Dữ liệu cũ, chờ xóa (giữ lại trong CSDL nhưng không còn đọc sau migration 20261218000100)**

| Cột | Kiểu PostgreSQL | Tính bắt buộc | DEFAULT / tự sinh | Ý nghĩa |
| --- | --- | --- | --- | --- |
| `student_id` | `uuid` | NOT NULL | — | Tài khoản |
| `student_number` | `text` | NOT NULL | — | MSSV đã liên kết |
| `verified_at` | `timestamp with time zone` | NOT NULL | `now()` | Thời điểm xác minh cũ |

- `UNIQUE (student_number)`
- `PRIMARY KEY (student_id)`
- `FOREIGN KEY (student_id) REFERENCES public.students(id) ON DELETE RESTRICT`
- `FOREIGN KEY (student_number) REFERENCES student_private.student_roster(student_number) ON DELETE RESTRICT`

### 7. `student_private.identity_requests`

Hồ sơ đề nghị sửa định danh trước đây.

**Dữ liệu cũ, chờ xóa (giữ lại trong CSDL nhưng không còn đọc sau migration 20261218000100)**

| Cột | Kiểu PostgreSQL | Tính bắt buộc | DEFAULT / tự sinh | Ý nghĩa |
| --- | --- | --- | --- | --- |
| `id` | `uuid` | NOT NULL | `gen_random_uuid()` | Mã yêu cầu |
| `student_id` | `uuid` | NOT NULL | — | Người đề nghị |
| `changes` | `jsonb` | NOT NULL | — | Các trường muốn đổi |
| `reason` | `text` | NOT NULL | — | Lý do |
| `status` | `text` | NOT NULL | `'PENDING'::text` | Trạng thái xét duyệt |
| `assigned_to` | `uuid` | NULL | — | Người được giao |
| `reviewed_by` | `uuid` | NULL | — | Người đã duyệt |
| `reviewed_at` | `timestamp with time zone` | NULL | — | Thời điểm duyệt |
| `review_note` | `text` | NULL | — | Ghi chú từ người duyệt |
| `created_at` | `timestamp with time zone` | NOT NULL | `now()` | Ngày gửi |

- `PRIMARY KEY (id)`
- `FOREIGN KEY (assigned_to) REFERENCES public.students(id)`
- `FOREIGN KEY (reviewed_by) REFERENCES public.students(id)`
- `FOREIGN KEY (student_id) REFERENCES public.students(id)`
- `CHECK ((jsonb_typeof(changes) = 'object'::text))`
- `CHECK (((char_length(reason) >= 1) AND (char_length(reason) <= 2000)))`
- `CHECK ((status = ANY (ARRAY['PENDING'::text, 'APPROVED'::text, 'REJECTED'::text])))`
- `CREATE UNIQUE INDEX identity_requests_one_pending ON student_private.identity_requests USING btree (student_id) WHERE (status = 'PENDING'::text)`

### 8. `student_private.pilot_invitations`

Danh sách email mời vào pilot trước đây.

**Dữ liệu cũ, chờ xóa (giữ lại trong CSDL nhưng không còn đọc sau migration 20261218000100)**

| Cột | Kiểu PostgreSQL | Tính bắt buộc | DEFAULT / tự sinh | Ý nghĩa |
| --- | --- | --- | --- | --- |
| `email` | `text` | NOT NULL | — | Địa chỉ UIT chuẩn hóa từng được mời |

- `PRIMARY KEY (email)`
- `CHECK (((email = lower(btrim(email))) AND student_private.is_uit_email(email)))`

## 4.12 · Kiểm duyệt — Báo cáo

[Moderation.tsx:807](../../frontend/src/pilot/Moderation.tsx#L807) có hai tab **Báo cáo** (mặc định) và **Phiên bản hồ sơ**. Các màn hình thực tế nằm trong `frontend/src/pilot/`. Nhãn tiếng Việt lấy từ [vi.ts:789–836](../../frontend/src/i18n/vi.ts#L789).

- [Hàng đợi](../../frontend/src/pilot/Moderation.tsx#L370) mặc định **Đã nhận xử lý** và **Chờ duyệt**. Có thể chọn **Chưa phân công**, **Đang xử lý**, **Đã xử lý** hoặc **Bác bỏ**. Phân trang bằng cursor, có **Về đầu danh sách** và **Trang tiếp theo**. API mặc định 20 dòng. Có trạng thái tải, lỗi và danh sách rỗng.
- Nhấn **Nhận xử lý** gọi claim, khóa nút khi chờ, sau thành công chuyển sang `mine` và mở đơn. [Hộp thoại](../../frontend/src/pilot/Moderation.tsx#L122) hiển thị đối tượng, nguồn, nội dung, snapshot, URL bằng chứng dạng danh sách và lịch sử nếu có. Chỉ đơn mở có biểu mẫu quyết định.
- Mặc định **Đóng báo cáo**. Các lựa chọn khác là **Cảnh cáo**, **Ẩn nội dung**, **Tạm khóa tài khoản**, **Cấm tài khoản**. Tạm khóa nhập ngày và giờ, mặc định 23:59, phải ở tương lai. Ô **Bác bỏ báo cáo** gửi `BAC_BO` và bỏ trường biện pháp. Bắt buộc nhập lý do. Có **Tải lại phiên bản báo cáo**, **Hủy**, **Xác nhận**. Lưu thành công báo “Đã lưu quyết định”. Biểu mẫu này không gửi trạng thái trung gian `DANG_XU_LY`.

## 4.13 · Kiểm duyệt — Phiên bản hồ sơ

- [Hàng đợi](../../frontend/src/pilot/Moderation.tsx#L584) mặc định `unassigned` và `PENDING`. Bộ lọc **Chưa phân công** hoặc **Đã nhận duyệt**, trạng thái **Chờ duyệt**, **Đã duyệt**, **Đã từ chối**. Phân trang trước/sau theo `offset`, 50 mục. Hiện tên hiển thị, phiên bản, thời điểm và trạng thái. **Nhận duyệt hồ sơ** chuyển sang `mine`, về đầu trang và tải lại.
- [Sáu nhãn AI](../../frontend/src/pilot/Moderation.tsx#L534) là `PENDING` “AI: Đang quét”, `SAFE` “AI: An toàn”, `REVIEW` “AI: Cần xem xét”, `REJECT` “AI: Nguy cơ cao”, `FAILED` “AI: Lỗi quét”, `SKIPPED` “AI: Đã bỏ qua”. [Thẻ kết quả](../../frontend/src/pilot/Moderation.tsx#L678) thêm `Math.round(aiRiskScore * 100)%` nếu có điểm. Nhãn này không phân biệt nhà cung cấp.
- Người được giao thấy ảnh, tiểu sử, tóm tắt và nhóm rủi ro nếu có. **Điền nhanh lý do theo AI** lấy tóm tắt cho bản đang chờ. **Duyệt hồ sơ** và **Từ chối hồ sơ** bị vô hiệu khi đang lưu hoặc thiếu lý do. Gửi kèm phiên bản, hiện lỗi nếu thất bại.
- [Mock](../../backend/src/modules/ai-moderation/providers/mock.provider.ts#L33) dùng `mock-heuristic-v1`, chỉ dò từ khóa tiểu sử, bỏ qua ảnh, `advisoryOnly = true`. Điểm lần lượt là 0,05 khi không trúng, 0,58 khi cần xem xét và 0,92 khi trúng từ khóa rủi ro cao. [Dịch vụ](../../backend/src/modules/ai-moderation/ai-moderation.service.ts#L248) phân loại lại theo ngưỡng cấu hình. Nhãn `REJECT` của mock không tự biến bản sửa thành `REJECTED`.

## 4.14 · Quản trị — Tài khoản

[Admin.tsx:1479](../../frontend/src/pilot/Admin.tsx#L1479) có bốn tab theo thứ tự **Tài khoản** (mặc định), **Thống kê**, **Sở thích**, **Cấu hình**. [Thao tác ghi](../../frontend/src/pilot/Admin.tsx#L387) có trạng thái bận, lỗi, thông báo “Đã lưu thay đổi” và tải lại khi thành công.

- [Danh sách](../../frontend/src/pilot/Admin.tsx#L418) có tổng số, trang trước/sau, 50 tài khoản mỗi trang, tìm đúng email bằng **Tìm**, xóa lọc bằng **Xem tất cả**. Bảng hiển thị `item.email`, vai trò, trạng thái và thao tác. Backend [maskEmail](../../backend/src/modules/admin/admin.repository.ts#L41) giữ ký tự đầu và miền, ví dụ `a***@gm.uit.edu.vn`, trả `***` nếu không có phần tên hợp lệ. [Truy vấn](../../backend/src/modules/admin/admin.repository.ts#L94) chỉ trả đầy đủ địa chỉ khớp chính xác sau chuẩn hóa. Không có cột họ tên. Tự ngừng được ưu tiên hiển thị, cờ ẩn hồ sơ có ghi chú riêng.
- **Chỉnh sửa** mở hộp thoại chọn USER, MODERATOR, ADMIN, nhập lý do và **Lưu quyền**. **Hiện lại hồ sơ** chỉ hiện với `moderationHidden`. **Mở lại tài khoản** gửi yêu cầu gỡ khóa. Hai nút phục hồi bị khóa nếu bận hoặc lý do trống. Các endpoint phân công của UC-19 không có tab phân công riêng ở đây.

## 4.15 · Quản trị — Sở thích

[Catalog](../../frontend/src/pilot/Admin.tsx#L656) đọc cả nhóm và sở thích qua `GET /api/admin/interests`. Hiển thị số lượng, danh sách rỗng và nhãn **Đang dùng** hoặc **Ngừng dùng**. Có **Thêm nhóm**, **Sửa nhóm**, **Ngừng dùng nhóm**, **Mở lại nhóm**. Với từng sở thích có **Thêm sở thích**, **Sửa sở thích**, **Ngừng dùng sở thích**, **Mở lại sở thích** và lựa chọn **Không nhóm**. Tạo dùng POST, chỉnh sửa hoặc đổi trạng thái dùng PATCH. [Nhãn giao diện](../../frontend/src/i18n/vi.ts#L889) · [Xử lý nhóm](../../backend/src/modules/admin/admin.repository.ts#L185).

## 4.16 · Quản trị — Cấu hình và học kỳ

- [Biểu mẫu](../../frontend/src/pilot/Admin.tsx#L941) hiển thị thông báo đăng ký mở `.edu.vn`, phiên bản và quy tắc cộng đồng. **Lưu cấu hình** gửi `version`, `communityRules` và `aiModerationConfig`. Quy tắc dài 1–20.000 ký tự. Giao dịch chỉ ghi khi phiên bản khớp, tăng thêm 1, nếu không trả 409. Không có ô quản lý danh sách miền đăng ký.
- [Cấu hình AI](../../backend/src/modules/ai-moderation/ai-moderation.types.ts#L3) mặc định bật tiền kiểm, bật tự từ chối, tắt tự duyệt và tắt yêu cầu khuôn mặt. Ngưỡng thấp 0,2 và cao 0,85 phải thỏa `0 ≤ thấp < cao ≤ 1`. Điểm dưới ngưỡng thấp là SAFE, từ ngưỡng cao là REJECT, còn lại REVIEW. [Tên Gemini trong nhãn](../../frontend/src/i18n/vi.ts#L915) không xác nhận dịch vụ đang chạy. [Provider được chọn lúc chạy](../../backend/src/modules/ai-moderation/ai-moderation.service.ts#L44).
- [Học kỳ](../../frontend/src/pilot/Admin.tsx#L1091) tải song song với cấu hình. Danh sách theo ngày bắt đầu giảm dần hoặc báo trống. **Thêm học kỳ** cần tên, ngày bắt đầu và kết thúc. UI [dayRangeError](../../frontend/src/pilot/Admin.tsx#L364) chặn ngày cuối sớm hơn ngày đầu. [API](../../backend/src/modules/admin/admin.schemas.ts#L52) còn từ chối hai ngày bằng nhau. Màn hình chỉ liệt kê và thêm.

## 4.17 · Quản trị — Thống kê và CSV

[Form thống kê](../../frontend/src/pilot/Admin.tsx#L1245) tách giá trị đang nhập khỏi truy vấn đã áp dụng. **Áp dụng bộ lọc** chỉ gửi trường có giá trị. **Tải CSV** dùng truy vấn đã áp dụng. Sáu bộ lọc là `from`, `to`, `faculty`, `cohort`, `accountStatus` và `semesterId`. Trạng thái gồm tất cả, `HOAT_DONG`, `TAM_KHOA`, `KHOA_VINH_VIEN`, `NGUNG_SU_DUNG`. Khoa, khóa và trạng thái so khớp bằng. [Khoảng ngày](../../backend/src/modules/admin/admin.analytics.ts#L12) mặc định 1900-01-01 đến 2999-12-31, giao với học kỳ, tính từ đầu ngày đầu đến trước đầu ngày sau ngày cuối theo `Asia/Ho_Chi_Minh`.

Trang hiển thị `asOf`, `coverageStart`, các trạng thái đang tải, lỗi hoặc rỗng và tám chỉ số `registered`, `verified`, `likes`, `firstMatches`, `reconnections`, `conversations`, `activeUsers`, `matchRate`. Hoạt động gồm thích, ghép lần đầu, ghép lại hoặc gửi tin. Tỷ lệ ghép đôi là phần trăm người có thích và có ghép trong kỳ trên số người có thích, không đòi hai sự kiện thuộc cùng cặp. Mẫu số 0 cho kết quả tổng quan 0. [SQL tổng quan](../../backend/src/modules/admin/admin.analytics.ts#L34).

[Backend trả 10 báo cáo](../../backend/src/modules/admin/admin.analytics.ts#L48). [Giao diện](../../frontend/src/pilot/Admin.tsx#L1216) sắp chúng vào ba nhóm chủ đề, có nhóm dự phòng cho khóa chưa biết.

| Khóa | Tiêu đề API | Nhóm UI | Nội dung |
| --- | --- | --- | --- |
| `registration` | Đăng ký và xác thực theo thời gian | Người dùng và kết nối | Đăng ký và xác nhận theo ngày |
| `profiles` | Trạng thái hồ sơ hiện tại | Người dùng và kết nối | Trạng thái hiện tại của tài khoản đăng ký trong kỳ |
| `connections` | Lượt thích và kết nối theo thời gian | Người dùng và kết nối | Lượt thích, ghép lần đầu, ghép lại theo ngày |
| `matchRates` | Tỷ lệ ghép đôi theo khoa, khóa và nhóm sở thích | Mức độ ghép đôi | Người đã thích, người có ghép và tỷ lệ theo từng chiều |
| `conversations` | Cuộc trò chuyện và mức hoạt động | Người dùng và kết nối | Phòng tạo mới, số tin và người gửi theo ngày |
| `reportedAccounts` | Mức độ bị báo cáo của tài khoản | An toàn cộng đồng | Số tài khoản có 1, 2–3 hoặc từ 4 đơn và số còn đơn mở |
| `violations` | Loại vi phạm và số đã xử lý | An toàn cộng đồng | Tổng đơn, đã xử lý và bác bỏ theo lý do |
| `interests` | Sở thích phổ biến hiện tại | Mức độ ghép đôi | Số sinh viên theo sở thích hiện tại của nhóm đăng ký trong kỳ |
| `sanctions` | Cảnh báo, tạm khóa và cấm tài khoản | An toàn cộng đồng | Số quyết định và người chịu WARN, SUSPEND, BAN |
| `semesters` | Kết nối theo học kỳ | Mức độ ghép đôi | Ghép lần đầu và ghép lại theo từng học kỳ |

- **Cách đếm.** [Hàm pairs](../../backend/src/modules/admin/admin.analytics.ts#L8) dùng `round(count(*) FILTER(WHERE …)/2.0)::int`. Mỗi bên đóng góp nửa cặp trước khi làm tròn. Lọc một khoa có thể chỉ giữ một bên. Số cặp hiển thị là số nguyên. Các chiều sự kiện lấy ở thời điểm ghi. Báo cáo vi phạm lọc theo thời điểm lập đơn và tài khoản bị báo cáo.
- **CSV.** [Tuyến export](../../backend/src/modules/admin/admin.router.ts#L134) trả `student-dating-analytics.csv`, `text/csv; charset=utf-8` và `Cache-Control: no-store`. [Bộ chuyển đổi](../../backend/src/modules/admin/admin.csv.ts#L1) ghi UTF-8 BOM, CRLF, bốn cột `report,record,field,value`. Mỗi trường chiếm một dòng, số bản ghi bắt đầu từ 1 trong từng báo cáo. Ngày ISO đổi thành dd/mm/yyyy. Giá trị được bọc dấu nháy kép, nhân đôi dấu nháy bên trong và thêm dấu nháy đơn trước ô có nguy cơ thành công thức. Chỉ `reports` được xuất, không kèm `summary`.

## Slide 9 · Tám bảng và 12 khóa ngoại nội bộ

[Mermaid](04-erd/erd-slide9-8-tables.mmd) · [PlantUML](04-erd/erd-slide9-8-tables.puml) · [Ràng buộc SQL](../database/DATABASE-SCHEMA.md#31-table-and-column-descriptions)

- `students.id` tham chiếu `auth.users.id` ngoài hình. `profiles.student_id` vừa là PK vừa là FK tới `students.id`.
- `interactions(actor_id, target_id)` và `blocks(blocker_id, blocked_id)` dùng PK ghép có hướng, hai đầu trỏ `profiles.student_id`. `matches` trỏ hai hồ sơ, có UNIQUE theo cặp và CHECK `student_a_id < student_b_id`.
- `conversations.match_id` là FK duy nhất tới `matches.id`. `messages` tham chiếu phòng và hồ sơ người gửi. `reports` tham chiếu hai tài khoản `students`. Chỉ mục duy nhất của đơn mở gồm người báo cáo, người bị báo cáo và dấu vân tay ngữ cảnh.
