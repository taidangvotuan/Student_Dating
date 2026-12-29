# 06 · Bốn sơ đồ trạng thái

[Chỉ mục](README.md) · [Các tương tác gây chuyển trạng thái](05-sequence-diagrams.md)

Nhãn cạnh đọc theo thứ tự sự kiện, điều kiện trong ngoặc vuông, tác động sau dấu gạch chéo. Mốc kết thúc chỉ đóng vòng đời nghiệp vụ của đối tượng, dữ liệu lịch sử vẫn được giữ.

## ST01 · Match

```mermaid
stateDiagram-v2
    [*] --> DA_GHEP_DOI : thiết lập lần đầu [đủ hai THICH và không chặn]
    DA_GHEP_DOI --> DANG_HOAT_DONG : markActive trong miền
    DANG_HOAT_DONG --> DANG_HOAT_DONG : markActive lặp
    DA_GHEP_DOI --> DA_HUY : hủy hoặc chặn
    DANG_HOAT_DONG --> DA_HUY : hủy hoặc chặn
    DA_HUY --> DA_GHEP_DOI : khôi phục [hai THICH mới và không chặn]
    DA_HUY --> DA_HUY : hủy lặp / giữ lựa chọn mới
    note right of DANG_HOAT_DONG
        Trạng thái được schema hỗ trợ.
        Gửi tin không tự chuyển trạng thái này.
    end note
```

