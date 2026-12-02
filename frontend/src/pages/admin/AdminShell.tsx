import { NavLink, Outlet, useLocation, useNavigate } from "react-router-dom";
import {
  BarChart3,
  LogOut,
  SlidersHorizontal,
  Users,
} from "lucide-react";
import { useDemo } from "../../app/DemoProvider";
import DemoControls from "../../components/DemoControls";
import { Brand, Button } from "../../components/ui";
import { ADMIN_PROFILE } from "../../mocks/adminData";
import { AdminProvider, useAdmin } from "./AdminContext";
import "./AdminShell.css";

const NAV_ITEMS = [
  {
    to: "/admin/dashboard",
    code: "01",
    label: "Dashboard thống kê",
    Icon: BarChart3,
  },
  {
    to: "/admin/users",
    code: "02",
    label: "Người dùng & Phân quyền",
    Icon: Users,
  },
  {
    to: "/admin/config",
    code: "03",
    label: "Cấu hình & Sở thích",
    Icon: SlidersHorizontal,
  },
] as const;

function AdminShellLayout() {
  const { maintenanceMode, notice } = useAdmin();
  const { update } = useDemo();
  const { pathname } = useLocation();
  const navigate = useNavigate();

  const contextSection = pathname.startsWith("/admin/users")
    ? "TÀI KHOẢN"
    : pathname.startsWith("/admin/config")
      ? "CẤU HÌNH"
      : "TỔNG QUAN";

  return (
    <div className="admin-shell">
      <a className="skip-link" href="#main-content">
        Đến nội dung chính
      </a>

      <aside className="admin-sidebar" aria-label="Điều hướng quản trị">
        <div className="admin-brand-card">
          <NavLink
            to="/admin/dashboard"
            className="admin-brand-link"
            aria-label="CampusDate Admin, về Dashboard thống kê"
          >
            <Brand label="CampusDate Admin" className="admin-brand" />
          </NavLink>
          <span className="admin-brand-subtitle">KHÔNG GIAN QUẢN TRỊ</span>
        </div>

        <nav className="admin-nav" aria-label="Menu quản trị">
          {NAV_ITEMS.map(({ to, code, label, Icon }) => (
            <NavLink
              key={to}
              to={to}
              className={({ isActive }) =>
                `admin-nav-item ${isActive ? "active" : ""}`.trim()
              }
            >
              <span className="admin-nav-code" aria-hidden="true">
                <Icon size={15} />
                <span>{code}</span>
              </span>
              <span className="admin-nav-label">{label}</span>
            </NavLink>
          ))}
        </nav>

        <div className="admin-sidebar-footer">
          <div className="admin-internal-box">
            <span className="admin-internal-heading">HỆ THỐNG NỘI BỘ</span>
            <div className="admin-account-card">
              <strong>{ADMIN_PROFILE.name}</strong>
              <span>{ADMIN_PROFILE.role}</span>
            </div>
          </div>

          <DemoControls variant="sidebar" />

          <Button
            variant="ghost"
            size="sm"
            className="admin-logout-btn"
            rightIcon={<LogOut size={15} />}
            onClick={() => {
              update((s) => ({ ...s, session: false }));
              navigate("/login");
            }}
          >
            Đăng xuất
          </Button>
        </div>
      </aside>

      <div className="admin-body">
        <header className="admin-mobile-header">
          <Brand label="CampusDate Admin" className="admin-brand" />
          <DemoControls variant="compact" />
        </header>

        <div className="admin-context-bar">
          <span className="admin-breadcrumb">
            QUẢN TRỊ VIÊN / {contextSection}
          </span>
          <span
            className={`admin-system-status ${maintenanceMode ? "is-maintenance" : "is-healthy"}`.trim()}
          >
            <span className="admin-status-dot" aria-hidden="true" />
            {maintenanceMode
              ? "Đang ở chế độ bảo trì"
              : "Hệ thống hoạt động ổn định"}
          </span>
        </div>

        <main id="main-content" className="admin-main">
          <Outlet />
        </main>
      </div>

      {notice && (
        <div className="toast" role="status">
          {notice}
        </div>
      )}
    </div>
  );
}

export default function AdminShell() {
  return (
    <AdminProvider>
      <AdminShellLayout />
    </AdminProvider>
  );
}
