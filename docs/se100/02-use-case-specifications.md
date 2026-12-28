# 02 · Đặc tả ca sử dụng

[Chỉ mục](README.md) · [Tác nhân](01-use-case-model.md) · [Ma trận nguồn và test](07-traceability-and-viva-qa.md)

Mỗi bước đánh số mô tả một trao đổi. Ký hiệu 2a là nhánh phát sinh ở bước 2. Với API, lỗi xác thực hoặc quyền có thể kết thúc trước bước đầu. Các hậu điều kiện thành công dưới đây chỉ áp dụng sau khi thao tác lưu tương ứng hoàn tất.

## UC01 · Đăng ký và xác nhận email

**Tác nhân** — Khách đăng ký, Supabase Auth. **Kích hoạt** — Chọn đăng ký trên màn hình pilot.

**Tiền điều kiện** — Có địa chỉ nhận thư thuộc miền sinh viên và thông tin đăng ký.

**Hậu điều kiện** — Email được xác nhận. Tài khoản có hồ sơ và thiết lập ban đầu. Chưa tự động công khai hồ sơ.

**Luồng sự kiện chính**

1. Khách nhập email, mật khẩu, họ tên và ngày sinh. Giao diện gọi `auth.signUp`.
2. Trước khi thêm người dùng, trigger kiểm tra miền, họ tên và tuổi. Sau khi thêm, trigger tạo dữ liệu ứng dụng.
3. Auth gửi mã. Khách nhập OTP, giao diện gọi `auth.verifyOtp` với loại `signup`.
4. Khi đã có phiên, khách xem trạng thái bằng `GET /api/account/status`.

**Luồng rẽ nhánh** — 3a. Yêu cầu gửi lại mã rồi tiếp tục xác nhận. Người chưa xác nhận chưa đủ tư cách dùng chức năng hẹn hò.

**Ngoại lệ** — 2a. Miền giả như `fakeedu.vn`, ngày không tồn tại hoặc chưa đủ tuổi làm thao tác chèn thất bại. 3b. Mã sai hoặc hết hạn không xác nhận email.

**Quy tắc nghiệp vụ R01** — Ít nhất một nhãn trước `.edu.vn`, tên 2–80 ký tự, ngày sinh dạng `YYYY-MM-DD`, đủ 18 tuổi theo ngày Việt Nam. OTP sáu số do Auth quản lý.

## UC02 · Nộp nội dung hồ sơ

**Tác nhân** — Sinh viên. **Kích hoạt** — Lưu giới thiệu hoặc ảnh mới qua `PATCH /api/profile`.

**Tiền điều kiện** — Đăng nhập hợp lệ, có hồ sơ. Nếu chọn ảnh mới, tài sản thuộc người gửi và đã hoàn tất tải lên.

**Hậu điều kiện** — Bản nộp mới ở `PENDING`. Con trỏ bản đã duyệt vẫn giữ nguyên.

**Luồng sự kiện chính**

1. Sinh viên gửi `bio` hoặc `avatarAssetId`. Controller kiểm tra dữ liệu và lấy ID từ phiên.
2. Service kiểm tra hồ sơ. Repository khóa hàng sinh viên và đọc thiết lập cùng các phiên bản.
3. Repository xác minh ảnh, đánh dấu bản chờ cũ bị thay thế nếu có, rồi chèn bản với `max(version) + 1`.
4. Hệ thống trả hồ sơ cập nhật cùng thông tin bản nộp.

**Luồng rẽ nhánh** — 3a. Nội dung trùng bản đang chờ hợp lệ thì giữ bản và phân công hiện có. 3b. Chỉ đổi tên hiển thị hoặc quyền riêng tư thì cập nhật thiết lập, không tạo bản nội dung.

**Ngoại lệ** — 2a. Thiếu hồ sơ trả 404. 3c. Ảnh chưa hoàn tất, bị ẩn hoặc sai chủ trả 422 và rollback.

**Quy tắc nghiệp vụ R02** — Một bản mới có thể kế thừa nội dung trước đó. Ảnh đã bị ẩn không được kế thừa. Chỉ bản được duyệt mới có thể làm nguồn công khai.

## UC03 · Kiểm duyệt phiên bản hồ sơ

**Tác nhân** — Người duyệt, dịch vụ AI khi bật. **Kích hoạt** — Hàng đợi có bản chờ.

**Tiền điều kiện** — Có phiên bản `PENDING`. Đường thủ công yêu cầu MODERATOR hoặc ADMIN không phải chủ hồ sơ.

**Hậu điều kiện** — Bản được duyệt hoặc bị từ chối có quyết định và audit. Nếu chỉ nhận kết quả tham khảo, bản vẫn chờ người duyệt.

**Luồng sự kiện chính**

