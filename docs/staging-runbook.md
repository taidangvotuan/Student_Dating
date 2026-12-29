# Student Dating trên Supabase và Render

[Hồ sơ SE100](se100/README.md) · [Kết quả nghiệm thu](implementation-acceptance.md)

**Trạng thái ngày 30/12/2026** — Nhóm đã kiểm thử trên máy với Supabase, Redis và Mailpit riêng. Chưa có staging để xác minh SMTP gửi ra ngoài, HTTPS/WSS công khai hoặc triển khai trên Render. Chưa gửi email tới sinh viên thật.

## Phạm vi và dữ liệu

- Dùng **Supabase project mới, riêng biệt**, không dùng database sản xuất hoặc dữ liệu sinh viên thật để nghiệm thu.
- Frontend React/Vite, API Node và Redis-compatible Key Value được khai báo trong `render.yaml`. Blueprint chưa tạo tài nguyên cho đến khi được chạy trong tài khoản Render.
- Bộ seed tự động chỉ chạy trên database loopback rỗng và yêu cầu `PILOT_E2E_DISPOSABLE=1`. Không dùng seed đó trên staging.
- Đăng ký mở cho sinh viên đủ 18 tuổi có email thuộc miền `.edu.vn`, xác thực bằng mã OTP 6 số; không có roster/MSSV hay bước admin duyệt. Tài khoản quản trị cũng phải dùng email `.edu.vn`. Giữ tài khoản và audit; dùng deactivate/reactivate, không hard delete.

## Thiết lập Supabase

1. Tạo project staging trong tài khoản được chọn; lưu credentials trong secret manager/Render Dashboard. Không đưa service-role key vào frontend, Git hoặc chat.
2. Link đúng project bằng Supabase CLI và xem trước migration trước khi áp dụng. Thư mục làm việc là `backend`. Các migration trong `supabase/migrations` là nguồn schema; **không chạy `prisma db push` hoặc `prisma migrate dev` trên staging**.
3. Áp dụng đủ 26 migration theo thứ tự đến `20261229030000_study_filters.sql`. Khi nâng cấp database cũ, đối chiếu lịch sử trước vì file role hook đã đổi từ timestamp trùng `20261105010000` sang `20261105010100`. Kiểm tra các hàm và lịch sử SQL để tránh chạy lại. Bản mới cần đồng bộ biểu mẫu đăng ký và trigger ghi nhận điều khoản phiên bản `2026-12-29`. Bản frontend cũ thiếu trường đồng ý sẽ không đăng ký được sau migration.
4. Auth: chỉ bật email/password; email confirmation bắt buộc; OTP dài 6 chữ số, hết hạn 600 giây. Cài nội dung `backend/supabase/templates/confirmation.html` vào Confirmation email template và `backend/supabase/templates/recovery.html` vào Reset password template (subject: `Mã đặt lại mật khẩu Student Dating`). Recovery gửi mã qua `resetPasswordForEmail`, xác minh bằng `verifyOtp` với `type: "recovery"`, rồi mới hiện form mật khẩu mới. Bật Custom Access Token hook trỏ `public.custom_access_token_hook`.
5. Cấu hình SMTP thật trên Supabase Dashboard, rồi kiểm tra thư đến hộp thư sinh viên .edu.vn. Local dùng Mailpit chỉ chứng minh luồng local, không chứng minh khả năng giao thư SMTP thật.
6. Đặt Auth Site URL bằng URL frontend HTTPS thực tế. Cho phép redirect chính xác `/login` và `/reset-password` trên domain đó.
7. Migration tạo bucket `media-content` **private**, tối đa 5 MB, JPEG/PNG/WebP. Không thêm policy đọc công khai hoặc upload trực tiếp. API cấp signed URL, finalize kiểm tra bytes, quyền đọc được kiểm tra trước mỗi URL (hiệu lực 60 giây).

## Bootstrap quản trị viên đầu tiên

Thao tác một lần trong SQL Editor của **project staging đã xác nhận đúng**:

1. Chủ email `.edu.vn` của quản trị viên đăng ký qua giao diện và xác thực OTP.
2. Trong transaction, khóa hàng `students` và `user_roles` của đúng `auth.users.id` đã xác thực; đổi role thành `ADMIN`; ghi `student_private.audit_events` action `ADMIN_BOOTSTRAPPED` với subject là UUID đó và lý do triển khai.
3. Đăng nhập lại; kiểm tra `/api/account/status` trả role `ADMIN`, emailVerified=true.

Chỉ công bố link đăng ký sau khi SMTP và quy tắc cộng đồng đã sẵn sàng. Tạo ít nhất hai admin trước khi bàn giao vận hành; hệ thống ngăn thu hồi/ngưng admin hoạt động cuối cùng.

## Triển khai Render

