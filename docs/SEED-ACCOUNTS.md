# Tài khoản demo Đợt 3

Dùng một dự án Supabase demo, bật hook `public.custom_access_token_hook` để JWT nhận vai trò và áp dụng [migration Đợt 3](database/DATABASE-INSTRUCTION.md#đợt-3--dữ-liệu-demo).

Trong `.env` của `backend`, đặt `DEMO_SEED_CONFIRM=YES`, `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY` và `DATABASE_URL` hoặc `DIRECT_DATABASE_URL` của cùng dự án. Chạy các lệnh sau trong `backend`.

```bash
npm run prisma:generate
npm run db:seed:demo
```

Seed đồng bộ dữ liệu nghiệp vụ theo 30 email cố định. Nếu một email đã có chủ sở hữu ngoài bộ demo, seed báo xung đột. Mật khẩu trong bảng là mật khẩu khởi tạo. Khi chạy lại, seed giữ mật khẩu hiện tại của các tài khoản đã tạo. Seed in bảng và cập nhật tài liệu này sau khi ghi dữ liệu.

| Email | Vai trò | Xác thực | Tài khoản | Hồ sơ | Mật khẩu demo |
| --- | --- | --- | --- | --- | --- |
| `24529001@gm.uit.edu.vn` | `USER` | `DA_XAC_THUC` | `HOAT_DONG` | `CON_HOAT_DONG` | `UIT-Demo-2026!` |
| `24529002@gm.uit.edu.vn` | `USER` | `DA_XAC_THUC` | `HOAT_DONG` | `CON_HOAT_DONG` | `UIT-Demo-2026!` |
| `24529003@gm.uit.edu.vn` | `USER` | `DA_XAC_THUC` | `HOAT_DONG` | `CON_HOAT_DONG` | `UIT-Demo-2026!` |
| `24529004@gm.uit.edu.vn` | `USER` | `DA_XAC_THUC` | `HOAT_DONG` | `CON_HOAT_DONG` | `UIT-Demo-2026!` |
| `24529005@gm.uit.edu.vn` | `USER` | `DA_XAC_THUC` | `HOAT_DONG` | `CON_HOAT_DONG` | `UIT-Demo-2026!` |
| `24529006@gm.uit.edu.vn` | `USER` | `DA_XAC_THUC` | `HOAT_DONG` | `CON_HOAT_DONG` | `UIT-Demo-2026!` |
| `24529007@gm.uit.edu.vn` | `USER` | `DA_XAC_THUC` | `HOAT_DONG` | `CON_HOAT_DONG` | `UIT-Demo-2026!` |
| `24529008@gm.uit.edu.vn` | `USER` | `DA_XAC_THUC` | `HOAT_DONG` | `CON_HOAT_DONG` | `UIT-Demo-2026!` |
| `24529009@gm.uit.edu.vn` | `USER` | `DA_XAC_THUC` | `HOAT_DONG` | `CON_HOAT_DONG` | `UIT-Demo-2026!` |
| `24529010@gm.uit.edu.vn` | `USER` | `DA_XAC_THUC` | `HOAT_DONG` | `CON_HOAT_DONG` | `UIT-Demo-2026!` |
| `24529011@gm.uit.edu.vn` | `USER` | `DA_XAC_THUC` | `HOAT_DONG` | `CON_HOAT_DONG` | `UIT-Demo-2026!` |
| `24529012@gm.uit.edu.vn` | `USER` | `DA_XAC_THUC` | `HOAT_DONG` | `CON_HOAT_DONG` | `UIT-Demo-2026!` |
| `24529013@gm.uit.edu.vn` | `USER` | `DA_XAC_THUC` | `HOAT_DONG` | `CON_HOAT_DONG` | `UIT-Demo-2026!` |
| `24529014@gm.uit.edu.vn` | `USER` | `DA_XAC_THUC` | `HOAT_DONG` | `CON_HOAT_DONG` | `UIT-Demo-2026!` |
| `24529015@gm.uit.edu.vn` | `USER` | `DA_XAC_THUC` | `HOAT_DONG` | `CON_HOAT_DONG` | `UIT-Demo-2026!` |
| `24529016@gm.uit.edu.vn` | `USER` | `DA_XAC_THUC` | `HOAT_DONG` | `CON_HOAT_DONG` | `UIT-Demo-2026!` |
| `24529017@gm.uit.edu.vn` | `USER` | `DA_XAC_THUC` | `TAM_KHOA` | `BI_AN` | `UIT-Demo-2026!` |
| `24529018@gm.uit.edu.vn` | `USER` | `DA_XAC_THUC` | `KHOA_VINH_VIEN` | `BI_KHOA` | `UIT-Demo-2026!` |
| `24529019@gm.uit.edu.vn` | `USER` | `CHO_DUYET` | `HOAT_DONG` | `BI_AN` | `UIT-Demo-2026!` |
| `24529020@gm.uit.edu.vn` | `USER` | `CHO_DUYET` | `HOAT_DONG` | `BI_AN` | `UIT-Demo-2026!` |
| `24529021@gm.uit.edu.vn` | `USER` | `CHO_DUYET` | `HOAT_DONG` | `BI_AN` | `UIT-Demo-2026!` |
| `24529022@gm.uit.edu.vn` | `USER` | `CHUA_XAC_THUC` | `HOAT_DONG` | `BI_AN` | `UIT-Demo-2026!` |
| `24529023@gm.uit.edu.vn` | `USER` | `CHUA_XAC_THUC` | `HOAT_DONG` | `BI_AN` | `UIT-Demo-2026!` |
| `24529024@gm.uit.edu.vn` | `USER` | `TU_CHOI` | `HOAT_DONG` | `BI_AN` | `UIT-Demo-2026!` |
| `24529025@gm.uit.edu.vn` | `MODERATOR` | `—` | `HOAT_DONG` | `BI_AN` | `UIT-Demo-2026!` |
| `24529026@gm.uit.edu.vn` | `MODERATOR` | `—` | `HOAT_DONG` | `BI_AN` | `UIT-Demo-2026!` |
| `24529027@gm.uit.edu.vn` | `MODERATOR` | `—` | `HOAT_DONG` | `BI_AN` | `UIT-Demo-2026!` |
| `24529028@gm.uit.edu.vn` | `MODERATOR` | `—` | `HOAT_DONG` | `BI_AN` | `UIT-Demo-2026!` |
| `24529029@gm.uit.edu.vn` | `ADMIN` | `—` | `HOAT_DONG` | `BI_AN` | `UIT-Demo-2026!` |
| `24529030@gm.uit.edu.vn` | `ADMIN` | `—` | `HOAT_DONG` | `BI_AN` | `UIT-Demo-2026!` |