1. Worker chọn bản đến hạn, chưa được nhận và có `ai_status=PENDING`. Service tải cấu hình và phân tích nội dung nếu bật.
2. Service khóa lại sinh viên và bản nộp, lưu kết quả tham khảo. Người duyệt xem hàng đợi `GET /api/moderation/profiles`.
3. Người duyệt nhận việc bằng `POST /api/moderation/profiles/:id/claim`, đọc chi tiết và gửi `version`, `decision`, `reason` tới `POST /api/moderation/profiles/:id/review`.
4. Repository kiểm tra phân công, trạng thái và phiên bản dưới khóa. Nếu `APPROVED`, cập nhật con trỏ, bio và audit.

**Luồng rẽ nhánh** — 1a. AI tắt hoặc lỗi thì người duyệt vẫn có thể xử lý. 2a. Provider được phép tự quyết, bản còn chờ và chưa giao, kết quả SAFE hoặc REJECT cùng cờ tương ứng được bật thì AI có thể kết thúc ca. 4a. `REJECTED` giữ bản duyệt trước.

**Ngoại lệ** — 3a. Tự duyệt hoặc sai phân công trả 403. 4b. Phiên bản cũ hoặc bản đã kết thúc trả 409.

**Quy tắc nghiệp vụ R03** — Kết quả AI và trạng thái bản nộp là hai thuộc tính riêng. Mock chỉ tham khảo. Nhận việc không đồng nghĩa phê duyệt.

## UC04 · Khám phá hồ sơ

**Tác nhân** — Sinh viên. **Kích hoạt** — Mở danh sách khám phá.

**Tiền điều kiện** — Có tư cách sinh viên và hồ sơ để tải tiêu chí.

**Hậu điều kiện** — Nhận `items` và `hasMore`. Đọc danh sách không tạo tương tác.

**Luồng sự kiện chính**

1. Gửi `GET /api/discovery` kèm `limit` và `offset` nếu cần.
2. Service tải tiêu chí. Repository yêu cầu tối đa `limit + 1` hàng.
3. Truy vấn loại chính mình, hồ sơ không công khai, cặp bị chặn, hồ sơ mà người xem đã thích hoặc bỏ qua và match chưa hủy. Áp dụng tiêu chí và quyền riêng tư.
4. Service dùng hàng dư để xác định `hasMore` rồi trả tối đa `limit` hồ sơ.

**Luồng rẽ nhánh** — 3a. Không có ứng viên thì trả danh sách rỗng. 4a. Khi còn trang, tăng offset.

**Ngoại lệ** — 1a. Phân trang không hợp lệ trả 422. 2a. Không tìm thấy hồ sơ khi tải tiêu chí trả 404.

**Quy tắc nghiệp vụ R04** — `limit` từ 1–50, mặc định 20. `offset` từ 0–10.000. Hồ sơ ẩn tuổi chỉ qua bộ lọc tuổi đầy đủ 18–100. Sở thích được yêu cầu phải công khai và đang hoạt động.

## UC05 · Thích và ghép đôi

**Tác nhân** — Hai sinh viên A, B. **Kích hoạt** — A chọn thích B.

**Tiền điều kiện** — A và B khác nhau, đủ điều kiện, B đã công khai và không có chặn hai chiều.

**Hậu điều kiện** — Pha 1 lưu lựa chọn và công việc. Pha 2 có thể tạo hoặc khôi phục đúng một kết nối cùng hội thoại. Phản hồi pha 1 không tiết lộ lượt thích ngược.

**Luồng sự kiện chính**

1. A gửi `POST /api/interactions/:targetId/like`. Hệ thống chuẩn hóa cặp và lấy khóa.
2. Repository kiểm tra điều kiện, upsert `THICH`, đánh dấu thông báo ngược đã đọc và xếp `match_work`.
3. Nếu đây là lượt đầu đủ điều kiện, tạo `DUOC_THICH` cho B. Sau commit, service phát `interaction.like.received` cho B và trả `action`, `heldUntilPublished` cho A.
4. B thích lại. Khi xử lý công việc, worker khóa cặp, lấy việc còn hiệu lực, kiểm tra công khai, chặn và hai lượt thích.
5. Worker ghi match, hội thoại và `GHEP_DOI` cho cả hai. Sau commit mới phát `matching.match.created`.

**Luồng rẽ nhánh** — 3a. A chưa công khai thì giữ thông báo, xét lại khi B đọc hộp thư hoặc đếm chưa đọc sau khi A công khai. 3b. Đã trả lời, đã báo hoặc từng ghép thì không báo lượt thích mới. 4a. Chưa đủ hai lượt thì kết thúc công việc. Lượt tiếp theo có thể xếp việc lại. 5a. Match đang mở thì chỉ bảo đảm hội thoại, không phát trùng.

