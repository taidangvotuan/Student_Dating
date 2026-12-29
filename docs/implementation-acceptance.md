# Triển khai và nghiệm thu — Student Dating UIT

[Hồ sơ SE100](se100/README.md) · [Kịch bản staging](staging-runbook.md) · [Lược đồ](database/DATABASE-SCHEMA.md)

## Mốc kiểm chứng 28/12/2026

- Có 23 migration SQL, kết thúc ở `20261218000100_open_edu_signup_privacy.sql`. Đã đối chiếu tệp trong repo. Chưa xác minh trạng thái triển khai.
- Node 22.23.3, TypeScript `--noEmit` đạt. Trong sandbox, bản sao nguồn dùng dependency cùng lockfile và Prisma client cùng schema. `npm --prefix backend test` trả mã lỗi vì `backend/test/realtime.test.ts:38` không thể mở cổng TCP (`listen EPERM`). Lỗi đã xuất hiện trước khi sửa.
- Đếm từng ca từ thư mục `backend` bằng `node --import tsx --experimental-test-isolation=none --test test/*.test.ts`. **232/233 đạt**, 1 lỗi môi trường, 0 bỏ qua. Trong đó 13/13 ca ở `domain-oop.test.ts` đạt. Cần môi trường cho phép mở cổng để xác nhận WebSocket.
- Các dòng dưới là phạm vi nghiệm thu. SQL, integration, trình duyệt, SMTP và staging chưa chạy lại ở mốc này.

## Phạm vi đã triển khai

| Yêu cầu | Thành phần chính | Kiểm thử |
| --- | --- | --- |
| CSDL, quan hệ và quyền | 23 migration, bảng riêng tư, RLS, kiểm tra phiên bản | Thử tạo mới và nâng cấp trên DB dùng một lần |
| Đăng ký 18+ | Email dưới `.edu.vn`, họ tên, ngày sinh hợp lệ, OTP email sáu số | Từ chối sai miền, thiếu tuổi, OTP sai hoặc hết hạn |
| Account lifecycle | Deactivate/reactivate giữ identity; fresh password AMR; ban/suspend không tự mở | Unit + real core; deterministic deactivation/send race |
| Hồ sơ và ảnh | Display name/privacy, approved/pending revisions, private bucket, signed URL, byte validation, cleanup | Real Storage: upload/finalize, MIME giả, overwrite, owner/reviewer ACL |
| Discovery | Tuổi/giới/khoa/khóa/sở thích strict; shared visible interests; public projection | Unit + real SQL, tuổi ẩn không lộ qua bộ lọc hẹp |
| Like và ghép đôi | `DUOC_THICH` cho lượt thích đầu chưa được trả lời khi người gửi đã công khai và cặp chưa từng ghép. Nếu giữ lại, xét lại khi đọc hộp thư sau công khai | Thích lặp không báo trùng. Hai lượt mới sau hủy dùng lại chat. Bỏ chặn không tự nối |
| Chat/realtime | Phân trang, deep link, unread/read receipts, recall, hide/restore riêng từng bên, blocklist | Unit, giao dịch PostgreSQL và browser thật, có mất mạng và đồng bộ lại |
| Moderation | Atomic claim/assignment, scope/self-review, snapshot evidence, WARN/HIDE/SUSPEND/BAN, expiry | SQL và unit test, tranh chấp thu hồi tin, duyệt và rút quyền |
| Admin | Quyền, bảo vệ admin cuối, danh mục, cấu hình có phiên bản và học kỳ | Vai trò, thu hồi, hết hạn chế tài, CSV thống kê |
| Analytics | 10 nhóm báo cáo, filters, event history, Vietnam date boundaries, CSV formula protection | Real analytics/filter/reconnect + unit CSV + browser export |
| UI/prototype | Ba vai trò, OTP, hồ sơ, kết nối lại, chặn, kiểm duyệt | Tách trình duyệt mô phỏng khỏi môi trường dùng API thật |
| Staging | Render Blueprint, Supabase config/email template, CI, bootstrap/rollback runbook | Cấu hình chuẩn bị; hosting/SMTP thật chưa xác minh |

## Phạm vi các đợt kiểm tra trước

