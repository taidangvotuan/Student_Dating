# 03 · Sơ đồ lớp phân tích theo BCE

[Chỉ mục](README.md) · [Chuyển sang lớp thiết kế](04-design-class-diagram.md)

**Boundary** tiếp nhận yêu cầu hoặc giao tiếp dịch vụ ngoài. **Control** phối hợp một mục tiêu và quyết định thứ tự các bước. **Entity** giữ thông tin, định danh hoặc quy tắc bền vững. Các tên ở đây mô tả trách nhiệm phân tích. Một lớp phân tích có thể được hiện thực bởi nhiều hàm, bảng và ràng buộc.

## A. Danh tính, nộp và duyệt hồ sơ · UC01–UC03

```mermaid
classDiagram
  direction LR
  class PilotAuth {
    <<boundary>>
    dangKy()
    xacNhanMa()
  }
  class HoSoAPI {
    <<boundary>>
    nopNoiDung()
  }
  class DuyetHoSoAPI {
    <<boundary>>
    nhanViec()
    guiQuyetDinh()
  }
  class CongAI {
    <<boundary>>
    phanTich()
  }
  class TiepNhanTaiKhoan {
    <<control>>
    kiemTraDangKy()
    khoiTaoHoSo()
  }
  class CapNhatHoSo {
    <<control>>
    nopPhienBan()
  }
  class DanhGiaTuDong {
    <<control>>
    kiemTraLaiPhanCong()
  }
  class DuyetThuCong {
    <<control>>
    kiemTraPhienBan()
  }
  class TaiKhoan {
    <<entity>>
  }
  class HoSo {
    <<entity>>
  }
  class PhienBan {
    <<entity>>
    trangThai
    phienBan
    nguoiNhan
  }
  PilotAuth --> TiepNhanTaiKhoan
  TiepNhanTaiKhoan --> TaiKhoan
  TaiKhoan "1" -- "0..1" HoSo
  HoSoAPI --> CapNhatHoSo
  CapNhatHoSo --> HoSo
  CapNhatHoSo --> PhienBan
  DanhGiaTuDong --> CongAI
  DanhGiaTuDong --> PhienBan
  DuyetHoSoAPI --> DuyetThuCong
  DuyetThuCong --> PhienBan
  DuyetThuCong --> HoSo
```

`TiepNhanTaiKhoan` phân bố giữa Auth và trigger SQL. `CapNhatHoSo` dùng ProfileService và ProfileRepository. `DanhGiaTuDong` là worker cùng service AI. `DuyetThuCong` đi qua AdminService và moderationRepository. Hai đường duyệt cùng khóa sinh viên trước phiên bản khi quyết định, tránh ghi đè phân công.

## B. Khám phá, tương tác và chat · UC04–UC07

```mermaid
classDiagram
  direction LR
  class KhamPhaAPI {
    <<boundary>>
  }
  class TuongTacAPI {
    <<boundary>>
  }
  class ChatAPI {
    <<boundary>>
  }
  class KenhRealtime {
    <<boundary>>
  }
  class LocHoSo {
    <<control>>
  }
  class GhiLuaChon {
    <<control>>
  }
  class XuLyGhep {
    <<control>>
  }
  class GuiTin {
    <<control>>
  }
  class TieuChi {
    <<entity>>
  }
  class TuongTac {
    <<entity>>
  }
  class CongViecGhep {
    <<entity>>
  }
  class Chan {
    <<entity>>
  }
  class KetNoi {
    <<entity>>
  }
  class HoiThoai {
    <<entity>>
  }
  class TinNhan {
    <<entity>>
  }
  KhamPhaAPI --> LocHoSo
  LocHoSo --> TieuChi
  LocHoSo --> Chan
  TuongTacAPI --> GhiLuaChon
  GhiLuaChon --> TuongTac
  GhiLuaChon --> Chan
  GhiLuaChon --> CongViecGhep
  GhiLuaChon --> KetNoi : huy
  XuLyGhep --> CongViecGhep
  XuLyGhep --> TuongTac
  XuLyGhep --> KetNoi
  XuLyGhep --> KenhRealtime
  KetNoi "1" -- "0..1" HoiThoai
  ChatAPI --> GuiTin
  GuiTin --> HoiThoai
  GuiTin --> Chan
  GuiTin --> KenhRealtime
  HoiThoai "1" *-- "0..*" TinNhan
```