**Ngoại lệ** — Tự thích trả 422, mục tiêu không khả dụng trả 404, bị chặn trả 409. Giao dịch worker lỗi thì rollback và lùi lịch thử lại.

**Quy tắc nghiệp vụ R05** — Tương tác có hướng, match vô hướng. Hai lượt thích mới sau hủy dùng lại định danh kết nối và hội thoại cũ.

## UC06 · Gửi tin nhắn

**Tác nhân** — Người gửi và người nhận trong cặp. **Kích hoạt** — Gửi `POST /api/chat/:conversationId/messages`.

**Tiền điều kiện** — Người gửi thuộc hội thoại còn mở, match chưa hủy, cả hai tài khoản khả dụng, không chặn.

**Hậu điều kiện** — Tin `DA_GUI` và thời điểm hội thoại được lưu cùng nhau. Người gửi nhận HTTP 201.

**Luồng sự kiện chính**

1. Controller kiểm tra UUID và nội dung đã cắt khoảng trắng.
2. Repository tìm hội thoại theo thành viên, kiểm tra trạng thái ban đầu và lấy khóa cặp.
3. Đọc lại hội thoại, match và mốc tin mới nhất. Kiểm tra hai tài khoản và chặn.
4. Cập nhật thời điểm hội thoại có điều kiện, tạo tin rồi commit.
5. Service gửi `chat.message.created` đến người nhận và trả tin đã lưu.

**Luồng rẽ nhánh** — 5a. Realtime lỗi thì vẫn trả tin đã lưu. Người nhận có thể đồng bộ qua REST.

**Ngoại lệ** — Nội dung rỗng hoặc quá dài trả 422. Không thuộc hội thoại trả 404. Hủy hoặc chặn trong lúc đợi khóa trả 409, không tạo tin.

**Quy tắc nghiệp vụ R06** — Tối đa 1.000 phần tử Unicode theo `Array.from`. `sentAt` lấy giá trị lớn hơn giữa thời điểm hiện tại và mốc tin trước cộng 1 ms.

## UC07 · Chặn hoặc hủy kết nối

**Tác nhân** — Sinh viên. **Kích hoạt** — Chọn chặn hoặc hủy kết nối với B.

**Tiền điều kiện** — B khác người thao tác. Chặn yêu cầu hồ sơ đích tồn tại. Hủy yêu cầu đã có match.

**Hậu điều kiện** — Kết nối bị hủy nếu đang mở. Hội thoại tương ứng ngừng hoạt động, lịch sử tin vẫn còn. Chỉ thao tác chặn tạo bản ghi chặn có hướng.

**Luồng sự kiện chính**

1. Gửi `POST /api/interactions/:targetId/block`. Repository khóa cặp và kiểm tra B.
2. Upsert chặn. Xóa tương tác hai chiều, việc ghép và thông báo lượt thích hai chiều.
3. Chuyển các match chưa hủy của cặp sang `DA_HUY` và đóng hội thoại liên quan trong cùng giao dịch.
4. Nếu có ID match thay đổi, sau commit service phát `matching.match.cancelled` cho cả hai.

**Luồng rẽ nhánh** — 1a. `POST /api/interactions/:targetId/unmatch` kiểm tra match thay cho ghi chặn. Match đã hủy trả danh sách thay đổi rỗng, giữ lượt thích mới. 2a. `DELETE /api/interactions/:targetId/block` chỉ bỏ chiều chặn của chính mình.

**Ngoại lệ** — Tự thao tác trả 422. Không tìm thấy mục tiêu khi chặn hoặc match khi hủy trả 404. Giao dịch thất bại không phát sự kiện.

**Quy tắc nghiệp vụ R07** — Bỏ chặn không tự ghép lại. Việc đã được worker đọc trước lúc hủy phải được kiểm tra lại dưới khóa.

## UC08 · Gửi báo cáo vi phạm

**Tác nhân** — Người dùng đã xác thực đủ điều kiện. **Kích hoạt** — Gửi `POST /api/reports`.

**Tiền điều kiện** — Người bị báo cáo tồn tại và khác người gửi. Với chat, người gửi thuộc đúng cuộc trò chuyện.

**Hậu điều kiện** — HTTP 201, báo cáo `CHO_DUYET`, bằng chứng và snapshot được lưu. Service phát `report.submitted`.

**Luồng sự kiện chính**

1. Nhập đối tượng, nhóm lý do, ngữ cảnh và bằng chứng tùy chọn.
2. Service kiểm tra đối tượng, quyền với ngữ cảnh chat và chuẩn hóa ngữ cảnh còn loại cùng ID nếu có.
3. Tính dấu vân tay từ ngữ cảnh đã chuẩn hóa và tìm báo cáo trùng đang mở.
4. Repository chụp dữ liệu phù hợp, ghi báo cáo, bằng chứng và snapshot trong giao dịch. Trả kết quả sau commit.

