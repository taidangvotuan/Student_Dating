# Kế hoạch xử lý lỗi và phần còn thiếu

Đối chiếu source hiện tại tại HEAD `43d01c8` (02/12/2026). Danh sách dưới đây chỉ giữ các mục còn cần xử lý; các lỗi đã được sửa được ghi riêng ở cuối.

## P0 — Ưu tiên cao

- [ ] **Tích hợp frontend với backend:** thay luồng mock/localStorage và đăng nhập giả bằng API client, Supabase Auth và session thật. Nếu frontend hiện chỉ là demo thì cần ghi rõ ranh giới này và điều kiện hoàn thành tích hợp.
- [ ] **Chặn discovery trước xác minh:** nếu chính sách yêu cầu chỉ sinh viên đã xác minh được xem feed, gắn `requireVerifiedStudent` cho `GET /api/discovery`; hiện middleware xác minh đã áp dụng cho like/skip và gửi tin nhắn.
- [ ] **Thực thi chế tài báo cáo:** thay `action` tự do bằng các hành động có kiểu; thực thi cảnh cáo/ẩn hồ sơ/khóa tài khoản, ghi lịch sử trong cùng transaction và vô hiệu hóa quyền truy cập liên quan.
- [ ] **Làm bền vững việc ghép đôi:** like hiện được lưu rồi mới phát sự kiện trong process. Xử lý mất sự kiện khi tiến trình dừng; thiết kế transaction/outbox và xử lý idempotent để chỉ tạo một match, conversation và thông báo.
- [ ] **Bổ sung rate limiting và giới hạn CORS:** áp dụng giới hạn theo người dùng cho đăng nhập, like, báo cáo, tin nhắn và upload URL; chỉ cho phép origin được cấu hình.
- [ ] **Giảm rò rỉ lỗi:** global handler chỉ trả thông báo chung cùng request ID; giữ chi tiết lỗi trong log. Xem xét giới hạn endpoint kiểm tra trạng thái dịch vụ.

## P1 — Chức năng còn thiếu hoặc chưa hoàn chỉnh

- [ ] **Quyền riêng tư hồ sơ theo trường:** thêm tùy chọn hiển thị và áp dụng nhất quán trước khi trả dữ liệu hồ sơ người khác; không trả các trường bị ẩn.
- [ ] **Tiêu chí discovery:** xác nhận giới tính/khoa là bộ lọc hay chỉ là yếu tố xếp hạng. Nếu là bộ lọc, sửa truy vấn; xem xét bổ sung tiêu chí khóa học/lớp nếu nằm trong yêu cầu.
- [ ] **Quản lý vị trí:** bổ sung API và kiểm soát quyền cập nhật `profile_locations`; hiện tiêu chí `maxDistanceKm` không dùng được nếu chưa có tọa độ.
- [ ] **Hủy kết nối và ẩn hội thoại:** bổ sung thao tác hủy match không cần block và chức năng ẩn conversation riêng cho từng người tham gia.
- [ ] **Hoàn thiện kiểm duyệt ảnh:** đã có bảng ảnh và cấp signed upload URL; còn thiếu luồng đăng ký ảnh, hàng đợi duyệt/từ chối và chỉ phân phối ảnh đã duyệt.
- [ ] **Ràng buộc upload thẻ xác minh:** xác minh object path thuộc đúng tài khoản và được tạo qua luồng upload tin cậy; không chỉ chấp nhận URL HTTPS.
- [ ] **Hoàn thiện Admin:** bổ sung các API còn thiếu để quản lý tài khoản, danh mục/nhóm sở thích và cấu hình hệ thống; xác định rõ quyền Moderator/Admin.
- [ ] **Thống kê và export:** xác định các báo cáo cần có, nguồn dữ liệu, bộ lọc, quyền truy cập và định dạng xuất; triển khai endpoint tương ứng.
- [ ] **Rà soát audit log:** bảo đảm thay đổi trạng thái tài khoản, chế tài, cấu hình và nội dung kiểm duyệt có người thực hiện, giá trị trước/sau và thời điểm; lịch sử cần được ghi cùng transaction.

## P1 — Xác minh build và môi trường

- [ ] **Kiểm thử dựng DB sạch:** chạy Supabase migration/reset trên môi trường sạch, kiểm tra PostGIS, schema/enum, RLS và test SQL; đưa bước kiểm chứng migration vào CI nếu khả thi.
- [ ] **Sửa lệnh `db:check`:** script trỏ tới `src/database/check-database.ts`, nhưng file hiện không tồn tại. Tạo file đúng hoặc cập nhật/xóa script.
- [ ] **Bổ sung cấu hình Supabase local nếu cần:** hiện chưa có `supabase/config.toml`; quyết định và ghi rõ cách chạy Auth/OTP, migration và storage tại local.

## Đã xử lý — không lặp lại thành lỗi hiện tại

- Migration `user_roles` đã có version khác nhau, theo thứ tự tạo bảng trước khi dùng bảng.
- Migration schema alignment đã bật PostGIS, chuyển `profile_locations` sang schema `public` và căn chỉnh kiểu dữ liệu với Prisma.
- Middleware xác thực đã đọc trạng thái tài khoản; tài khoản không hoạt động bị từ chối.
- Like/skip và gửi tin nhắn đã yêu cầu xác minh sinh viên; logic ghép đôi cũng kiểm tra trạng thái/xác minh hai bên.
- Block đã cho phép chặn hồ sơ ẩn/khóa và hủy match/đóng conversation trong transaction.
- Domain email đã được cấu hình trong DB thay vì chỉ hardcode trong trigger.
- Client đã bị thu hồi quyền ghi trực tiếp qua Data API; một số thao tác phân quyền/xác minh có lịch sử audit.