1. Kết nối repository và tạo Blueprint từ `render.yaml`. Chọn gói/region trong Dashboard theo nhu cầu; cấu hình mẫu dùng Singapore và gói free để chuẩn bị staging. Free service có thể cold-start, không dùng để khẳng định latency sản xuất.
2. API: cung cấp `DATABASE_URL` dành cho runtime, `DIRECT_DATABASE_URL` dành cho tooling, `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `PILOT_WEB_ORIGIN` chính xác. `REDIS_URL` lấy tự động từ Key Value nội bộ.
3. Frontend: `VITE_APP_MODE=pilot`, `VITE_API_URL`, `VITE_SUPABASE_URL`, **publishable/anon key** tại `VITE_SUPABASE_PUBLISHABLE_KEY`, URL hỗ trợ tại `VITE_PILOT_SUPPORT_URL`. Vite đóng các giá trị vào bundle: cần rebuild sau khi đổi.
4. Chạy backend sau khi migration đã thành công; chạy frontend sau khi backend URL đã xác định. Blueprint để auto deploy `off`; CI có kiểm thử và publish riêng, deployment hook chỉ chạy khi biến `PILOT_STAGING_AUTO_DEPLOY` được bật rõ ràng.
5. Kiểm tra `/health`, `/api/prisma/status`, `/api/supabase/status`, CORS và WebSocket trên domain HTTPS thực tế. `/health` chỉ là liveness/config, không thay thế hai dependency checks.

Blueprint theo [Render YAML reference](https://render.com/docs/blueprint-spec); secret `sync: false` được nhập ở Dashboard theo [Render environment variables](https://render.com/docs/configure-environment-variables).

## Nghiệm thu và phục hồi

- Dùng bốn tài khoản tổng hợp A/B/MODERATOR/ADMIN mới, A/B đã xác thực email `.edu.vn` nhưng hồ sơ BI_AN, không có match/chat/report. Truyền `PILOT_E2E_LIVE=1`, `PILOT_E2E_WEB_URL`, `PILOT_E2E_API_URL`, `PILOT_E2E_{A,B,MODERATOR,ADMIN}_{EMAIL,PASSWORD}` qua môi trường an toàn; chạy `npm exec -- playwright test --config=playwright.live.config.ts` từ `frontend`.
- Bộ browser này thay đổi dữ liệu; không chạy trên tài khoản người tham gia thật. Không dùng fixture cũ có unread notification/report để chạy lại; tạo bộ dữ liệu nghiệm thu riêng mới.
- Thử gửi OTP và thư khôi phục tới hộp thư thử được phép. Kiểm tra mã đúng, sai, hết hạn, gửi lại và từ chối địa chỉ ngoài `.edu.vn`. Xác minh trên điện thoại, hai trình duyệt, kết nối lại Socket.IO và tải lại đường dẫn chat.
- Đặt `PILOT_WEB_ORIGIN` đúng nguồn HTTPS của web. Kiểm tra từ một nguồn khác không được cấp quyền CORS. Chỉ đặt `HTTP_TRUSTED_PROXIES` sau khi xác minh dải IP của proxy và cách proxy đặt header. Kiểm tra hai máy qua proxy có hạn mức IP độc lập.
- Kiểm tra đường dẫn hỗ trợ, nội dung điều khoản, quy tắc, yêu cầu xóa và khiếu nại với người phụ trách xử lý. Người bị khóa phải xem được lý do và thời hạn. Thử khôi phục riêng một ảnh.
- Khi triển khai lại, kiểm tra yêu cầu đang xử lý hoàn tất trong thời gian chờ 25 giây và ứng dụng cũ thoát sạch sau SIGTERM.
- Nghiệm thu nghiệp vụ: profile/ảnh chờ duyệt; reject giữ bản duyệt; không lộ identity; kiểm tra thông báo theo kịch bản dưới đây; hai lượt thích đối ứng tạo một chat; unmatch + hai likes mới dùng lại chat; block/unblock không tự rematch; hide chỉ ảnh hưởng một bên; report snapshot còn sau recall; claim/scope và revoke role; suspension tự hết hạn; 10 báo cáo và CSV.
- Với hai hồ sơ đã công khai và chưa từng ghép, A thích B lần đầu khi B chưa phản hồi. B nhận đúng một `DUOC_THICH`. Thích lặp không tạo thêm thông báo. B thích lại hoặc bỏ qua thì thông báo chuyển sang đã đọc. Khi ghép thành công, cả hai nhận `GHEP_DOI` sau khi worker xử lý.
- Nếu hồ sơ A chưa công khai, kiểm tra `heldUntilPublished=true`. Khi A được công khai, B đọc hộp thư để nhận thông báo nếu lượt thích vẫn đủ điều kiện. Lượt thích để kết nối lại sau khi hủy vẫn riêng tư.
- Trước nâng cấp có dữ liệu thật: backup/snapshot, dry-run trên bản sao. Rollback ứng dụng về bản đã kiểm chứng; không chạy SQL down xóa dữ liệu. Nếu có lỗi quyền/identity: cô lập bản triển khai bị lỗi ở tầng hạ tầng, giữ audit, sửa bằng migration bổ sung và chạy lại các kiểm tra.
- Chỉ ghi staging **PASS** khi có URL, thời điểm, migration version và kết quả browser/SMTP thực tế. Chưa có tài khoản/project access thì staging là **chưa xác minh**, không suy từ kết quả local.

## Local không cần Docker

Supabase CLI 3.4.0 hỗ trợ `[experimental] stack = true` và `supabase start --runtime native` trên Linux. Có thể đặt `SUPABASE_HOME` trong thư mục thử nghiệm riêng. Sau khi thay email template cần stop/start để Auth nạp cấu hình; giữ kết quả CLI chứa credential trong file private, không in ra log. Xem [Supabase runtime guide](https://supabase.com/docs/guides/local-development/docker-and-native-runtimes).