**Luồng rẽ nhánh** — 4a. Thiếu ngữ cảnh thì chụp hồ sơ. Ngữ cảnh ảnh yêu cầu ảnh đang công khai của đúng chủ. Với tin nhắn, lưu nội dung tại thời điểm báo cáo.

**Ngoại lệ** — Tự báo cáo hoặc trùng đang xử lý trả 409, kể cả xung đột khóa duy nhất P2002. Không tìm thấy đối tượng hoặc ngữ cảnh chat hợp lệ trả 404.

**Quy tắc nghiệp vụ R08** — Tối đa 5 URL HTTPS. Metadata tùy ý không tham gia định danh trùng. Tin nhắn bị báo cáo phải do đối tượng gửi.

## UC09 · Nhận và xử lý báo cáo

**Tác nhân** — MODERATOR hoặc ADMIN. **Kích hoạt** — Mở hàng đợi và chọn báo cáo.

**Tiền điều kiện** — Báo cáo đang mở, người duyệt không thuộc hai bên.

**Hậu điều kiện** — Quyết định thành công ghi trạng thái, lịch sử và audit. Nếu có chế tài, tác động và thông báo cho đối tượng cùng commit.

**Luồng sự kiện chính**

1. Xem `GET /api/reports?scope=unassigned`, nhận việc qua `POST /api/reports/:reportId/claim`.
2. Mở `GET /api/reports/:reportId` để xem snapshot cùng `updatedAt`.
3. Gửi `PATCH /api/reports/:reportId/status` với `version` bằng chuỗi ISO của `updatedAt`, trạng thái `DA_XU_LY`, quyết định và hành động.
4. Service kiểm tra miền. Repository khóa báo cáo, xác minh quyền, phân công và phiên bản rồi áp dụng chiến lược.
5. Ghi lịch sử và audit. Sau commit phát `report.reviewed`. Controller yêu cầu ngắt socket nếu tạm khóa hoặc cấm.

**Luồng rẽ nhánh** — 3a. Chuyển một lần sang `DANG_XU_LY` hoặc bác bỏ bằng `BAC_BO`, không kèm chế tài. 4a. `CLOSE` giải quyết không phạt. `WARN` ghi cảnh cáo. `HIDE_CONTENT` xử lý hồ sơ, ảnh hoặc tin. `SUSPEND` cần hạn tương lai. `BAN` cấm vĩnh viễn.

**Ngoại lệ** — Sai phân công hoặc liên quan đến vụ việc trả 403. Tranh nhận, xử lý lặp hoặc phiên bản cũ trả 409. Thiếu trường bắt buộc hoặc không thể ẩn loại nội dung yêu cầu trả 422.

**Quy tắc nghiệp vụ R09** — Hàng chưa giao không lộ bằng chứng. Không xử phạt tài khoản nhân sự qua quy trình này. Không thay cấm vĩnh viễn bằng tạm khóa.

## UC10 · Phục hồi tài khoản bị chế tài

**Tác nhân** — ADMIN. **Kích hoạt** — Quản trị viên chấp thuận khôi phục và nhập lý do.

**Tiền điều kiện** — ADMIN còn quyền. Tài khoản đích đang `TAM_KHOA` hoặc `KHOA_VINH_VIEN`.

**Hậu điều kiện** — Trạng thái về `HOAT_DONG`, các chế tài SUSPEND/BAN chưa thu hồi được đánh dấu thu hồi, có audit. Trạng thái tự ngừng và nội dung bị ẩn vẫn độc lập.

**Luồng sự kiện chính**

1. ADMIN gửi `POST /api/admin/accounts/:id/restore` cùng lý do.
2. Router kiểm tra vai trò, UUID và lý do. `AdminService.restore` gọi repository.
3. Giao dịch kiểm tra lại quyền, cập nhật có điều kiện, thu hồi chế tài và ghi `ACCOUNT_RESTORED`.
4. Trả trạng thái tài khoản đã phục hồi.

**Luồng rẽ nhánh** — 1a. Tuyến tương thích `POST /api/users/:userId/restore-account` đi qua UserService đến cùng AdminService. Tạm khóa hết hạn còn có luồng worker độc lập ở [ST04](06-statechart-diagrams.md).

**Ngoại lệ** — Thiếu quyền trả 403. Lý do trống trả 422. Không có hàng đủ điều kiện trả 409. Lỗi ghi audit làm toàn bộ giao dịch rollback.

**Quy tắc nghiệp vụ R10** — Lý do sau khi cắt khoảng trắng dài 1–2.000 ký tự. Tự kích hoạt lại tài khoản không gỡ chế tài.
