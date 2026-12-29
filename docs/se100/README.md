# Student Dating · Hồ sơ OOAD môn SE100

**UIT · Khoa Công nghệ Phần mềm · Phương pháp phát triển phần mềm hướng đối tượng**

Hồ sơ mô tả phiên bản đang có trong kho mã. Phạm vi gồm 10 mục tiêu người dùng, 6 luồng tuần tự và 4 vòng đời. Mã R, UC và SQ dùng để truy vết nội bộ. Điểm theo rubric của giảng viên chưa xác minh.

## Tra cứu khi vấn đáp

| Câu hỏi | Mở tài liệu | Chỗ nên chỉ trực tiếp |
| --- | --- | --- |
| Ai được làm gì? | [01 · Mô hình ca sử dụng](01-use-case-model.md) | Ranh giới ứng dụng, vai trò và dịch vụ ngoài |
| Trường hợp thất bại trả gì? | [02 · Đặc tả 10 ca](02-use-case-specifications.md) | Nhánh theo số bước, hậu điều kiện và bất biến |
| Đâu là Boundary, Control, Entity? | [03 · Lớp phân tích](03-analysis-class-diagram-bce.md) | Từ mục tiêu đến trách nhiệm và đối tượng cộng tác |
| Tính đa hình nằm ở đâu? | [04 · Lớp thiết kế](04-design-class-diagram.md) | `SanctionStrategy.effect`, Registry, hai vai trò của Profile trong Match |
| Có hai lượt thích đồng thời thì sao? | [05 · Tuần tự](05-sequence-diagrams.md) | SQ03, SQ04 và SQ05 dùng cùng khóa cặp |
| Khi nào được duyệt lại? | [06 · Máy trạng thái](06-statechart-diagrams.md) | Trạng thái kết thúc, phiên bản và người nhận việc |
| Chứng minh bằng mã và test thế nào? | [07 · Truy vết và vấn đáp](07-traceability-and-viva-qa.md) | Mỗi dòng từ R đến UC, lớp, SQ, mã và ca kiểm thử |

## Cách đọc và trình bày

1. Chọn R05. Theo UC05 đến SQ03, nêu điều kiện tạo `DUOC_THICH` trước khi nói đến ghép đôi. Đảo thứ tự A và B để giải thích giá trị bất biến của `StudentPair`.
2. Chuyển sang R09. Đặt hai người cùng nhận một báo cáo, giải thích khóa hàng và `version`, rồi so sánh kết quả `CLOSE` với `WARN`.
3. Mở [test domain](../../backend/test/domain-oop.test.ts) và [nghiệm thu](../implementation-acceptance.md). Tách kết quả unit test, thử nghiệm tích hợp và trạng thái triển khai.

**Quy ước.** Đọc khối `mermaid` trong trình Markdown hỗ trợ Mermaid. Với `plantuml`, sao chép từ `@startuml` đến `@enduml` vào trình PlantUML cục bộ. Tên trong `« »` biểu thị vai trò. Tên như InteractionService chỉ đối tượng do factory trả về. Sơ đồ thiết kế ghi rõ module, interface, kết quả factory và lớp TypeScript.

**Thuật ngữ.** Tương tác là lựa chọn một chiều. Cặp là hai UUID đã chuẩn hóa, chưa hàm ý có kết nối. Match là kết nối có định danh và trạng thái. Bản nộp là một phiên bản nội dung hồ sơ. Nhận việc là gán người xử lý, chưa phải quyết định. Ảnh chụp bằng chứng là dữ liệu tại thời điểm lập báo cáo.

**Đối chiếu.** [Lược đồ và ánh xạ](../database/DATABASE-SCHEMA.md) · [23 migration](../../backend/supabase/migrations) · [Hướng dẫn staging](../staging-runbook.md) · [Kịch bản pilot](../pilot-uit.md). Không cần thay đổi schema cho các lớp miền. Khi đổi luật, cập nhật đồng thời dòng R, nhánh UC, sơ đồ và test tương ứng.
