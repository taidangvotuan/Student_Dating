# Hủy và kết nối lại

Quy tắc đã thống nhất cho luồng kết nối lại của đồ án:

| Thao tác | Kết quả |
|---|---|
| Một bên hủy kết nối | Vô hiệu hóa lượt thích cũ của cả hai bên, hủy tác vụ ghép đôi đang chờ, ngừng gửi tin nhắn; giữ lịch sử trò chuyện. |
| Một bên bấm **Kết nối lại** | Lưu một lượt thích mới của người bấm; chưa mở chat và không thông báo lượt thích đơn phương. |
| Bên còn lại cũng thích lại | Kiểm tra điều kiện của cả hai, khôi phục kết nối và cuộc trò chuyện cũ; không tạo bản sao lịch sử. |
| Một bên chặn | Hủy kết nối, vô hiệu hóa lượt thích và tác vụ chờ; hai bên không được gửi tin hoặc kết nối lại. |
| Một bên bỏ chặn | Chỉ bỏ chặn do chính người đó tạo; không khôi phục kết nối hay lượt thích. Nếu phía kia vẫn chặn thì tiếp tục không được tương tác. |

Nút **Kết nối lại** gọi API thích hiện có. Nó không gửi lời mời hoặc tiết lộ
người kia đã thích mình. UI chỉ hiển thị ý định của chính người đang đăng nhập.

Khác với kết nối lại, lượt thích **đầu tiên** giữa hai người chưa từng ghép đôi
được báo cho người được thích (thông báo `DUOC_THICH`, tab **Thích bạn** ở trang
**Lượt thích**), để họ thích lại hoặc bỏ qua. Không có thông báo khi người thích
đang ẩn hồ sơ hoặc chưa được duyệt, khi người được thích đã bỏ qua họ, hay khi
một bên chặn bên kia. Chặn hoặc hủy kết nối sẽ xóa thông báo này.
Sau khi gửi, UI thể hiện đang chờ kết nối; chỉ dữ liệu hiện tại từ backend mới
quyết định khi nào có thể nhắn tin.

Các thay đổi của cùng một cặp sinh viên dùng chung khóa trong transaction để
không cho tác vụ ghép đôi cũ mở lại cuộc trò chuyện sau khi hủy/chặn. Gửi tin
cũng phải kiểm tra trạng thái trong cùng cơ chế khóa. Không cần thêm bảng mới:
schema hiện có giới hạn một match cho một cặp và một conversation cho một match.

## Kiểm chứng cần có

- Hủy kết nối không làm mất tin nhắn, nhưng chặn gửi tin mới.
- Một lượt thích mới kết hợp với lượt thích trước khi hủy không đủ để kết nối lại.
- Hai lượt thích mới khôi phục đúng ID cuộc trò chuyện và lịch sử cũ.
- Tác vụ ghép đôi lấy từ queue trước khi hủy không thể tự khôi phục kết nối.
- Chặn theo bất kỳ chiều nào đều ngăn nhắn tin và kết nối lại.
- Bỏ chặn không tự ghép đôi, không bỏ chặn thay phía kia.
- Lặp thao tác hủy/bỏ chặn đã hoàn tất không xóa lượt thích mới phát sinh sau đó.
- Event realtime cũ không làm giao diện mở lại chat đã hủy.

Demo chỉ có một người dùng tương tác; nó không tự giả lập sự đồng ý của phía
kia khi kết nối lại. Luồng hai người thật được thực hiện trong bản pilot.