`CongViecGhep` là ý định cần xét lại, có thể đã bị xóa lúc worker lấy được khóa. `TuongTac` mang chiều A→B, trong khi `KetNoi` dùng một cặp chuẩn. `GuiTin` phải kiểm tra quyền sau khi chờ cùng khóa với thao tác hủy.

## C. Báo cáo và quản trị · UC08–UC10

```mermaid
classDiagram
  direction LR
  class BaoCaoAPI {
    <<boundary>>
  }
  class QuanTriAPI {
    <<boundary>>
  }
  class NguoiDungAPI {
    <<boundary>>
  }
  class LapBaoCao {
    <<control>>
  }
  class XuLyBaoCao {
    <<control>>
  }
  class ChonCheTai {
    <<control>>
  }
  class DichVuNguoiDung {
    <<control>>
  }
  class QuanTri {
    <<control>>
  }
  class BaoCao {
    <<entity>>
  }
  class BangChung {
    <<entity>>
  }
  class LichSuXuLy {
    <<entity>>
  }
  class CheTai {
    <<entity>>
  }
  class TaiKhoan {
    <<entity>>
  }
  BaoCaoAPI --> LapBaoCao
  BaoCaoAPI --> XuLyBaoCao
  LapBaoCao --> BaoCao
  BaoCao "1" *-- "0..*" BangChung
  BaoCao "1" *-- "0..*" LichSuXuLy
  XuLyBaoCao --> BaoCao
  XuLyBaoCao --> ChonCheTai
  ChonCheTai --> CheTai
  QuanTriAPI --> QuanTri
  NguoiDungAPI --> DichVuNguoiDung
  DichVuNguoiDung --> QuanTri
  QuanTri --> CheTai
  QuanTri --> TaiKhoan
```

`LapBaoCao` và `XuLyBaoCao` cùng thuộc ReportService. `ChonCheTai` do Registry và Strategy cộng tác. Phương án là dữ liệu tạm, chỉ trở thành chế tài lưu trữ sau khi repository ghi thành công. Tệp bằng chứng do người gửi cung cấp và snapshot do máy chủ chụp có nguồn gốc khác nhau.

## Từ BCE tới mã

| Cụm | Boundary | Control | Entity và nơi lưu |
| --- | --- | --- | --- |
| Công việc vận hành | [user.router.ts](../../backend/src/modules/user/user.router.ts) | [createUserService](../../backend/src/modules/user/user.service.ts) | [createUserRepository](../../backend/src/modules/user/user.repository.ts) đếm việc và báo cáo quá 24 giờ chưa có lịch sử |
| Phục hồi và duyệt | [hai router quản trị](../../backend/src/modules/admin/admin.router.ts) | [AdminService](../../backend/src/modules/admin/admin.service.ts) | [adminRepository](../../backend/src/modules/admin/admin.repository.ts), [moderationRepository](../../backend/src/modules/admin/admin.moderation.ts) giữ giao dịch |
| Xử lý báo cáo | [ReportController](../../backend/src/modules/report/report.controller.ts) | [createReportService](../../backend/src/modules/report/report.service.ts) | [Report](../../backend/src/modules/report/report.domain.ts) kiểm tra trạng thái, [repository](../../backend/src/modules/report/report.repository.ts) xác nhận lại dưới khóa |

Repository là bộ phận truy cập dữ liệu của thiết kế. Trên sơ đồ phân tích, Entity biểu diễn thông tin và luật nghiệp vụ mà repository đọc hoặc ghi. Một số luồng như đăng ký và AccountService sử dụng trực tiếp trigger hoặc SQL. Không suy rộng cấu trúc ba tầng của user/admin cho toàn bộ dự án.
