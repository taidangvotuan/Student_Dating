# 07 · Ánh xạ lớp, ma trận truy vết và vấn đáp

[Chỉ mục](README.md) · [Đặc tả](02-use-case-specifications.md) · [Sơ đồ thiết kế](04-design-class-diagram.md) · [Sáu chuỗi tương tác](05-sequence-diagrams.md)

Mọi đường dẫn tính từ gốc kho mã. Các liên kết đến dòng mã phản ánh bản bàn giao này. Mã R là nhãn truy vết cho yêu cầu rút từ hành vi đã triển khai. Dấu † chỉ kiểm thử tích hợp cần hạ tầng riêng, chưa chạy trong lượt kiểm chứng này.

## 1. Class-to-Database

| Thành phần thiết kế | Nơi lưu hoặc nguồn đọc | Ràng buộc cần bảo vệ |
| --- | --- | --- |
| `createAccountService`, `createUserService` | `auth.users`, `public.students`, `public.user_roles`, `student_private.account_controls` | Email xác nhận, trạng thái khóa và tự ngừng là ba điều kiện độc lập. Một sinh viên có tối đa một gán vai trò. |
| `ProfileRepository`, `moderationRepository` | `public.profiles`, `student_private.profile_settings`, `profile_revisions` và `media_assets` trong schema riêng | Một bản chờ mỗi sinh viên. Con trỏ duyệt chỉ tiến khi phê duyệt. |
| `AiModerationProvider`, `evaluateRevision` | `student_private.ai_moderation_results` và `student_private.profile_revisions` | Provider phân tích, service lưu và kiểm tra lại phân công. |
| `DiscoveryRepository` | `public.search_preferences`, `student_private.discovery_preferences`, `public.profile_interests` và `public.interests` | Không để tiêu chí hẹp suy ra dữ liệu bị ẩn. |
| `InteractionRepository` | `public.interactions`, `public.blocks` | Khóa ghép theo chiều. Một lựa chọn mới thay lựa chọn cùng chiều. |
| `StudentPair` | Hai cột UUID trong `public.matches` và `student_private.match_work` | Không có ID hoặc bảng riêng. Cả hai hướng cho cùng khóa giao dịch. |
| `Match`, `processMatchingBatch` | `public.matches`, `public.conversations`, `student_private.match_work` | Một hàng match cho mỗi cặp chuẩn. Tối đa một chat cho mỗi match. |
| `ChatRepository` | `public.messages` và `public.conversation_reads` | Thời điểm gửi tăng trong chat. Mốc đọc theo hội thoại và hồ sơ. |
| `NotificationRepository` | `public.notifications` và `public.notification_recipients` | Một sự kiện có thể có nhiều người nhận. Cặp thông báo và người nhận là duy nhất. |
| `Report`, `ReportRepository` | `public.reports`, `report_evidences`, `report_histories` và hai bảng riêng `report_snapshots`, `report_assignments` | Một người được phân công. Bằng chứng tại thời điểm nộp tách khỏi nội dung có thể bị thu hồi. |
| `ModerationActionStrategyRegistry`, `ModerationActionStrategy` | Không có bảng lớp. Repository ghi `student_private.account_sanctions`, `audit_events` và tác động đích | `CLOSE` không phạt. Cảnh cáo vẫn có chế tài. Ghi cùng giao dịch với lịch sử. |
| `AdminService`, `adminRepository` | `public.students`, `public.user_roles` và các bảng riêng về chế tài, audit | Khóa giao dịch bảo vệ admin cuối. Phục hồi chế tài không xóa ngày tự ngừng. |