- [Match](../../backend/src/modules/matching/match.domain.ts#L33) cho phép gửi ở hai trạng thái chưa hủy xét riêng về kết nối. `markActive()` trên match đã hủy ném 409. Chưa có lời gọi sản xuất chuyển sang `DANG_HOAT_DONG` trong worker hay đường gửi tin.
- [Worker](../../backend/src/modules/matching/matching.worker.ts#L22) kiểm tra thêm tư cách và công khai của cả hai sau khi lấy việc. Nếu thiếu điều kiện, không tạo hàng mới. Trạng thái khởi tạo của ứng viên trong bộ nhớ không phải một hàng `DA_HUY` đã lưu.
- Hủy không xóa hàng match. [cancelPair](../../backend/src/modules/interaction/interaction.repository.ts#L72) xóa lựa chọn cũ và đóng chat. Chỉ bỏ chặn chưa đủ cho chuyển ngược.

## ST02 · Report

```mermaid
stateDiagram-v2
    [*] --> CHO_DUYET : tạo báo cáo
    CHO_DUYET --> DANG_XU_LY : bắt đầu xử lý
    CHO_DUYET --> DA_XU_LY : giải quyết ngay [quyết định và hành động]
    CHO_DUYET --> BAC_BO : bác bỏ
    DANG_XU_LY --> DA_XU_LY : giải quyết [quyết định và hành động]
    DANG_XU_LY --> BAC_BO : bác bỏ
    DA_XU_LY --> [*]
    BAC_BO --> [*]
```

`CHO_DUYET` là trạng thái chờ của báo cáo. `PENDING` là mã của phiên bản hồ sơ. Nhận việc ghi vào `report_assignments` và audit, không chuyển trạng thái báo cáo. [Report.review](../../backend/src/modules/report/report.domain.ts#L40) từ chối tự duyệt, xử lý lặp và duyệt lại trạng thái cuối. [Giao dịch](../../backend/src/modules/report/report.repository.ts#L184) đối chiếu `updatedAt.toISOString()` với `version` để ngăn ghi từ bản đọc cũ.

`CLOSE` kết thúc dưới `DA_XU_LY` mà không có chế tài. `BAC_BO` không nhận hành động. `WARN` có lịch sử chế tài dù không thay đổi trạng thái tài khoản.

## ST03 · ProfileRevision

```mermaid
stateDiagram-v2
    [*] --> PENDING : nộp nội dung mới / tăng version
    PENDING --> PENDING : nhận việc hoặc AI chỉ chú thích
    PENDING --> PENDING : gửi lại nội dung trùng hợp lệ
    PENDING --> APPROVED : người duyệt chấp thuận [đúng người và version]
    PENDING --> REJECTED : người duyệt từ chối [đúng người và version]
    PENDING --> APPROVED : AI SAFE [được tự duyệt]
    PENDING --> REJECTED : AI REJECT [được tự từ chối]
    PENDING --> REJECTED : bị thay bởi bản nộp mới
    APPROVED --> [*]
    REJECTED --> [*]
```

Mỗi đối tượng ứng với **một phiên bản**. [Chỉ mục duy nhất có điều kiện](../../backend/supabase/migrations/20261203000100_core_identity_profiles.sql#L55) cho phép tối đa một bản chờ trên một sinh viên. Khi thay nội dung, [repository](../../backend/src/modules/profile/profile.repository.ts#L156) kết thúc bản chờ trước rồi tạo hàng khác. Các bản APPROVED cũ vẫn có thể tồn tại, chỉ `profile_settings.approved_revision_id` chọn bản đang dùng.

| Trục độc lập | Điều kiện |
| --- | --- |
| `ai_status` | `PENDING`, `SAFE`, `REVIEW`, `REJECT`, `FAILED` hoặc `SKIPPED`. Hết lượt thử có thể để bản ở PENDING cho người duyệt. |
| `assigned_to` | Có người nhận thì AI chỉ ghi thông tin phân tích. Không tự kết thúc khi provider chỉ tham khảo. |
| Cờ quyết định | [Service AI](../../backend/src/modules/ai-moderation/ai-moderation.service.ts#L272) đòi hỏi bản còn chờ, chưa giao và bật đúng cờ tự động. REVIEW luôn cần người quyết định. |

## ST04 · Account

```mermaid
stateDiagram-v2
    [*] --> Account
    state Account {
        [*] --> HOAT_DONG
        HOAT_DONG --> TAM_KHOA : SUSPEND [hạn tương lai]
        TAM_KHOA --> TAM_KHOA : thêm SUSPEND
        HOAT_DONG --> KHOA_VINH_VIEN : BAN
        TAM_KHOA --> KHOA_VINH_VIEN : BAN
        KHOA_VINH_VIEN --> KHOA_VINH_VIEN : thêm BAN
        TAM_KHOA --> HOAT_DONG : hết hạn [không còn chế tài khóa]
        TAM_KHOA --> HOAT_DONG : ADMIN phục hồi
        KHOA_VINH_VIEN --> HOAT_DONG : ADMIN phục hồi
        --
        [*] --> ChuaTuNgung
        ChuaTuNgung --> DaTuNgung : deactivate [đang hoạt động và đủ điều kiện]
        DaTuNgung --> ChuaTuNgung : reactivate [đã xác nhận và đủ điều kiện]
    }
```

Hai vùng đồng thời lần lượt là [AccountStatus](../../backend/prisma/schema.prisma#L19) và điều kiện `account_controls.deactivated_at IS NOT NULL`. `ChuaTuNgung` và `DaTuNgung` là nhãn phân tích. `NGUNG_SU_DUNG` không phải một giá trị của AccountStatus.

- [deactivate](../../backend/src/modules/account/account.service.ts#L37) dùng chung khóa với thay đổi vai trò và bảo vệ admin hoạt động cuối cùng. [reactivate](../../backend/src/modules/account/account.router.ts#L32) kiểm tra phiên đăng nhập mật khẩu gần đây, email xác nhận và trạng thái hoạt động. Từ chối tự mở tài khoản đang bị khóa.
- [expireSuspensions](../../backend/src/modules/admin/admin.worker.ts#L7) khóa tài khoản, bỏ qua hàng đang bị khóa, thu hồi lệnh hết hạn và chỉ khôi phục nếu không còn BAN hoặc SUSPEND có hiệu lực. [Admin restore](../../backend/src/modules/admin/admin.repository.ts#L151) thu hồi chế tài khóa và giữ nguyên cờ tự ngừng.
- `WARN` và `HIDE_CONTENT` không chuyển AccountStatus. Quyền thực tế còn phụ thuộc xác nhận email, vai trò và tư cách thành viên. Trạng thái hoạt động một mình chưa đủ để công khai hồ sơ.