Nhật ký ngày 03/12 ghi nhận kiểm tra SQL, Auth/Mailpit, Storage, trình duyệt và tranh chấp khóa trên dữ liệu tổng hợp. Đợt 14/12 bổ sung kiểm tra kiểm duyệt AI. Các kết quả lịch sử thuộc phiên bản trước khi mở đăng ký cho các trường và không xác nhận bản hiện tại.

## Kiểm duyệt AI

- Worker đánh giá các profile revision đang `PENDING`, lưu điểm rủi ro, nhãn và tóm tắt cho kiểm duyệt viên. Kiểm duyệt viên đã nhận một revision thì AI không ghi đè quyết định của người đó.
- Chọn provider bằng `AI_MODERATION_PROVIDER`: `gemini`, `self-hosted` hoặc `mock`. Mặc định trong `.env.example` và `render.yaml` là `mock`. Provider `mock` chỉ dò từ khóa nên chỉ gắn nhãn tham khảo, không bao giờ tự duyệt hoặc tự từ chối.
- Thiếu `GEMINI_API_KEY` hoặc `SELF_HOSTED_AI_URL` cho provider đã chọn thì server dừng khởi động với thông báo rõ ràng.
- Bio được gửi cho model dưới dạng chuỗi JSON đã escape, kèm chỉ dẫn coi bio là dữ liệu. Cách này giảm rủi ro người dùng chèn lệnh để lấy điểm thấp. Tự duyệt (`autoApproveEnabled`) vẫn tắt mặc định.
- Với `gemini`, ảnh đại diện và bio được gửi tới Google. Trang hồ sơ đã thông báo việc này cho người dùng. Cần nêu thêm trong điều khoản pilot trước khi bật.

## Chính sách đăng ký hiện hành

Supabase Auth xác nhận email bằng OTP. Cơ sở dữ liệu kiểm tra tuổi theo ngày tại Asia/Ho_Chi_Minh và miền email khi đăng ký. Sinh viên đủ điều kiện dùng tài khoản ngay sau xác nhận. Công khai hồ sơ còn phụ thuộc bản duyệt, quyền hiển thị và trạng thái tài khoản. Xem [migration chính sách](../backend/supabase/migrations/20261218000100_open_edu_signup_privacy.sql#L30).

## Môi trường và tái chạy

Môi trường lịch sử dùng Supabase CLI 3.5.0 native runtime với PostgreSQL 17, Auth, Storage, Mailpit, Redis 7.0.15, Node 22.23.3 và Chromium Playwright. Runtime, dữ liệu tổng hợp và log được tạo riêng trong `/tmp/dating-acceptance`. Các lệnh kiểm thử nhận thông tin kết nối tự sinh từ stack local.

- Backend: `npm test`, `npm run build`; integration `npm run test:integration` chỉ nhận explicit disposable loopback env. Start API/Supabase/Redis trước core acceptance.
- Frontend: `npm run lint`, `npm run typecheck`, `npm test`, `npm run build`, `npm run test:e2e`, `npm run test:e2e:pilot`.
- Browser thật: `playwright.live.config.ts`, 4 tài khoản tổng hợp riêng; xem [staging runbook](staging-runbook.md) về fixtures và biến môi trường.
- CI khai báo fresh/upgrade SQL, backend/frontend và browser/integration thật. CI hosted chưa được chạy từ phiên làm việc này.

## Phần cần môi trường bên ngoài

Chưa có project/service URL hoặc quyền truy cập Supabase/Render staging. Blueprint chưa được apply; chưa kiểm thử SMTP/inbox UIT thật, DNS/HTTPS/cold start hoặc hosted CI. Cần kết nối tài khoản/project trước khi triển khai và ghi staging PASS. Không suy kết quả staging từ local.

## Giới hạn đã ghi nhận

Analytics chỉ có event history từ `coverageStart`; không dựng lại lượt thích/rematch quá khứ. Signed read URL đã cấp sống tối đa 60 giây. Local native stack dùng cấu hình riêng; email template thay đổi cần stop/start. Dữ liệu fixture/audit được giữ trong môi trường disposable, không hard-delete hoặc dùng làm dữ liệu sinh viên thật.
