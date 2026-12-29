# 01 · Mô hình ca sử dụng

[Chỉ mục](README.md) · [Đặc tả](02-use-case-specifications.md)

Ranh giới Student Dating bao gồm giao diện pilot, API, worker, bộ phát realtime và dữ liệu ứng dụng. Supabase Auth xác thực email. Nhà cung cấp phân tích hồ sơ là tác nhân hỗ trợ khi dùng dịch vụ bên ngoài. PostgreSQL, hàng đợi và worker là thành phần nội bộ.

| Tác nhân | Mục tiêu và giới hạn |
| --- | --- |
| Khách đăng ký | Cung cấp thông tin và xác nhận email. Chưa có quyền hẹn hò trước khi đủ điều kiện. |
| Sinh viên | Dùng hồ sơ, khám phá, thích, chat, chặn và báo cáo. Hai sinh viên có thể lần lượt là người gửi và người nhận. |
| Người dùng đã xác thực đủ điều kiện | Vai trò trừu tượng của tuyến tạo báo cáo, chỉ yêu cầu `authenticate`. |
| Người duyệt | Vai trò trừu tượng chung của MODERATOR và ADMIN. Chỉ đọc bằng chứng khi được giao và không có liên quan. |
| MODERATOR | Duyệt hồ sơ và xử lý báo cáo. Không truy cập API hẹn hò. |
| ADMIN | Cùng quyền duyệt và có thêm quyền quản trị như phục hồi tài khoản. |
| Supabase Auth, dịch vụ AI | Xác nhận danh tính qua email và cung cấp kết quả phân tích nội dung tương ứng. |

## Sơ đồ tổng quát

```plantuml
@startuml
left to right direction
skinparam packageStyle rectangle
actor "Khách" as Guest
actor "Người dùng đủ điều kiện" as Member
actor "Sinh viên" as Student
actor "Người duyệt" as Reviewer
actor "Kiểm duyệt viên" as Moderator
actor "Quản trị viên" as Admin
actor "Supabase Auth" as Auth
actor "Dịch vụ AI" as AI
Member <|-- Student
Member <|-- Reviewer
Reviewer <|-- Moderator
Reviewer <|-- Admin
rectangle "Student Dating" {
  package "Tài khoản và hồ sơ" {
    usecase "UC01 Đăng ký và xác nhận" as U1
    usecase "Xác nhận OTP email" as OTP
    usecase "UC02 Nộp nội dung hồ sơ" as U2
    usecase "UC03 Duyệt phiên bản" as U3
    usecase "Phân tích bằng AI" as Analysis
  }
  package "Kết nối" {
    usecase "UC04 Khám phá" as U4
    usecase "UC05 Thích và ghép đôi" as U5
    usecase "UC06 Gửi tin nhắn" as U6
    usecase "UC07 Chặn hoặc hủy ghép" as U7
  }
  package "An toàn và quản trị" {
    usecase "UC08 Gửi báo cáo" as U8
    usecase "UC09 Xử lý báo cáo" as U9
    usecase "UC10 Phục hồi tài khoản" as U10
    usecase "Kiểm tra phân công" as Check
  }
}
Guest -- U1
U1 ..> OTP : <<include>>
Auth -- OTP
Auth -- U1
Student -- U2
Reviewer -- U3
Analysis ..> U3 : <<extend>>\n[AI bật và chưa nhận việc]
AI -- Analysis
Student -- U4
Student -- U5
Student -- U6
Student -- U7
Member -- U8
Reviewer -- U9
Admin -- U10
U9 ..> Check : <<include>>
@enduml
```

`include` trỏ tới hành vi bắt buộc để hoàn thành mục tiêu. `extend` trỏ từ phần bổ sung đến ca cơ sở. UC03 có thể hoàn tất qua người duyệt khi AI tắt. UC06 yêu cầu kết nối khả dụng từ trước nên không gọi UC05 mỗi lần gửi.

## Phân rã theo phân hệ

```mermaid
flowchart TB
  subgraph Identity["Danh tính và nội dung"]
    U1["UC01 Đăng ký"] --> V["Kiểm tra miền, tuổi và xác nhận OTP"]
    U2["UC02 Nộp hồ sơ"] --> P["Giữ bản duyệt và tạo phiên bản mới"]
    U3["UC03 Duyệt"] --> Q["Đánh giá tự động có điều kiện"]
    U3 --> H["Nhận việc và quyết định thủ công"]
  end
  subgraph Connection["Khám phá và kết nối"]
    U4["UC04 Khám phá"] --> F["Lọc công khai và phân trang"]
    U5["UC05 Thích"] --> L["Ghi lựa chọn và xét thông báo"]
    U5 --> M["Xử lý ghép bất đồng bộ"]
    U6["UC06 Chat"] --> C["Xác minh quyền rồi lưu tin"]
    U7["UC07 Ngắt kết nối"] --> B["Chặn có hướng hoặc hủy ghép"]
  end
  subgraph Safety["Báo cáo và quản trị"]
    U8["UC08 Báo cáo"] --> E["Xác thực ngữ cảnh và chụp bằng chứng"]
    U9["UC09 Xử lý"] --> R["Nhận việc, quyết định, ghi lịch sử"]
    U10["UC10 Phục hồi"] --> A["Thu hồi chế tài và ghi audit"]
  end
```

Các cạnh trong sơ đồ phân rã biểu diễn trách nhiệm con. Thứ tự thực thi nằm ở [SQ01–SQ06](05-sequence-diagrams.md). Điểm vào gồm [các router API](../../backend/src/app/app.ts#L119), [đăng ký trực tiếp qua Auth](../../frontend/src/pilot/PilotAuth.tsx#L63) và [bộ lọc quyền báo cáo](../../backend/src/modules/report/report.router.ts#L9).