Xem [lược đồ](../database/DATABASE-SCHEMA.md#class-to-database) và [17 model Prisma](../../backend/prisma/schema.prisma#L89). Các bảng riêng truy cập bằng SQL không tạo ra lớp Prisma tương ứng.

## 2. Ma trận Requirement → Use Case → Class → Sequence → File:Line → Test

| Yêu cầu | Ca | Lớp hoặc hàm trọng tâm | SQ | Điểm kiểm tra trong mã | Kiểm thử quan sát được trong kho |
| --- | --- | --- | --- | --- | --- |
| R01 Email sinh viên, tuổi và OTP | UC01 | PilotAuth, validate_auth_user_signup | SQ01 | [backend/supabase/migrations/20261218000100_open_edu_signup_privacy.sql:30](../../backend/supabase/migrations/20261218000100_open_edu_signup_privacy.sql#L30), [frontend/src/pilot/PilotAuth.tsx:63](../../frontend/src/pilot/PilotAuth.tsx#L63) | [backend/test/integration/core.acceptance.ts:113](../../backend/test/integration/core.acceptance.ts#L113) † miền, mã sai và xác nhận |
| R02 Bảo toàn nội dung đã duyệt | UC02 | ProfileRepository | SQ02 | [backend/src/modules/profile/profile.repository.ts:156](../../backend/src/modules/profile/profile.repository.ts#L156) | [backend/test/profile.test.ts:181](../../backend/test/profile.test.ts#L181) bản chờ trùng |
| R03 Không ghi đè người duyệt | UC03 | AiModerationProvider, AdminService | SQ02 | [backend/src/modules/ai-moderation/ai-moderation.service.ts:275](../../backend/src/modules/ai-moderation/ai-moderation.service.ts#L275), [backend/src/modules/admin/admin.moderation.ts:89](../../backend/src/modules/admin/admin.moderation.ts#L89) | [backend/test/ai-moderation.test.ts:294](../../backend/test/ai-moderation.test.ts#L294) đã nhận việc, [backend/test/admin.test.ts:49](../../backend/test/admin.test.ts#L49) phiên bản cũ |
| R04 Chỉ đề xuất hồ sơ phù hợp | UC04 | DiscoveryRepository | SQ03 | [backend/src/modules/discovery/discovery.queries.ts:55](../../backend/src/modules/discovery/discovery.queries.ts#L55) | [backend/test/discovery.test.ts:66](../../backend/test/discovery.test.ts#L66) tiêu chí loại trừ |
| R05 Thông báo và ghép không trùng | UC05 | StudentPair, Match, InteractionRepository | SQ03 | [backend/src/modules/interaction/interaction.repository.ts:120](../../backend/src/modules/interaction/interaction.repository.ts#L120), [backend/src/modules/matching/matching.worker.ts:48](../../backend/src/modules/matching/matching.worker.ts#L48) | [backend/test/interaction.test.ts:516](../../backend/test/interaction.test.ts#L516) lượt đầu, [backend/test/matching-worker.test.ts:81](../../backend/test/matching-worker.test.ts#L81) rollback |
| R06 Không gửi sau khi hủy | UC06 | ChatRepository | SQ04 | [backend/src/modules/chat/chat.repository.ts:533](../../backend/src/modules/chat/chat.repository.ts#L533) | [backend/test/chat.test.ts:429](../../backend/test/chat.test.ts#L429) hủy trong lúc chờ |
| R07 Hủy an toàn, kết nối lại có chủ ý | UC07 | InteractionRepository, Match | SQ05 | [backend/src/modules/interaction/interaction.repository.ts:195](../../backend/src/modules/interaction/interaction.repository.ts#L195) | [backend/test/interaction.test.ts:375](../../backend/test/interaction.test.ts#L375) hai lượt mới, [backend/test/interaction.test.ts:402](../../backend/test/interaction.test.ts#L402) việc cũ |
| R08 Đúng ngữ cảnh và người báo cáo | UC08 | Report, ReportService | SQ06 | [backend/src/modules/report/report.service.ts:67](../../backend/src/modules/report/report.service.ts#L67), [backend/src/modules/report/report.repository.ts:58](../../backend/src/modules/report/report.repository.ts#L58) | [backend/test/report.test.ts:126](../../backend/test/report.test.ts#L126) sai người, [backend/test/report.test.ts:310](../../backend/test/report.test.ts#L310) snapshot |
| R09 Một quyết định hợp lệ và có audit | UC09 | Report, ModerationActionStrategyRegistry | SQ06 | [backend/src/modules/report/report.domain.ts:40](../../backend/src/modules/report/report.domain.ts#L40), [backend/src/modules/report/report.repository.ts:208](../../backend/src/modules/report/report.repository.ts#L208) | [backend/test/domain-oop.test.ts:97](../../backend/test/domain-oop.test.ts#L97) đa hình, [backend/test/report.test.ts:202](../../backend/test/report.test.ts#L202) giao dịch, [backend/test/integration/admin.acceptance.ts:74](../../backend/test/integration/admin.acceptance.ts#L74) † tranh nhận |
| R10 Phục hồi có thẩm quyền | UC10 | AdminService, adminRepository | SQ06 | [backend/src/modules/admin/admin.service.ts:20](../../backend/src/modules/admin/admin.service.ts#L20), [backend/src/modules/admin/admin.repository.ts:151](../../backend/src/modules/admin/admin.repository.ts#L151) | [backend/test/integration/admin.acceptance.ts:352](../../backend/test/integration/admin.acceptance.ts#L352) † phục hồi thủ công, [backend/test/admin.test.ts:64](../../backend/test/admin.test.ts#L64) hết hạn |

**Đọc ngược.** Khi test chat ở dòng 429 thất bại, lần theo R06 → SQ04, kiểm tra lần đọc sau khi chờ khóa. Nếu thay khóa, phải kiểm tra thêm R05 và R07. Nếu thay điều kiện tự duyệt, đối chiếu R02 và R03, gồm cả bản nộp bị thay thế trong lúc gọi AI.

## 3. Năm câu vấn đáp

### 1. Vì sao cần StudentPair khi CSDL đã có unique? Đảo A/B có làm mất chiều yêu thích?

Unique chỉ so sánh các cột theo đúng vị trí. StudentPair chuẩn hóa chữ thường, từ chối trùng và tạo thứ tự cho cặp cùng khóa `A:B` trước khi truy cập DB. Khóa giao dịch tuần tự hóa các luồng cùng cặp. Bản ghi tương tác vẫn dùng thứ tự người gửi và người nhận. Match có ID và vòng đời riêng, còn StudentPair so sánh bằng hai thành phần giá trị.

Bằng chứng tại `backend/src/modules/matching/match.domain.ts:10`, `backend/src/modules/interaction/interaction-pair.ts:15`, `backend/prisma/schema.prisma:292` và `backend/test/domain-oop.test.ts:22`.

### 2. A vừa thích B mà B nhận thông báo thì có phải hệ thống đã ghép sai? Nếu worker chạy hai lần thì sao?

`DUOC_THICH` chỉ báo một lượt thích đủ điều kiện. `GHEP_DOI` cần đủ hai lượt dưới khóa. Worker xóa việc đến hạn bằng `DELETE RETURNING` trong cùng giao dịch với match, chat và hộp thư. Lượt chạy thứ hai không còn việc hoặc gặp match đang mở nên không báo trùng. Nếu tiến trình dừng sau commit trước khi phát, thiết bị có thể mất sự kiện tức thời. Trạng thái và hộp thư còn trong DB.

Bằng chứng tại `backend/src/modules/interaction/interaction.repository.ts:41`, `backend/src/modules/matching/matching.worker.ts:23`, `backend/src/modules/matching/matching.worker.ts:110` và `backend/test/matching-worker.test.ts:68`.

### 3. Kiểm tra quyền ở controller đã đủ ngăn gửi tin khi người kia vừa chặn chưa?

Chưa. Thao tác chặn có thể commit trong lúc gửi tin đang đợi. Repository tìm thành viên trước, lấy cùng khóa cặp rồi đọc lại match, chat, tư cách hai bên và chặn. Nếu hủy đã thắng, kết quả là inactive và service trả 409. Nếu gửi commit trước, tin cũ thuộc lịch sử hợp lệ. Hủy không xóa lịch sử.

Bằng chứng tại `backend/src/modules/chat/chat.repository.ts:505`, `backend/src/modules/chat/chat.repository.ts:533`, `backend/src/modules/interaction/interaction.repository.ts:177` và `backend/test/chat.test.ts:429`.

### 4. Registry khác một chuỗi if như thế nào? Vì sao vẫn có nhánh trong repository?

Registry chọn đối tượng qua mã hành động. `plan` là điểm gọi đa hình. Bốn lớp chế tài kế thừa kiểm tra vai trò và triển khai `effect`. `CLOSE` trả null, `WARN` trả phương án rỗng, nên chỉ cảnh cáo mới ghi chế tài trong hai trường hợp này. Repository phân nhánh theo **dạng tác động cần lưu** như ảnh, tin hoặc hồ sơ. Thay chính sách đã có không đòi hỏi đổi transaction. Thêm loại tác động mới vẫn có thể cần SQL mới.

Bằng chứng tại `backend/src/modules/report/report.domain.ts:76`, `backend/src/modules/report/report.domain.ts:89`, `backend/src/modules/report/report.repository.ts:218` và `backend/test/domain-oop.test.ts:137`.

### 5. Tại sao đã kiểm tra Report ở service còn kiểm tra lần nữa trong transaction? AI có cùng vấn đề không?

Bản đọc ở service có thể lỗi thời. Giao dịch quyết định phải khóa báo cáo, đọc lại phân công, trạng thái và phiên bản trước khi ghi. Với hồ sơ, lời gọi provider diễn ra ngoài transaction. Khi có kết quả, service khóa sinh viên rồi phiên bản, kiểm tra lại `PENDING` và `assigned_to`. Nếu người duyệt đã nhận, AI chỉ bổ sung thông tin. Hai luồng dùng hai cách đánh phiên bản khác nhau, ISO của `updatedAt` cho báo cáo và số nguyên cho bản hồ sơ.

Bằng chứng tại `backend/src/modules/report/report.service.ts:157`, `backend/src/modules/report/report.repository.ts:184`, `backend/src/modules/ai-moderation/ai-moderation.service.ts:250` và `backend/test/ai-moderation.test.ts:294`.

## 4. Kiểm tra chéo khi trình diễn

- Đảo thứ tự và kiểu chữ UUID, thử tự tương tác, xác nhận log chỉ còn tên thao tác ở `backend/test/interaction.test.ts:755`. Đây là giới hạn của log dịch vụ tương tác, không phải cam kết ẩn mọi ID trên toàn hệ thống.
- Cho ghi thông báo thất bại một lần, kiểm tra retry và thời điểm publish ở `backend/test/matching-worker.test.ts:81`. Quan sát số việc chờ, thử lại và báo cáo quá hạn qua `GET /api/users/pilot/operations`.
- Đối chiếu [biên bản kiểm chứng](../implementation-acceptance.md) trước khi trình bày. Các test bằng đối tượng giả kiểm tra thứ tự lời gọi. Muốn chứng minh khóa PostgreSQL hoạt động trên nhiều kết nối cần chạy riêng bộ integration với dữ liệu dùng một lần.
