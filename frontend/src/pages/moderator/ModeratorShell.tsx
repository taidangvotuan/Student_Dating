import { NavLink, Outlet, useNavigate } from "react-router-dom";
import {
  Flag,
  History,
  IdCard,
  ShieldAlert,
  ShieldCheck,
  UserCog,
  UserRound,
} from "lucide-react";
import { MODERATOR_PROFILE } from "../../mocks/moderatorData";
import { Brand, Button, StatusBadge } from "../../components/ui";
import { ModeratorProvider, useModerator } from "./ModeratorContext";
import "./ModeratorShell.css";

function ModeratorShellLayout() {
  const {
    pendingVerificationsCount,
    openReportsCount,
    flaggedContentCount,
    history,
    notice,
  } = useModerator();
  const navigate = useNavigate();

  const navItems = [
    {
      to: "/moderator/verify",
      code: "01",
      label: "Duyệt thẻ sinh viên",
      count: pendingVerificationsCount,
      Icon: IdCard,
    },
    {
      to: "/moderator/reports",
      code: "02",
      label: "Xử lý báo cáo",
      count: openReportsCount,
      Icon: Flag,
    },
    {
      to: "/moderator/content",
      code: "03",
      label: "Kiểm duyệt nội dung",
      count: flaggedContentCount,
      Icon: ShieldAlert,
    },
    {
      to: "/moderator/history",
      code: "04",
      label: "Lịch sử xử lý của tôi",
      count: history.length,
      Icon: History,
    },
  ];

  return (
    <div className="mod-shell">
      <a className="skip-link" href="#main-content">
        Đến nội dung chính
      </a>

      <aside className="mod-sidebar" aria-label="Điều hướng cổng kiểm duyệt">
        <div className="mod-brand-card">
          <NavLink
            to="/moderator/verify"
            className="mod-brand-link"
            aria-label="CampusDate Mod, về Duyệt thẻ sinh viên"
          >
            <Brand label="CampusDate Mod" className="mod-brand" />
          </NavLink>
          <span className="mod-brand-subtitle">CỔNG KIỂM DUYỆT</span>
        </div>

        <nav className="mod-nav" aria-label="Danh mục kiểm duyệt">
          {navItems.map(({ to, code, label, count, Icon }) => (
            <NavLink
              key={to}
              to={to}
              aria-label={`${label}, ${count} mục`}
              className={({ isActive }) =>
                `mod-nav-card ${isActive ? "active" : ""}`
              }
            >
              <div className="mod-nav-card-top">
                <span className="mod-nav-code">
                  <Icon size={15} aria-hidden="true" />
                  <span>{code}</span>
                </span>
                <span className="mod-nav-badge" aria-hidden="true">
                  {count}
                </span>
              </div>
              <span className="mod-nav-label">{label}</span>
            </NavLink>
          ))}
        </nav>

        <div className="mod-session-box">
          <StatusBadge status="active" label="Đang trực" />
          <p className="mod-session-sync">
            Hệ thống đã đồng bộ · Cập nhật lúc {MODERATOR_PROFILE.syncedAt}
          </p>
        </div>

        <div className="mod-sidebar-footer">
          <div className="mod-account-card">
            <div className="mod-account-head">
              <span className="mod-account-avatar" aria-hidden="true">
                <ShieldCheck size={18} />
              </span>
              <div className="mod-account-meta">
                <strong>{MODERATOR_PROFILE.name}</strong>
                <span>
                  {MODERATOR_PROFILE.role} · {MODERATOR_PROFILE.shift}
                </span>
              </div>
            </div>
          </div>

          <div
            className="mod-role-switch"
            role="group"
            aria-label="Chuyển nhanh vai trò demo"
          >
            <span className="mod-role-switch-title">Chuyển vai trò demo</span>
            <div className="mod-role-switch-actions">
              <Button
                variant="secondary"
                size="sm"
                leftIcon={<UserRound size={15} />}
                onClick={() => navigate("/discover")}
              >
                Sinh viên
              </Button>
              <Button
                variant="adminPrimary"
                size="sm"
                leftIcon={<UserCog size={15} />}
                onClick={() => navigate("/admin")}
              >
                Quản trị viên
              </Button>
            </div>
          </div>
        </div>
      </aside>

      <div className="mod-body">
        <header className="mod-mobile-header">
          <Brand label="CampusDate Mod" className="mod-brand" />
          <div className="mod-mobile-roles">
            <Button
              variant="secondary"
              size="sm"
              onClick={() => navigate("/discover")}
            >
              Sinh viên
            </Button>
            <Button
              variant="adminPrimary"
              size="sm"
              onClick={() => navigate("/admin")}
            >
              Quản trị viên
            </Button>
          </div>
        </header>

        <main id="main-content" className="mod-main">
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

export default function ModeratorShell() {
  return (
    <ModeratorProvider>
      <ModeratorShellLayout />
    </ModeratorProvider>
  );
}
