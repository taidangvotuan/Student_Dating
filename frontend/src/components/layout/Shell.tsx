import { NavLink, Outlet, useLocation, useNavigate } from "react-router-dom";
import {
  Bell,
  Compass,
  Heart,
  LogOut,
  MessageCircle,
  ShieldCheck,
  UserRound,
} from "lucide-react";
import { useDemo } from "../../app/DemoProvider";
import DemoControls from "../DemoControls";
import { Brand, Button, StatusBadge, VerifiedBadge } from "../ui";

const links = [
  { to: "/discover", label: "Khám phá", Icon: Compass },
  { to: "/likes", label: "Lượt thích", Icon: Heart },
  { to: "/chat", label: "Tin nhắn", Icon: MessageCircle },
  { to: "/profile", label: "Hồ sơ", Icon: UserRound },
];

export default function Shell() {
  const { state, update, notice, storageWarning } = useDemo();
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const unread = state.notifications.filter((item) => !item.readAt).length;
  const chatUnread = state.conversations.reduce(
    (sum, item) => sum + item.unreadCount,
    0,
  );
  const title = pathname.startsWith("/notifications")
    ? "Thông báo"
    : links.find((link) => pathname.startsWith(link.to))?.label || "Khám phá";

  return (
    <div className="app-shell">
      <a className="skip-link" href="#main-content">
        Đến nội dung chính
      </a>
      <aside className="sidebar">
        <NavLink
          to="/discover"
          className="brand-link"
          aria-label="CampusDate, về Khám phá"
        >
          <Brand />
        </NavLink>

        <NavLink to="/profile" className="shell-profile-card">
          <img
            className="shell-profile-avatar"
            src={state.profile.avatar}
            alt=""
          />
          <div className="shell-profile-meta">
            <div className="shell-profile-name-row">
              <strong>{state.profile.fullName}</strong>
              <VerifiedBadge size="sm" />
            </div>
            <span className="shell-profile-sub">
              {state.profile.faculty || "Sinh viên"}
            </span>
            <div>
              <StatusBadge status="active" label="Đã xác thực" />
            </div>
          </div>
        </NavLink>

        <div className="workspace-label">KHÔNG GIAN CỦA BẠN</div>

        <nav aria-label="Điều hướng chính" className="main-nav">
          {links.map(({ to, label, Icon }) => {
            const count = to === "/chat" ? chatUnread : 0;
            return (
              <NavLink
                key={to}
                to={to}
                aria-label={count ? `${label}, ${count} chưa đọc` : label}
                className={({ isActive }) =>
                  `nav-item ${isActive ? "active" : ""}`
                }
              >
                <Icon size={20} aria-hidden="true" />
                <span>{label}</span>
                {count > 0 && (
                  <span className="badge" aria-hidden="true">
                    {count}
                  </span>
                )}
              </NavLink>
            );
          })}
        </nav>

        <div className="sidebar-bottom">
          <div className="sidebar-safety-card">
            <strong className="sidebar-safety-title">An toàn &amp; Tài khoản</strong>
            <span className="safe-caption">
              <ShieldCheck size={16} aria-hidden="true" /> Quyền riêng tư · Hỗ
              trợ · 18+
            </span>
          </div>
          <div className="sidebar-actions">
            <Button
              variant="ghost"
              size="md"
              leftIcon={<LogOut size={16} />}
              onClick={() => {
                update((s) => ({ ...s, session: false }));
                navigate("/login");
              }}
            >
              Đăng xuất
            </Button>
          </div>
        </div>
      </aside>

      <div className="app-body">
        <header className="topbar">
          <div className="desktop-breadcrumb">
            <span>Không gian của bạn</span>
            <span aria-hidden="true">/</span>
            <strong>{title}</strong>
          </div>
          <NavLink
            className="mobile-brand"
            to="/discover"
            aria-label="CampusDate, về Khám phá"
          >
            <Brand />
          </NavLink>
          <div className="topbar-right">
            <DemoControls variant="header" />
            <span className="topbar-divider" aria-hidden="true" />
            <NavLink
              to="/notifications"
              className="notification-button"
              aria-label={`Thông báo nhanh, ${unread} chưa đọc`}
            >
              <Bell size={20} aria-hidden="true" />
              {unread > 0 && (
                <span className="notification-dot" aria-hidden="true" />
              )}
            </NavLink>
            <NavLink
              to="/profile"
              className="top-avatar"
              aria-label="Hồ sơ của tôi"
            >
              <img src={state.profile.avatar} alt="" />
            </NavLink>
          </div>
        </header>

        {storageWarning && (
          <div className="storage-warning" role="alert">
            {storageWarning}
          </div>
        )}

        <main
          id="main-content"
          className={`main-content ${pathname.startsWith("/chat") ? "chat-main" : ""}`}
        >
          <Outlet />
        </main>

        <footer className="page-footer">
          <span>© {new Date().getFullYear()} CampusDate</span>
          <span>Kết nối chân thành. Tôn trọng khác biệt.</span>
          <span>An toàn · Tôn trọng · Cộng đồng 18+</span>
        </footer>
      </div>

      {notice && (
        <div className="toast" role="status">
          {notice}
        </div>
      )}
    </div>
  );
}
