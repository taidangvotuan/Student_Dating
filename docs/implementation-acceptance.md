# Triển khai và nghiệm thu — Student Dating UIT

Ngày thực hiện: 03/12/2026. Mã nguồn: `student-dating-pilot`; không sửa repository `Student_Dating` cũ. Không commit/push.

## Phạm vi đã triển khai

| Yêu cầu | Thành phần chính | Kiểm thử |
| --- | --- | --- |
| CSDL, quan hệ và quyền | 3 migration mới core/admin/discovery-chat; private tables, RLS/revoke, unique identity, revision guards | 15 migrations fresh + upgrade có tài khoản/chat cũ; 6 SQL suites |
| Auth UIT 18+, OTP, MSSV | Supabase email OTP6digits; roster mapping; account enroll/status; correction requests | Core acceptance Auth/Mailpit thật; mã sai, mapping sai, readonly identity |
| Account lifecycle | Deactivate/reactivate giữ identity; fresh password AMR; ban/suspend không tự mở | Unit + real core; deterministic deactivation/send race |
| Hồ sơ và ảnh | Display name/privacy, approved/pending revisions, private bucket, signed URL, byte validation, cleanup | Real Storage: upload/finalize, MIME giả, overwrite, owner/reviewer ACL |
| Discovery | Tuổi/giới/khoa/khóa/sở thích strict; shared visible interests; public projection | Unit + real SQL, tuổi ẩn không lộ qua bộ lọc hẹp |
| Matching/reconnect | Pair locks, durable worker; hai likes mới sau unmatch; dùng lại chat; unblock không tự nối | Concurrent real PostgreSQL likes/workers/block/send; giữ lịch sử |
| Chat/realtime | Phân trang, deep link, unread/read receipts, recall, hide/restore riêng từng bên, blocklist | Unit, giao dịch PostgreSQL và browser thật, có mất mạng và đồng bộ lại |
| Moderation | Atomic claim/assignment, scope/self-review, snapshot evidence, WARN/HIDE/SUSPEND/BAN, expiry | SQL/unit +20 tình huống real admin acceptance; recall/review/revoke races |
| Admin | Role/final-admin guard, CSV dry-run/import5000 rows, danh mục/nhóm, version settings, học kỳ, identity review | Unit + real import/role/expiry; browser quản trị/mobile |
| Analytics | 10 nhóm báo cáo, filters, event history, Vietnam date boundaries, CSV formula protection | Real analytics/filter/reconnect + unit CSV + browser export |
| UI/prototype | Ba vai trò, OTP, khôi phục mật khẩu, hồ sơ và ảnh, quản trị và kiểm duyệt, kết nối lại và chặn | 19 unit test frontend, 25 bài browser pilot giả lập, 12 bài browser demo |
| Staging | Render Blueprint, Supabase config/email template, CI, bootstrap/rollback runbook | Cấu hình chuẩn bị; hosting/SMTP thật chưa xác minh |

## Kết quả đã quan sát ngày 03/12/2026

- Backend: `NODE_ENV=test npm test` **180/180 PASS**, build và Prisma schema validation PASS.
- Frontend lint, typecheck và build PASS. 19 unit test, 25 bài browser pilot giả lập và 12 bài browser demo desktop/mobile PASS.
- SQL ngày 03/12: `admin_operations`, `core_identity_profiles`, `pilot_admission`, `pilot_operations`, `reports_public`, `verifications_public` PASS trên chuỗi migration tại thời điểm đó.
- Fresh install: cả15 migration PASS. Upgrade: reset tới20261129000300, tạo legacy account/match/chat/message, áp dụng3 migration mới, assertions bảo toàn dữ liệu PASS; bio cũ chuyển pending, không tự public identity.
- Real core acceptance: Supabase Auth, OTP Mailpit6digits, enrollment, password AMR, Storage và assigned reviewer media PASS.
- Real admin acceptance:20 kiểm tra PASS, gồm claim/review đồng thời, snapshot sau recall,5000 dòng roster,10 analytics, revoke, expiry/ban, boundary giờ Việt Nam.
- Real matching acceptance:7 tests PASS; lifecycle-race acceptance PASS với `pg_blocking_pids` xác nhận giao dịch gửi đang chờ khóa trước khi deactivation commit.
- Browser thật **1/1 PASS** với bốn tài khoản, từ đăng nhập và duyệt hồ sơ đến ghép đôi, thông báo, chat hai chiều, mất mạng và đồng bộ lại, báo cáo, tạm khóa, khôi phục và chặn. Lượt cuối chạy trong 34,8 giây.

## Kiểm tra lại ngày 14/12/2026 (sau CR-11 đến CR-13 và kiểm duyệt AI)

Chạy trên nhánh `merge/pilot-uit-into-main`, local Windows, Node 24, không có Supabase/Redis thật:

- Backend: `npm test` **184/184 PASS**, gồm 3 test mới cho kiểm duyệt AI; `tsc` và Prisma schema validation PASS.
- Frontend: lint, typecheck, build và Prettier PASS. 27 unit test, 22 bài browser demo và 47 bài browser pilot giả lập PASS. `npm audit --omit=dev` không còn lỗ hổng.
- Migration hiện có 20 file, trong đó có `20261212000100_ai_moderation.sql`. Trên Supabase local, đã áp dụng nâng cấp từ `20261209000000` qua bốn migration `20261210000200`, `20261210000300`, `20261210000400` và `20261212000100`. Sau đó cả 6 SQL suite PASS, gồm `roster_verification_schema.sql`. Chuỗi fresh install đầy đủ chưa chạy lại trên máy này; kết quả cần lấy từ CI job `database`.

### Kiểm duyệt AI hồ sơ và ảnh

- Worker đánh giá các profile revision đang `PENDING`, lưu điểm rủi ro, nhãn và tóm tắt cho kiểm duyệt viên. Kiểm duyệt viên đã nhận một revision thì AI không ghi đè quyết định của người đó.
- Chọn provider bằng `AI_MODERATION_PROVIDER`: `gemini`, `self-hosted` hoặc `mock`. Mặc định trong `.env.example` và `render.yaml` là `mock`. Provider `mock` chỉ dò từ khóa nên chỉ gắn nhãn tham khảo, không bao giờ tự duyệt hoặc tự từ chối.
- Thiếu `GEMINI_API_KEY` hoặc `SELF_HOSTED_AI_URL` cho provider đã chọn thì server dừng khởi động với thông báo rõ ràng.
- Bio được gửi cho model dưới dạng chuỗi JSON đã escape, kèm chỉ dẫn coi bio là dữ liệu. Cách này giảm rủi ro người dùng chèn lệnh để lấy điểm thấp. Tự duyệt (`autoApproveEnabled`) vẫn tắt mặc định.
- Với `gemini`, ảnh đại diện và bio được gửi tới Google. Trang hồ sơ đã thông báo việc này cho người dùng. Cần nêu thêm trong điều khoản pilot trước khi bật.

## Schema đích sau CR-08 và CR-10

Xác minh sinh viên dựa trên MSSV liên kết với roster UIT đang hoạt động sau khi xác nhận email bằng OTP. Migration `20261209000000_remove_gps_and_legacy_card_verification.sql` loại bỏ dữ liệu GPS, cột khoảng cách và luồng lưu hồ sơ xác minh thẻ. Suite `roster_verification_schema.sql` thay suite xác minh thẻ trong chuỗi kiểm thử hiện hành. Kết quả SQL ngày 03/12 áp dụng cho schema lịch sử. Kết quả chạy suite mới sau migration dọn dẹp chưa được xác minh trong Batch 2.

## Môi trường và tái chạy

Local dùng Supabase CLI 3.5.0 native runtime với PostgreSQL 17, Auth, Storage, Mailpit, Redis 7.0.15, Node 22.23.3 và Chromium Playwright. Runtime, dữ liệu tổng hợp và log được tạo riêng trong `/tmp/dating-acceptance`. Các lệnh kiểm thử nhận thông tin kết nối tự sinh từ stack local.

- Backend: `npm test`, `npm run build`; integration `npm run test:integration` chỉ nhận explicit disposable loopback env. Start API/Supabase/Redis trước core acceptance.
- Frontend: `npm run lint`, `npm run typecheck`, `npm test`, `npm run build`, `npm run test:e2e`, `npm run test:e2e:pilot`.
- Browser thật: `playwright.live.config.ts`,4 tài khoản tổng hợp riêng; xem [staging runbook](staging-runbook.md) về fixtures và biến môi trường.
- CI khai báo fresh/upgrade SQL, backend/frontend và browser/integration thật. CI hosted chưa được chạy từ phiên làm việc này.

## Phần cần môi trường bên ngoài

Chưa có project/service URL hoặc quyền truy cập Supabase/Render staging. Blueprint chưa được apply; chưa kiểm thử SMTP/inbox UIT thật, DNS/HTTPS/cold start hoặc hosted CI. Cần kết nối tài khoản/project trước khi triển khai và ghi staging PASS. Không suy kết quả staging từ local.

## Giới hạn đã ghi nhận

Analytics chỉ có event history từ `coverageStart`; không dựng lại lượt thích/rematch quá khứ. Signed read URL đã cấp sống tối đa60giây. Local native stack dùng cấu hình riêng; email template thay đổi cần stop/start. Dữ liệu fixture/audit được giữ trong môi trường disposable, không hard-delete hoặc dùng làm dữ liệu sinh viên thật.
